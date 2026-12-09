import { Buffer } from 'node:buffer';
import {
    hashAuthToken,
    timingSafeEqualHex,
    createSessionToken,
    verifySessionToken,
    jsonResponse
} from '../utils/helpers.js';
import { CONSTANTS } from '../constants.js';

/**
 * 纯内存房间状态机（方案 B：聊天消息与在线状态 100% 驻留内存，绝不落盘；
 * 当房间内最后一名成员离开或超时离线后，立即自动销毁房间并清空全部聊天记录）。
 *
 * 同时被 Cloudflare Durable Object (`ChatRoomDO`) 与 Node.js / 单实例内存管理器复用。
 */
export class InMemoryRoomEngine {
    constructor(roomId, onEmptyCallback = null) {
        this.roomId = roomId;
        this.authHash = undefined; // undefined = 尚未初始化；null = 公开无密码房间；string = 加密房间哈希
        this.nextMsgId = 1;
        this.messages = []; // 仅在线期间暂存最近 MAX_MEMORY_MESSAGES 条消息
        this.httpUsers = new Map(); // HTTP 降级模式在线心跳表: usernameLower -> { username, verified, lastSeen }
        this.wsClients = new Set(); // WebSocket 实时连接集合: { send(str), close(code, reason), username, verified }
        this.onEmptyCallback = onEmptyCallback;
        this.idleCheckTimer = null;
    }

    isInitialized() {
        return this.authHash !== undefined;
    }

    /**
     * 统计当前活跃成员（合并 WebSocket 连接与未超时的 HTTP 成员）
     */
    getActiveUsers() {
        const now = Date.now();
        const threshold = now - CONSTANTS.USER_TIMEOUT_MS;

        for (const [k, u] of this.httpUsers.entries()) {
            if (u.lastSeen <= threshold) {
                this.httpUsers.delete(k);
            }
        }

        const userMap = new Map();
        for (const [k, u] of this.httpUsers.entries()) {
            userMap.set(k, { username: u.username, verified: Boolean(u.verified) });
        }
        for (const client of this.wsClients) {
            if (client.username) {
                const k = client.username.toLowerCase();
                const prev = userMap.get(k);
                userMap.set(k, {
                    username: client.username,
                    verified: Boolean(client.verified || (prev && prev.verified))
                });
            }
        }

        return Array.from(userMap.values());
    }

    isUsernameOnline(username) {
        const target = username.toLowerCase();
        const active = this.getActiveUsers();
        return active.some(u => u.username.toLowerCase() === target);
    }

    /**
     * 核心“无人自动清空”检查：当既无活跃 WebSocket 连接，也无活跃在线用户时，
     * 立即彻底清空内存中的消息列表与房间密码状态。
     */
    checkAndPurgeIfEmpty() {
        const activeUsers = this.getActiveUsers();
        if (this.wsClients.size === 0 && activeUsers.length === 0) {
            this.resetMemory();
            return true;
        }
        return false;
    }

    resetMemory() {
        this.messages.length = 0;
        this.httpUsers.clear();
        this.authHash = undefined;
        this.nextMsgId = 1;
        if (this.idleCheckTimer) {
            clearTimeout(this.idleCheckTimer);
            this.idleCheckTimer = null;
        }
        if (typeof this.onEmptyCallback === 'function') {
            this.onEmptyCallback(this.roomId);
        }
    }

    scheduleHttpIdlePurge() {
        if (this.idleCheckTimer) {
            clearTimeout(this.idleCheckTimer);
        }
        this.idleCheckTimer = setTimeout(() => {
            this.idleCheckTimer = null;
            this.checkAndPurgeIfEmpty();
        }, CONSTANTS.USER_TIMEOUT_MS + 500);
        if (this.idleCheckTimer && typeof this.idleCheckTimer.unref === 'function') {
            this.idleCheckTimer.unref();
        }
    }

    verifyOrBindAccess(clientAuthToken, encryptionKey, bindIfNew = false) {
        // 先清理可能已全部超时的旧会话（若上次所有人已离线，房间应视为空房间重新初始化）
        if (this.isInitialized() && this.wsClients.size === 0) {
            this.getActiveUsers();
            if (this.httpUsers.size === 0) {
                this.resetMemory();
            }
        }

        const incomingHash = clientAuthToken ? hashAuthToken(clientAuthToken, encryptionKey) : null;

        if (!this.isInitialized()) {
            if (bindIfNew) {
                this.authHash = incomingHash; // null 表示公开房间，hex 表示密码保护房间
            }
            return { ok: true };
        }

        if (this.authHash) {
            if (!incomingHash || !timingSafeEqualHex(this.authHash, incomingHash)) {
                return { ok: false, status: 403, error: '房间密码错误或无权访问' };
            }
        } else if (incomingHash) {
            return { ok: false, status: 403, error: '该房间未设置密码，请清空密码后进入' };
        }

        return { ok: true };
    }

    broadcast(payloadObj) {
        const raw = JSON.stringify(payloadObj);
        for (const client of Array.from(this.wsClients)) {
            try {
                client.send(raw);
            } catch (_) {
                this.wsClients.delete(client);
            }
        }
    }

    broadcastUsers() {
        this.broadcast({
            type: 'users',
            users: this.getActiveUsers()
        });
    }

    appendMessage(username, verified, text) {
        const msg = {
            id: this.nextMsgId++,
            username,
            verified: Boolean(verified),
            message: text,
            timestamp: Date.now()
        };
        this.messages.push(msg);
        if (this.messages.length > CONSTANTS.MAX_MEMORY_MESSAGES) {
            this.messages.shift();
        }
        this.broadcast({
            type: 'message',
            data: msg
        });
        return msg;
    }

    /**
     * 接入一个已通过会话校验的实时客户端（支持标准 WebSocket 或自定义适配器）
     */
    attachClient(clientAdapter) {
        this.wsClients.add(clientAdapter);
        if (clientAdapter.username) {
            // 移除同名 HTTP 轮询占位，统一由长连接接管在线状态
            this.httpUsers.delete(clientAdapter.username.toLowerCase());
        }

        // 初次连接下发当前在线期间暂存的内存滑窗消息与在线用户列表
        try {
            clientAdapter.send(
                JSON.stringify({
                    type: 'init',
                    messages: this.messages,
                    users: this.getActiveUsers()
                })
            );
        } catch (_) {}

        this.broadcastUsers();
    }

    handleClientFrame(clientAdapter, rawData) {
        let packet;
        try {
            const str = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
            packet = JSON.parse(str);
        } catch (_) {
            return;
        }
        if (!packet || typeof packet !== 'object') return;

        if (packet.type === 'ping') {
            try {
                clientAdapter.send(JSON.stringify({ type: 'pong', t: Date.now() }));
            } catch (_) {}
            return;
        }

        if (packet.type === 'send') {
            if (!clientAdapter.username) return;
            const message = typeof packet.message === 'string' ? packet.message : '';
            if (!message.trim() || message.length > CONSTANTS.MAX_MESSAGE_LENGTH) {
                try {
                    clientAdapter.send(JSON.stringify({ type: 'error', error: '消息内容为空或超出长度限制' }));
                } catch (_) {}
                return;
            }
            this.appendMessage(clientAdapter.username, clientAdapter.verified, message);
        }
    }

    detachClient(clientAdapter) {
        if (!this.wsClients.has(clientAdapter)) return;
        this.wsClients.delete(clientAdapter);

        const purged = this.checkAndPurgeIfEmpty();
        if (!purged) {
            this.broadcastUsers();
        }
    }

    destroyRoom() {
        this.broadcast({ type: 'room_destroyed' });
        for (const client of Array.from(this.wsClients)) {
            try {
                client.close(1000, 'Room destroyed');
            } catch (_) {}
        }
        this.wsClients.clear();
        this.resetMemory();
    }

    /**
     * 处理针对单个房间的 HTTP 操作（check / join / messages / send / leave / destroy）
     */
    async handleHttpAction(action, method, request, url, encryptionKey, preVerifiedJoinInfo = null) {
        const clientRoomAuth = (request.headers.get('X-Room-Auth') || url.searchParams.get('roomAuth') || '').trim() || null;
        const sessionToken = (request.headers.get('X-Session-Token') || url.searchParams.get('token') || '').trim() || null;

        // GET /messages （预检房间密码权限 + 拉取内存消息与在线列表）
        if (method === 'GET' && action === 'messages') {
            const access = this.verifyOrBindAccess(clientRoomAuth, encryptionKey, false);
            if (!access.ok) {
                return jsonResponse({ error: access.error }, access.status);
            }

            const currentUser = url.searchParams.get('user');
            if (currentUser && sessionToken) {
                const session = verifySessionToken(sessionToken, this.roomId, currentUser, encryptionKey);
                if (session) {
                    if (!this.isInitialized()) {
                        this.authHash = clientRoomAuth ? hashAuthToken(clientRoomAuth, encryptionKey) : null;
                    }
                    this.httpUsers.set(session.username.toLowerCase(), {
                        username: session.username,
                        verified: session.verified,
                        lastSeen: Date.now()
                    });
                    this.scheduleHttpIdlePurge();
                }
            }

            return jsonResponse({
                messages: this.messages,
                users: this.getActiveUsers()
            });
        }

        // POST /join （已在 API 层完成账号与昵称合法性核验）
        if (method === 'POST' && action === 'join') {
            const { username, verified, roomAuth } = preVerifiedJoinInfo;
            const effectiveRoomAuth = roomAuth || clientRoomAuth;

            const access = this.verifyOrBindAccess(effectiveRoomAuth, encryptionKey, true);
            if (!access.ok) {
                return jsonResponse({ error: access.error }, access.status);
            }

            // 防冒充：若同名昵称当前在线，除非持有同一会话 Token 或是已通过密码认证的注册账号本人，否则拒绝抢占
            if (this.isUsernameOnline(username) && !verified) {
                const existingSession = sessionToken
                    ? verifySessionToken(sessionToken, this.roomId, username, encryptionKey)
                    : null;
                if (!existingSession) {
                    return jsonResponse({ error: '该临时昵称当前正在房间内使用，请更换称呼' }, 409);
                }
            }

            this.httpUsers.set(username.toLowerCase(), {
                username,
                verified: Boolean(verified),
                lastSeen: Date.now()
            });
            this.scheduleHttpIdlePurge();
            this.broadcastUsers();

            const issuedToken = createSessionToken(this.roomId, username, verified, encryptionKey);
            return jsonResponse({
                success: true,
                username,
                verified: Boolean(verified),
                sessionToken: issuedToken
            });
        }

        // POST /send （HTTP 降级发送消息，同样纯内存广播与滑窗暂存）
        if (method === 'POST' && action === 'send') {
            let body = null;
            try {
                body = await request.json();
            } catch (_) {}
            if (!body || typeof body.username !== 'string' || typeof body.message !== 'string') {
                return jsonResponse({ error: 'Invalid request body' }, 400);
            }

            const username = body.username.trim();
            const message = body.message;
            if (!username || !message.trim() || message.length > CONSTANTS.MAX_MESSAGE_LENGTH) {
                return jsonResponse({ error: 'Invalid or oversized data' }, 400);
            }

            const session = sessionToken ? verifySessionToken(sessionToken, this.roomId, username, encryptionKey) : null;
            if (!session) {
                return jsonResponse({ error: '会话无效或已过期，请重新加入聊天' }, 401);
            }

            const access = this.verifyOrBindAccess(clientRoomAuth, encryptionKey, true);
            if (!access.ok) {
                return jsonResponse({ error: access.error }, access.status);
            }

            this.httpUsers.set(session.username.toLowerCase(), {
                username: session.username,
                verified: session.verified,
                lastSeen: Date.now()
            });
            this.scheduleHttpIdlePurge();
            this.appendMessage(session.username, session.verified, message);

            return jsonResponse({ success: true });
        }

        // POST /leave （主动离开房间，若为最后一人则立即清空内存记录）
        if (method === 'POST' && action === 'leave') {
            let body = {};
            try {
                body = await request.json();
            } catch (_) {}
            const username = typeof body.username === 'string' ? body.username.trim() : '';
            if (username && sessionToken && verifySessionToken(sessionToken, this.roomId, username, encryptionKey)) {
                this.httpUsers.delete(username.toLowerCase());
                const purged = this.checkAndPurgeIfEmpty();
                if (!purged) {
                    this.broadcastUsers();
                }
            }
            return jsonResponse({ success: true });
        }

        // POST /destroy （手动立即销毁房间）
        if (method === 'POST' && action === 'destroy') {
            let body = {};
            try {
                body = await request.json();
            } catch (_) {}
            const username = typeof body.username === 'string' ? body.username.trim() : '';
            if (!username || !sessionToken || !verifySessionToken(sessionToken, this.roomId, username, encryptionKey)) {
                return jsonResponse({ error: '需要先加入房间才能执行销毁操作' }, 401);
            }
            const access = this.verifyOrBindAccess(clientRoomAuth, encryptionKey, false);
            if (!access.ok) {
                return jsonResponse({ error: access.error }, access.status);
            }
            this.destroyRoom();
            return jsonResponse({ success: true });
        }

        return jsonResponse({ error: 'Not Found' }, 404);
    }
}

/**
 * 进程级房间注册表（用于 Node.js 服务器以及未配置 Durable Objects 时的单实例 Worker）
 */
const localRooms = new Map();

export function getOrCreateLocalRoom(roomId) {
    let engine = localRooms.get(roomId);
    if (!engine) {
        engine = new InMemoryRoomEngine(roomId, id => {
            localRooms.delete(id);
        });
        localRooms.set(roomId, engine);
    }
    return engine;
}

export function getLocalRoomCount() {
    return localRooms.size;
}

/**
 * Cloudflare Durable Object 类：每个 roomId 对应全球唯一内存实例，
 * 零 storage 写入（0 磁盘消耗），所有连接断开后内存自动清空回收。
 */
export class ChatRoomDO {
    constructor(state, env) {
        this.state = state;
        this.env = env;
        this.engine = null;
    }

    ensureEngine(roomId) {
        if (!this.engine) {
            this.engine = new InMemoryRoomEngine(roomId);
        }
        return this.engine;
    }

    getEncryptionKeyBuffer() {
        const keyHex = this.env.CHAT_ENCRYPTION_KEY;
        const bytes = new Uint8Array(32);
        for (let i = 0; i < 32; i++) {
            bytes[i] = parseInt(keyHex.slice(i * 2, i * 2 + 2), 16);
        }
        return Buffer.from(bytes);
    }

    async fetch(request) {
        const url = new URL(request.url);
        const roomId = decodeURIComponent(request.headers.get('X-Internal-Room-Id') || url.pathname.split('/')[3] || 'default');
        const action = request.headers.get('X-Internal-Action') || url.pathname.split('/')[4] || '';
        const engine = this.ensureEngine(roomId);
        const encryptionKey = this.getEncryptionKeyBuffer();

        // Cloudflare WebSocket Upgrade 处理
        if (action === 'ws' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
            const roomAuth = url.searchParams.get('roomAuth') || '';
            const token = url.searchParams.get('token') || '';
            const username = url.searchParams.get('user') || '';

            const session = verifySessionToken(token, roomId, username, encryptionKey);
            if (!session) {
                return new Response('Unauthorized session', { status: 401 });
            }
            const access = engine.verifyOrBindAccess(roomAuth || null, encryptionKey, true);
            if (!access.ok) {
                return new Response(access.error, { status: access.status });
            }

            // eslint-disable-next-line no-undef
            const pair = new WebSocketPair();
            const [clientWs, serverWs] = Object.values(pair);
            serverWs.accept();

            const adapter = {
                username: session.username,
                verified: session.verified,
                send: data => serverWs.send(data),
                close: (code, reason) => serverWs.close(code, reason)
            };

            engine.attachClient(adapter);

            serverWs.addEventListener('message', evt => {
                engine.handleClientFrame(adapter, evt.data);
            });
            serverWs.addEventListener('close', () => {
                engine.detachClient(adapter);
            });
            serverWs.addEventListener('error', () => {
                engine.detachClient(adapter);
            });

            return new Response(null, { status: 101, webSocket: clientWs });
        }

        let preVerifiedJoinInfo = null;
        if (action === 'join' && request.method === 'POST') {
            preVerifiedJoinInfo = await request.json();
        }

        return await engine.handleHttpAction(action, request.method, request, url, encryptionKey, preVerifiedJoinInfo);
    }
}
