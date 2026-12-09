import { CONSTANTS } from '../constants.js';

/**
 * 纯 Web 标准（Web Crypto API + Uint8Array + TextEncoder）加密与令牌工具库。
 * 零 `node:crypto` / `node:buffer` 依赖，在 Cloudflare Pages / Workers 默认环境下
 * 无需配置 `nodejs_compat` 兼容性标志即可直接运行，同时 100% 兼容 Node.js 18+。
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function bytesToHex(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
        out += bytes[i].toString(16).padStart(2, '0');
    }
    return out;
}

export function hexToBytes(hex) {
    if (typeof hex !== 'string' || hex.length % 2 !== 0) return null;
    const len = hex.length / 2;
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        const byte = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
        if (Number.isNaN(byte)) return null;
        out[i] = byte;
    }
    return out;
}

export function randomHex(byteLength = 32) {
    const buf = new Uint8Array(byteLength);
    globalThis.crypto.getRandomValues(buf);
    return bytesToHex(buf);
}

function bytesToBase64Url(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url) {
    if (typeof b64url !== 'string' || !b64url) return null;
    try {
        let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4 !== 0) b64 += '=';
        const binary = atob(b64);
        const out = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            out[i] = binary.charCodeAt(i);
        }
        return out;
    } catch (_) {
        return null;
    }
}

export function timingSafeEqualBytes(a, b) {
    if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array) || a.length !== b.length) {
        return false;
    }
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
        diff |= a[i] ^ b[i];
    }
    return diff === 0;
}

export function timingSafeEqualHex(hexA, hexB) {
    if (typeof hexA !== 'string' || typeof hexB !== 'string' || hexA.length !== hexB.length || hexA.length % 2 !== 0) {
        return false;
    }
    const bufA = hexToBytes(hexA);
    const bufB = hexToBytes(hexB);
    if (!bufA || !bufB) return false;
    return timingSafeEqualBytes(bufA, bufB);
}

async function hmacSha256Bytes(keyBytes, messageBytes) {
    const cryptoKey = await globalThis.crypto.subtle.importKey(
        'raw',
        keyBytes,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
    );
    const sig = await globalThis.crypto.subtle.sign('HMAC', cryptoKey, messageBytes);
    return new Uint8Array(sig);
}

async function derivePurposeKeyBytes(masterKeyBytes, purpose) {
    return await hmacSha256Bytes(masterKeyBytes, textEncoder.encode(`6eye:${purpose}`));
}

export async function hashAuthToken(authToken, masterKeyBytes) {
    if (typeof authToken !== 'string' || !authToken || !(masterKeyBytes instanceof Uint8Array)) return null;
    const purposeKey = await derivePurposeKeyBytes(masterKeyBytes, 'room-auth');
    const digest = await hmacSha256Bytes(purposeKey, textEncoder.encode(authToken));
    return bytesToHex(digest);
}

/**
 * 常量时间校验任意长度邀请码（对两边做 HMAC-SHA256 后定长比对）
 */
export async function verifyInviteCode(inputCode, allowedCodes, masterKeyBytes) {
    if (typeof inputCode !== 'string' || !inputCode.trim() || !Array.isArray(allowedCodes) || allowedCodes.length === 0) {
        return false;
    }
    const purposeKey = await derivePurposeKeyBytes(masterKeyBytes, 'invite-code');
    const inputDigest = await hmacSha256Bytes(purposeKey, textEncoder.encode(inputCode.trim()));

    let matched = false;
    for (const valid of allowedCodes) {
        const validDigest = await hmacSha256Bytes(purposeKey, textEncoder.encode(valid));
        if (timingSafeEqualBytes(inputDigest, validDigest)) {
            matched = true;
        }
    }
    return matched;
}

/**
 * 密码安全哈希（Web Crypto PBKDF2-HMAC-SHA256）
 */
export async function hashPassword(password, saltHex = null) {
    const salt = saltHex ? hexToBytes(saltHex) : (() => {
        const s = new Uint8Array(16);
        globalThis.crypto.getRandomValues(s);
        return s;
    })();

    const baseKey = await globalThis.crypto.subtle.importKey(
        'raw',
        textEncoder.encode(password),
        'PBKDF2',
        false,
        ['deriveBits']
    );

    const bits = await globalThis.crypto.subtle.deriveBits(
        {
            name: 'PBKDF2',
            salt,
            iterations: CONSTANTS.PBKDF2_ITERATIONS,
            hash: 'SHA-256'
        },
        baseKey,
        256
    );

    return {
        saltHex: bytesToHex(salt),
        hashHex: bytesToHex(new Uint8Array(bits))
    };
}

export async function verifyPassword(password, saltHex, expectedHashHex) {
    if (typeof password !== 'string' || !saltHex || !expectedHashHex) return false;
    try {
        const { hashHex } = await hashPassword(password, saltHex);
        return timingSafeEqualHex(hashHex, expectedHashHex);
    } catch (_) {
        return false;
    }
}

async function signTokenPayload(payloadObj, purpose, masterKeyBytes) {
    const payloadBytes = textEncoder.encode(JSON.stringify(payloadObj));
    const payloadStr = bytesToBase64Url(payloadBytes);
    const sigKey = await derivePurposeKeyBytes(masterKeyBytes, purpose);
    const sigBytes = await hmacSha256Bytes(sigKey, textEncoder.encode(payloadStr));
    const sigStr = bytesToBase64Url(sigBytes);
    return `${payloadStr}.${sigStr}`;
}

async function verifyTokenPayload(token, purpose, masterKeyBytes) {
    if (typeof token !== 'string' || !token.includes('.') || !(masterKeyBytes instanceof Uint8Array)) return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadStr, sigStr] = parts;
    if (!payloadStr || !sigStr) return null;

    try {
        const sigKey = await derivePurposeKeyBytes(masterKeyBytes, purpose);
        const expectedSig = await hmacSha256Bytes(sigKey, textEncoder.encode(payloadStr));
        const actualSig = base64UrlToBytes(sigStr);
        if (!actualSig || !timingSafeEqualBytes(expectedSig, actualSig)) {
            return null;
        }
        const payloadBytes = base64UrlToBytes(payloadStr);
        if (!payloadBytes) return null;
        const payload = JSON.parse(textDecoder.decode(payloadBytes));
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
export async function createAccountToken(username, masterKeyBytes) {
    return await signTokenPayload(
        {
            u: username,
            v: true,
            exp: Date.now() + CONSTANTS.ACCOUNT_TOKEN_TTL_MS,
            n: randomHex(8)
        },
        'account-auth',
        masterKeyBytes
    );
}

export async function verifyAccountToken(token, masterKeyBytes) {
    const payload = await verifyTokenPayload(token, 'account-auth', masterKeyBytes);
    if (!payload || typeof payload.u !== 'string' || payload.v !== true) return null;
    return { username: payload.u, verified: true };
}

/**
 * 房间级会话令牌（同时记录是否为已认证注册账号 v: boolean）
 */
export async function createSessionToken(roomId, username, verified, masterKeyBytes) {
    return await signTokenPayload(
        {
            r: roomId,
            u: username,
            v: Boolean(verified),
            exp: Date.now() + CONSTANTS.SESSION_TTL_MS,
            n: randomHex(8)
        },
        'user-session',
        masterKeyBytes
    );
}

export async function verifySessionToken(token, expectedRoomId, expectedUsername, masterKeyBytes) {
    const payload = await verifyTokenPayload(token, 'user-session', masterKeyBytes);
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
