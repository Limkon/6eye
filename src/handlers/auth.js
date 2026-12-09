import {
    hashPassword,
    verifyPassword,
    verifyInviteCode,
    createAccountToken,
    verifyAccountToken,
    jsonResponse
} from '../utils/helpers.js';
import { CONSTANTS } from '../constants.js';

const AUTH_INIT_SQL = [
    `CREATE TABLE IF NOT EXISTS accounts (
        username_lower TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        salt TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        last_login INTEGER NOT NULL
    );`
];

const initializedDbSet = new WeakSet();
const authInitPromiseMap = new WeakMap();

// 当未绑定 D1 数据库时的进程内存兜底账号表（方便零配置测试/演示）
const fallbackAccountsMap = new Map();

export async function ensureAuthTables(db) {
    if (!db || typeof db !== 'object') return;
    if (initializedDbSet.has(db)) return;
    if (authInitPromiseMap.has(db)) return authInitPromiseMap.get(db);

    const p = (async () => {
        try {
            const statements = AUTH_INIT_SQL.map(sql => db.prepare(sql));
            await db.batch(statements);
            initializedDbSet.add(db);
        } finally {
            authInitPromiseMap.delete(db);
        }
    })();

    authInitPromiseMap.set(db, p);
    return p;
}

function validateUsername(raw) {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (trimmed.length < CONSTANTS.MIN_USERNAME_LENGTH || trimmed.length > CONSTANTS.MAX_USERNAME_LENGTH) {
        return null;
    }
    if (/[\u0000-\u001F\u007F]/.test(trimmed)) {
        return null;
    }
    return trimmed;
}

function validatePassword(raw) {
    if (typeof raw !== 'string') return null;
    if (raw.length < CONSTANTS.MIN_PASSWORD_LENGTH || raw.length > CONSTANTS.MAX_PASSWORD_LENGTH) {
        return null;
    }
    return raw;
}

export async function getRegisteredAccount(db, username) {
    const key = String(username || '').trim().toLowerCase();
    if (!key) return null;

    if (!db) {
        return fallbackAccountsMap.get(key) || null;
    }

    await ensureAuthTables(db);
    return await db
        .prepare(`SELECT username_lower, username, password_hash, salt, created_at, last_login FROM accounts WHERE username_lower = ?`)
        .bind(key)
        .first();
}

async function parseBody(request) {
    try {
        const body = await request.json();
        return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
    } catch (_) {
        return null;
    }
}

export async function handleAuthRequest(request, context, url) {
    const pathParts = url.pathname.split('/');
    const action = pathParts[3];
    const { db, encryptionKey, inviteCodes, registrationEnabled } = context;

    // GET /api/auth/config — 前端查询当前站点是否开放了邀请码注册
    if (request.method === 'GET' && action === 'config') {
        return jsonResponse({
            registrationEnabled,
            inviteRequired: true
        });
    }

    // POST /api/auth/register — 邀请码制账号注册（未配置 INVITE_CODE 时一律拒绝注册）
    if (request.method === 'POST' && action === 'register') {
        if (!registrationEnabled) {
            return jsonResponse({ error: '当前站点未设置邀请码（INVITE_CODE），暂不开放新账号注册' }, 403);
        }

        const body = await parseBody(request);
        if (!body) return jsonResponse({ error: '请求格式错误' }, 400);

        const inviteInput = typeof body.inviteCode === 'string' ? body.inviteCode.trim() : '';
        if (!inviteInput) {
            return jsonResponse({ error: '请输入注册邀请码' }, 400);
        }
        if (!(await verifyInviteCode(inviteInput, inviteCodes, encryptionKey))) {
            return jsonResponse({ error: '邀请码无效或错误' }, 403);
        }

        const username = validateUsername(body.username);
        if (!username) {
            return jsonResponse(
                { error: `用户名长度需在 ${CONSTANTS.MIN_USERNAME_LENGTH}~${CONSTANTS.MAX_USERNAME_LENGTH} 个字符之间` },
                400
            );
        }

        const password = validatePassword(body.password);
        if (!password) {
            return jsonResponse(
                { error: `密码长度需在 ${CONSTANTS.MIN_PASSWORD_LENGTH}~${CONSTANTS.MAX_PASSWORD_LENGTH} 个字符之间` },
                400
            );
        }

        const usernameLower = username.toLowerCase();
        const existing = await getRegisteredAccount(db, usernameLower);
        if (existing) {
            return jsonResponse({ error: '该用户名已被注册，请直接登录或更换用户名' }, 409);
        }

        const { saltHex, hashHex } = await hashPassword(password);
        const now = Date.now();

        if (db) {
            await ensureAuthTables(db);
            try {
                await db
                    .prepare(
                        `INSERT INTO accounts (username_lower, username, password_hash, salt, created_at, last_login)
                         VALUES (?, ?, ?, ?, ?, ?)`
                    )
                    .bind(usernameLower, username, hashHex, saltHex, now, now)
                    .run();
            } catch (e) {
                if (e && e.message && e.message.toLowerCase().includes('unique')) {
                    return jsonResponse({ error: '该用户名已被注册' }, 409);
                }
                throw e;
            }
        } else {
            fallbackAccountsMap.set(usernameLower, {
                username_lower: usernameLower,
                username,
                password_hash: hashHex,
                salt: saltHex,
                created_at: now,
                last_login: now
            });
        }

        const accountToken = await createAccountToken(username, encryptionKey);
        return jsonResponse({
            success: true,
            username,
            verified: true,
            accountToken
        });
    }

    // POST /api/auth/login
    if (request.method === 'POST' && action === 'login') {
        const body = await parseBody(request);
        if (!body) return jsonResponse({ error: '请求格式错误' }, 400);

        const usernameInput = typeof body.username === 'string' ? body.username.trim() : '';
        const passwordInput = typeof body.password === 'string' ? body.password : '';
        if (!usernameInput || !passwordInput) {
            return jsonResponse({ error: '请输入用户名和密码' }, 400);
        }

        const account = await getRegisteredAccount(db, usernameInput);
        if (!account || !(await verifyPassword(passwordInput, account.salt, account.password_hash))) {
            return jsonResponse({ error: '用户名或密码错误' }, 401);
        }

        const now = Date.now();
        if (db) {
            await db
                .prepare(`UPDATE accounts SET last_login = ? WHERE username_lower = ?`)
                .bind(now, account.username_lower)
                .run();
        } else {
            account.last_login = now;
        }

        const accountToken = await createAccountToken(account.username, encryptionKey);
        return jsonResponse({
            success: true,
            username: account.username,
            verified: true,
            accountToken
        });
    }

    // GET /api/auth/me
    if (request.method === 'GET' && action === 'me') {
        const token = (request.headers.get('X-Account-Token') || '').trim();
        if (!token) {
            return jsonResponse({ authenticated: false, registrationEnabled });
        }
        const verified = await verifyAccountToken(token, encryptionKey);
        if (!verified) {
            return jsonResponse({ authenticated: false, registrationEnabled }, 401);
        }
        if (db) {
            const account = await getRegisteredAccount(db, verified.username);
            if (!account) {
                return jsonResponse({ authenticated: false, registrationEnabled }, 401);
            }
            return jsonResponse({
                authenticated: true,
                username: account.username,
                verified: true,
                registrationEnabled
            });
        }
        return jsonResponse({
            authenticated: true,
            username: verified.username,
            verified: true,
            registrationEnabled
        });
    }

    return jsonResponse({ error: 'Not Found' }, 404);
}
