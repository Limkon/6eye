import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import { CONSTANTS } from '../constants.js';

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

/**
 * 常量时间校验任意长度邀请码（对两边做 HMAC-SHA256 后定长比对，防止长度与计时侧信道泄露）
 */
export function verifyInviteCode(inputCode, allowedCodes, masterKey) {
    if (typeof inputCode !== 'string' || !inputCode.trim() || !Array.isArray(allowedCodes) || allowedCodes.length === 0) {
        return false;
    }
    const hmacKey = deriveHmacKey(masterKey, 'invite-code');
    const inputDigest = crypto.createHmac('sha256', hmacKey).update(inputCode.trim(), 'utf8').digest();

    let matched = false;
    for (const valid of allowedCodes) {
        const validDigest = crypto.createHmac('sha256', hmacKey).update(valid, 'utf8').digest();
        if (crypto.timingSafeEqual(inputDigest, validDigest)) {
            matched = true;
        }
    }
    return matched;
}

/**
 * 密码安全哈希（PBKDF2-HMAC-SHA256，兼容 Cloudflare Workers 与所有 Node.js 版本）
 */
export function hashPassword(password, saltHex = null) {
    const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
    const derived = crypto.pbkdf2Sync(password, salt, CONSTANTS.PBKDF2_ITERATIONS, 32, 'sha256');
    return {
        saltHex: salt.toString('hex'),
        hashHex: derived.toString('hex')
    };
}

export function verifyPassword(password, saltHex, expectedHashHex) {
    if (typeof password !== 'string' || !saltHex || !expectedHashHex) return false;
    try {
        const { hashHex } = hashPassword(password, saltHex);
        return timingSafeEqualHex(hashHex, expectedHashHex);
    } catch (_) {
        return false;
    }
}

function signTokenPayload(payloadObj, purpose, masterKey) {
    const payloadStr = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
    const sigKey = deriveHmacKey(masterKey, purpose);
    const sig = crypto.createHmac('sha256', sigKey).update(payloadStr, 'utf8').digest('base64url');
    return `${payloadStr}.${sig}`;
}

function verifyTokenPayload(token, purpose, masterKey) {
    if (typeof token !== 'string' || !token.includes('.')) return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadStr, sig] = parts;
    if (!payloadStr || !sig) return null;

    try {
        const sigKey = deriveHmacKey(masterKey, purpose);
        const expectedSig = crypto.createHmac('sha256', sigKey).update(payloadStr, 'utf8').digest();
        const actualSig = Buffer.from(sig, 'base64url');
        if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
            return null;
        }
        const payload = JSON.parse(Buffer.from(payloadStr, 'base64url').toString('utf8'));
        if (!payload || typeof payload !== 'object') return null;
        if (typeof payload.exp !== 'number' || Date.now() > payload.exp) return null;
        return payload;
    } catch (_) {
        return null;
    }
}

/**
 * 正式注册账号登录令牌（30 天有效）
 */
export function createAccountToken(username, masterKey) {
    return signTokenPayload(
        {
            u: username,
            v: true,
            exp: Date.now() + CONSTANTS.ACCOUNT_TOKEN_TTL_MS,
            n: crypto.randomBytes(8).toString('hex')
        },
        'account-auth',
        masterKey
    );
}

export function verifyAccountToken(token, masterKey) {
    const payload = verifyTokenPayload(token, 'account-auth', masterKey);
    if (!payload || typeof payload.u !== 'string' || payload.v !== true) return null;
    return { username: payload.u, verified: true };
}

/**
 * 房间级会话令牌（同时记录是否为已认证注册账号 v: boolean）
 */
export function createSessionToken(roomId, username, verified, masterKey) {
    return signTokenPayload(
        {
            r: roomId,
            u: username,
            v: Boolean(verified),
            exp: Date.now() + CONSTANTS.SESSION_TTL_MS,
            n: crypto.randomBytes(8).toString('hex')
        },
        'user-session',
        masterKey
    );
}

export function verifySessionToken(token, expectedRoomId, expectedUsername, masterKey) {
    const payload = verifyTokenPayload(token, 'user-session', masterKey);
    if (!payload) return null;
    if (payload.r !== expectedRoomId || payload.u !== expectedUsername) return null;
    return {
        roomId: payload.r,
        username: payload.u,
        verified: Boolean(payload.v)
    };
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
