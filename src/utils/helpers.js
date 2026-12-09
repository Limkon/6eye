import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import { CONSTANTS } from '../constants.js';

const HEX_REGEX = /^[0-9a-fA-F]+$/;

function buildAadBuffer(aadObj) {
    if (!aadObj) return null;
    return Buffer.from(
        JSON.stringify({
            r: String(aadObj.roomId ?? ''),
            u: String(aadObj.username ?? ''),
            t: Number(aadObj.timestamp ?? 0)
        }),
        'utf8'
    );
}

export function encryptMessage(text, key, aadObj = null) {
    if (!key || typeof text !== 'string') return null;
    try {
        // GCM 模式标准推荐 12 字节 IV
        const iv = crypto.randomBytes(CONSTANTS.GCM_IV_LENGTH);
        const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

        const aadBuf = buildAadBuffer(aadObj);
        if (aadBuf) {
            cipher.setAAD(aadBuf);
        }

        let encrypted = cipher.update(text, 'utf8', 'hex');
        encrypted += cipher.final('hex');

        // 获取 GCM 认证标签 (固定 16 字节，即 32 个 hex 字符)
        const authTag = cipher.getAuthTag().toString('hex');

        return {
            iv: iv.toString('hex'),
            encrypted: encrypted + authTag
        };
    } catch (e) {
        console.error('Encryption error:', e);
        return null;
    }
}

function decryptRaw(encryptedHex, ivHex, key, aadBuf = null) {
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(encryptedHex.slice(-CONSTANTS.GCM_TAG_HEX_LENGTH), 'hex');
    const contentHex = encryptedHex.slice(0, -CONSTANTS.GCM_TAG_HEX_LENGTH);
    const content = Buffer.from(contentHex, 'hex');

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    if (aadBuf) {
        decipher.setAAD(aadBuf);
    }
    decipher.setAuthTag(tag);

    let decrypted = decipher.update(content, undefined, 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
}

export function decryptMessage(encryptedHex, ivHex, key, aadObj = null) {
    if (
        !key ||
        typeof encryptedHex !== 'string' ||
        typeof ivHex !== 'string' ||
        encryptedHex.length < CONSTANTS.GCM_TAG_HEX_LENGTH ||
        encryptedHex.length % 2 !== 0 ||
        ivHex.length !== CONSTANTS.GCM_IV_LENGTH * 2 ||
        !HEX_REGEX.test(encryptedHex) ||
        !HEX_REGEX.test(ivHex)
    ) {
        return null;
    }

    const aadBuf = buildAadBuffer(aadObj);
    if (aadBuf) {
        try {
            return decryptRaw(encryptedHex, ivHex, key, aadBuf);
        } catch (_) {
            // 向后兼容升级前未绑定 AAD 的旧历史消息（30 分钟内过渡）
        }
    }

    try {
        return decryptRaw(encryptedHex, ivHex, key, null);
    } catch (_) {
        return null;
    }
}

function deriveHmacKey(masterKey, purpose) {
    return crypto.createHmac('sha256', masterKey).update(`6eye:${purpose}`, 'utf8').digest();
}

export function hashAuthToken(authToken, masterKey) {
    if (typeof authToken !== 'string' || !authToken) return null;
    const hmacKey = deriveHmacKey(masterKey, 'room-auth');
    return crypto.createHmac('sha256', hmacKey).update(authToken, 'utf8').digest('hex');
}

export function timingSafeEqualHex(hexA, hexB) {
    if (typeof hexA !== 'string' || typeof hexB !== 'string' || hexA.length !== hexB.length || hexA.length % 2 !== 0) {
        return false;
    }
    try {
        const bufA = Buffer.from(hexA, 'hex');
        const bufB = Buffer.from(hexB, 'hex');
        if (bufA.length !== bufB.length) return false;
        return crypto.timingSafeEqual(bufA, bufB);
    } catch (_) {
        return false;
    }
}

export function createSessionToken(roomId, username, masterKey) {
    const exp = Date.now() + CONSTANTS.SESSION_TTL_MS;
    const nonce = crypto.randomBytes(8).toString('hex');
    const payloadStr = Buffer.from(JSON.stringify({ r: roomId, u: username, exp, n: nonce }), 'utf8').toString('base64url');
    const sigKey = deriveHmacKey(masterKey, 'user-session');
    const sig = crypto.createHmac('sha256', sigKey).update(payloadStr, 'utf8').digest('base64url');
    return `${payloadStr}.${sig}`;
}

export function verifySessionToken(token, expectedRoomId, expectedUsername, masterKey) {
    if (typeof token !== 'string' || !token.includes('.')) return false;
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [payloadStr, sig] = parts;
    if (!payloadStr || !sig) return false;

    try {
        const sigKey = deriveHmacKey(masterKey, 'user-session');
        const expectedSig = crypto.createHmac('sha256', sigKey).update(payloadStr, 'utf8').digest();
        const actualSig = Buffer.from(sig, 'base64url');
        if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
            return false;
        }
        const payload = JSON.parse(Buffer.from(payloadStr, 'base64url').toString('utf8'));
        if (!payload || typeof payload !== 'object') return false;
        if (payload.r !== expectedRoomId || payload.u !== expectedUsername) return false;
        if (typeof payload.exp !== 'number' || Date.now() > payload.exp) return false;
        return true;
    } catch (_) {
        return false;
    }
}

export function jsonResponse(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
            'Pragma': 'no-cache',
            'Expires': '0',
            'X-Content-Type-Options': 'nosniff'
        }
    });
}
