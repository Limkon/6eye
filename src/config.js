import { Buffer } from 'node:buffer';

export async function initializeContext(request, env) {
    if (!env || !env.DB) {
        console.error('[FATAL ERROR] D1 数据库绑定 DB 缺失。请检查 wrangler.toml 或 Cloudflare 控制台的 D1 绑定配置。');
        throw new Error('Server Configuration Error: Database Not Bound');
    }

    const ctx = {
        db: env.DB,
        encryptionKey: null,
        startTime: Date.now()
    };

    const keyHex = env.CHAT_ENCRYPTION_KEY;

    // 实施强校验：必须是恰好 64 位的合法十六进制字符串 (对应 32 字节 / 256 bit)
    const hexRegex = /^[0-9a-fA-F]{64}$/;

    if (!keyHex || typeof keyHex !== 'string' || !hexRegex.test(keyHex)) {
        console.error('[FATAL ERROR] 环境变量 CHAT_ENCRYPTION_KEY 缺失或格式错误。');
        console.error('请确保已通过 wrangler secret put CHAT_ENCRYPTION_KEY 注入了 64 位 Hex 字符串的密钥。');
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
