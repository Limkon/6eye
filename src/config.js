import { Buffer } from 'node:buffer';

function parseInviteCodes(raw) {
    if (typeof raw !== 'string') return [];
    return raw
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
}

export async function initializeContext(request, env) {
    const rawInvite = env ? (env.INVITE_CODE ?? '') : '';
    const inviteCodes = parseInviteCodes(rawInvite);

    const ctx = {
        db: (env && env.DB) ? env.DB : null,
        roomHub: (env && env.ROOM_HUB) ? env.ROOM_HUB : null,
        encryptionKey: null,
        inviteCodes,
        registrationEnabled: inviteCodes.length > 0,
        startTime: Date.now()
    };

    const keyHex = env ? env.CHAT_ENCRYPTION_KEY : null;

    // 实施强校验：必须是恰好 64 位的合法十六进制字符串 (对应 32 字节 / 256 bit)
    const hexRegex = /^[0-9a-fA-F]{64}$/;

    if (!keyHex || typeof keyHex !== 'string' || !hexRegex.test(keyHex)) {
        console.error('[FATAL ERROR] 环境变量 CHAT_ENCRYPTION_KEY 缺失或格式错误。');
        console.error('请确保已配置 64 位 Hex 字符串的密钥。');
        throw new Error('Server Configuration Error: Invalid Encryption Key');
    }

    try {
        ctx.encryptionKey = Buffer.from(keyHex, 'hex');
    } catch (e) {
        console.error('密钥 Buffer 转换失败:', e);
        throw new Error('Server Configuration Error: Key Parse Failed');
    }

    return ctx;
}
