import {
    encryptMessage,
    decryptMessage,
    hashAuthToken,
    timingSafeEqualHex,
    createSessionToken,
    verifySessionToken,
    jsonResponse
} from '../utils/helpers.js';
import { CONSTANTS } from '../constants.js';

// 定义建表语句
const INIT_SQL = [
    `CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_id TEXT NOT NULL,
        username TEXT NOT NULL,
        content TEXT NOT NULL,
        iv TEXT NOT NULL,
        timestamp INTEGER NOT NULL
    );`,
    `CREATE TABLE IF NOT EXISTS users (
        room_id TEXT NOT NULL,
        username TEXT NOT NULL,
        last_seen INTEGER NOT NULL,
        PRIMARY KEY (room_id, username)
    );`,
    `CREATE TABLE IF NOT EXISTS rooms (
        room_id TEXT PRIMARY KEY,
        auth_hash TEXT,
        created_at INTEGER NOT NULL,
        last_active INTEGER NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_messages_room ON messages(room_id, timestamp);`,
    `CREATE INDEX IF NOT EXISTS idx_users_room ON users(room_id, last_seen);`,
    `CREATE INDEX IF NOT EXISTS idx_rooms_active ON rooms(last_active);`
];

let tablesInitialized = false;
let initPromise = null;

// 辅助函数：带重试的数据库执行器
async function runWithRetry(dbOperation, retries = 3, delay = 150) {
    for (let i = 0; i < retries; i++) {
        try {
            return await dbOperation();
        } catch (e) {
            if (i === retries - 1) throw e;

            const isLockError = e && e.message && (e.message.includes('locked') || e.message.includes('busy'));
            if (isLockError) {
                const jitter = Math.random() * 50;
                await new Promise(r => setTimeout(r, delay + jitter));
            } else {
                throw e;
            }
        }
    }
}

export async function ensureTables(db) {
    if (tablesInitialized) return;
    if (initPromise) return initPromise;

    initPromise = (async () => {
        try {
            await runWithRetry(async () => {
                const statements = INIT_SQL.map(sql => db.prepare(sql));
                await db.batch(statements);
            });
            tablesInitialized = true;
        } finally {
            initPromise = null;
        }
    })();

    return initPromise;
}

async function parseJsonBody(request) {
    try {
        const body = await request.json();
        return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
    } catch (_) {
        return null;
    }
}

function getBearerOrHeaderToken(request, headerName) {
    const val = request.headers.get(headerName);
    return typeof val === 'string' && val.trim() ? val.trim() : null;
}

async function verifyOrBindRoomAccess(db, roomId, clientAuthToken, encryptionKey, bindIfNew = false) {
    const roomRecord = await db.prepare(`SELECT auth_hash, last_active FROM rooms WHERE room_id = ?`).bind(roomId).first();
    const now = Date.now();
    const expiredThreshold = now - CONSTANTS.CLEANUP_TIMEOUT_MS;

    // 若房间超过清理周期无活动且当前已无残留消息，则允许重新创建/绑定密码
    let effectiveRecord = roomRecord;
    if (roomRecord && roomRecord.last_active < expiredThreshold) {
        const msgCheck = await db.prepare(`SELECT 1 FROM messages WHERE room_id = ? LIMIT 1`).bind(roomId).first();
        if (!msgCheck) {
            effectiveRecord = null;
        }
    }

    const incomingHash = clientAuthToken ? hashAuthToken(clientAuthToken, encryptionKey) : null;

    if (!effectiveRecord) {
        if (bindIfNew) {
            await runWithRetry(async () => {
                await db
                    .prepare(
                        `INSERT INTO rooms (room_id, auth_hash, created_at, last_active) VALUES (?, ?, ?, ?)
                         ON CONFLICT(room_id) DO UPDATE SET auth_hash = excluded.auth_hash, last_active = excluded.last_active`
                    )
                    .bind(roomId, incomingHash, now, now)
                    .run();
            });
        }
        return { ok: true };
    }

    // 如果房间设置了密码（auth_hash 非空），必须提供匹配的房间认证令牌
    if (effectiveRecord.auth_hash) {
        if (!incomingHash || !timingSafeEqualHex(effectiveRecord.auth_hash, incomingHash)) {
            return { ok: false, status: 403, error: '房间密码错误或无权访问' };
        }
    } else if (incomingHash) {
        // 房间原本为公开无密码房间，但客户端带了密码进入，提示不匹配以防加密消息对其他人乱码
        return { ok: false, status: 403, error: '该房间未设置密码，请清空密码后进入' };
    }

    return { ok: true };
}

export async function handleApiRequest(request, context, url, ctx) {
    const pathParts = url.pathname.split('/');
    const { db, encryptionKey } = context;

    // 手动初始化接口：POST /api/init
    if (pathParts[2] === 'init' && !pathParts[3]) {
        if (request.method !== 'POST') {
            return jsonResponse({ error: 'Method Not Allowed' }, 405);
        }
        tablesInitialized = false;
        try {
            await ensureTables(db);
            return jsonResponse({ success: true, message: '初始化成功' });
        } catch (e) {
            console.error('Manual init error:', e);
            return jsonResponse({ error: 'Database initialization failed' }, 500);
        }
    }

    if (pathParts[2] !== 'room') {
        return jsonResponse({ error: 'Not Found' }, 404);
    }

    let roomId = '';
    try {
        roomId = decodeURIComponent(pathParts[3] || '').trim();
    } catch (_) {
        return jsonResponse({ error: 'Invalid Room ID encoding' }, 400);
    }
    const action = pathParts[4];

    if (!roomId || roomId.length > CONSTANTS.MAX_ROOM_ID_LENGTH) {
        return jsonResponse({ error: 'Invalid or missing Room ID' }, 400);
    }

    const clientRoomAuth = getBearerOrHeaderToken(request, 'X-Room-Auth');
    const sessionToken = getBearerOrHeaderToken(request, 'X-Session-Token');

    // GET /api/room/:roomId/messages
    if (request.method === 'GET' && action === 'messages') {
        await ensureTables(db);

        const access = await verifyOrBindRoomAccess(db, roomId, clientRoomAuth, encryptionKey, false);
        if (!access.ok) {
            return jsonResponse({ error: access.error }, access.status);
        }

        const currentUser = url.searchParams.get('user');

        // 仅当提供了与用户名匹配的有效会话令牌时，才后台更新该用户的在线心跳（防止伪造他人在线状态）
        if (
            currentUser &&
            currentUser.length <= CONSTANTS.MAX_USERNAME_LENGTH &&
            sessionToken &&
            verifySessionToken(sessionToken, roomId, currentUser, encryptionKey)
        ) {
            const now = Date.now();
            const updateHeartbeat = async () => {
                try {
                    await db
                        .prepare(
                            `INSERT INTO users (room_id, username, last_seen) VALUES (?, ?, ?)
                             ON CONFLICT(room_id, username) DO UPDATE SET last_seen = excluded.last_seen`
                        )
                        .bind(roomId, currentUser, now)
                        .run();
                } catch (_) {
                    // 忽略后台心跳更新失败
                }
            };
            if (ctx && typeof ctx.waitUntil === 'function') {
                ctx.waitUntil(updateHeartbeat());
            } else {
                updateHeartbeat();
            }
        }

        const activeThreshold = Date.now() - CONSTANTS.USER_TIMEOUT_MS;

        const [usersResult, messagesResult] = await Promise.all([
            db.prepare(`SELECT username FROM users WHERE room_id = ? AND last_seen > ?`).bind(roomId, activeThreshold).all(),
            db
                .prepare(`SELECT id, username, content, iv, timestamp FROM messages WHERE room_id = ? ORDER BY timestamp DESC, id DESC LIMIT ?`)
                .bind(roomId, CONSTANTS.MAX_MESSAGES_RETRIEVE)
                .all()
        ]);

        const users = usersResult.results || [];
        const messages = messagesResult.results || [];

        const decryptedMessages = messages
            .reverse()
            .map(msg => {
                const content = decryptMessage(msg.content, msg.iv, encryptionKey, {
                    roomId,
                    username: msg.username,
                    timestamp: msg.timestamp
                });
                return content !== null
                    ? { id: msg.id, username: msg.username, message: content, timestamp: msg.timestamp }
                    : null;
            })
            .filter(Boolean);

        return jsonResponse({ messages: decryptedMessages, users: users.map(u => u.username) });
    }

    // POST /api/room/:roomId/join
    if (request.method === 'POST' && action === 'join') {
        await ensureTables(db);

        const body = await parseJsonBody(request);
        if (!body || typeof body.username !== 'string') {
            return jsonResponse({ error: 'Invalid request body' }, 400);
        }

        const username = body.username.trim();
        if (!username || username.length > CONSTANTS.MAX_USERNAME_LENGTH) {
            return jsonResponse({ error: 'Invalid username' }, 400);
        }

        const roomAuth = typeof body.authToken === 'string' && body.authToken ? body.authToken : clientRoomAuth;
        const access = await verifyOrBindRoomAccess(db, roomId, roomAuth, encryptionKey, true);
        if (!access.ok) {
            return jsonResponse({ error: access.error }, access.status);
        }

        const now = Date.now();
        const activeThreshold = now - CONSTANTS.USER_TIMEOUT_MS;

        // 防止冒充当前正在线的同名用户（除非客户端持有该用户本人的有效会话 Token）
        const existingUser = await db
            .prepare(`SELECT last_seen FROM users WHERE room_id = ? AND username = ?`)
            .bind(roomId, username)
            .first();

        if (existingUser && existingUser.last_seen > activeThreshold) {
            if (!sessionToken || !verifySessionToken(sessionToken, roomId, username, encryptionKey)) {
                return jsonResponse({ error: '该昵称当前正在线，请更换称呼' }, 409);
            }
        }

        await runWithRetry(async () => {
            await db.batch([
                db
                    .prepare(
                        `INSERT INTO users (room_id, username, last_seen) VALUES (?, ?, ?)
                         ON CONFLICT(room_id, username) DO UPDATE SET last_seen = excluded.last_seen`
                    )
                    .bind(roomId, username, now),
                db.prepare(`UPDATE rooms SET last_active = ? WHERE room_id = ?`).bind(now, roomId)
            ]);
        });

        const issuedToken = createSessionToken(roomId, username, encryptionKey);
        return jsonResponse({ success: true, sessionToken: issuedToken });
    }

    // POST /api/room/:roomId/send
    if (request.method === 'POST' && action === 'send') {
        await ensureTables(db);

        const body = await parseJsonBody(request);
        if (!body || typeof body.username !== 'string' || typeof body.message !== 'string') {
            return jsonResponse({ error: 'Invalid request body' }, 400);
        }

        const username = body.username.trim();
        const message = body.message;

        if (
            !username ||
            !message.trim() ||
            username.length > CONSTANTS.MAX_USERNAME_LENGTH ||
            message.length > CONSTANTS.MAX_MESSAGE_LENGTH
        ) {
            return jsonResponse({ error: 'Invalid or oversized data' }, 400);
        }

        // 强制校验发言者会话 Token，防止身份伪造与未加入直接灌水
        if (!sessionToken || !verifySessionToken(sessionToken, roomId, username, encryptionKey)) {
            return jsonResponse({ error: '会话无效或已过期，请重新加入聊天' }, 401);
        }

        const access = await verifyOrBindRoomAccess(db, roomId, clientRoomAuth, encryptionKey, false);
        if (!access.ok) {
            return jsonResponse({ error: access.error }, access.status);
        }

        const now = Date.now();
        const encrypted = encryptMessage(message, encryptionKey, {
            roomId,
            username,
            timestamp: now
        });

        if (!encrypted) {
            return jsonResponse({ error: 'Message encryption failed' }, 500);
        }

        await runWithRetry(async () => {
            await db.batch([
                db
                    .prepare(`INSERT INTO messages (room_id, username, content, iv, timestamp) VALUES (?, ?, ?, ?, ?)`)
                    .bind(roomId, username, encrypted.encrypted, encrypted.iv, now),
                db
                    .prepare(
                        `INSERT INTO users (room_id, username, last_seen) VALUES (?, ?, ?)
                         ON CONFLICT(room_id, username) DO UPDATE SET last_seen = excluded.last_seen`
                    )
                    .bind(roomId, username, now),
                db.prepare(`UPDATE rooms SET last_active = ? WHERE room_id = ?`).bind(now, roomId)
            ]);
        });

        return jsonResponse({ success: true });
    }

    // POST /api/room/:roomId/destroy
    if (request.method === 'POST' && action === 'destroy') {
        await ensureTables(db);

        const body = (await parseJsonBody(request)) || {};
        const username = typeof body.username === 'string' ? body.username.trim() : '';

        // 销毁操作必须持有当前房间成员的有效会话令牌，并通过房间密码校验
        if (!username || !sessionToken || !verifySessionToken(sessionToken, roomId, username, encryptionKey)) {
            return jsonResponse({ error: '需要先加入房间才能执行销毁操作' }, 401);
        }

        const access = await verifyOrBindRoomAccess(db, roomId, clientRoomAuth, encryptionKey, false);
        if (!access.ok) {
            return jsonResponse({ error: access.error }, access.status);
        }

        try {
            await db.batch([
                db.prepare(`DELETE FROM messages WHERE room_id = ?`).bind(roomId),
                db.prepare(`DELETE FROM users WHERE room_id = ?`).bind(roomId),
                db.prepare(`DELETE FROM rooms WHERE room_id = ?`).bind(roomId)
            ]);
            return jsonResponse({ success: true });
        } catch (e) {
            console.error('Destroy error:', e);
            return jsonResponse({ error: 'Destroy failed' }, 500);
        }
    }

    return jsonResponse({ error: 'Not Found' }, 404);
}
