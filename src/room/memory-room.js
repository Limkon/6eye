import {
    hexToBytes,
    hashAuthToken,
    timingSafeEqualHex,
    createSessionToken,
    verifySessionToken,
    jsonResponse
} from '../utils/helpers.js';
import { resolveRuntimeMasterKey } from '../config.js';
import { CONSTANTS } from '../constants.js';

const textDecoder = new TextDecoder();

/**
 * 纯内存房间状态机（方案 B：聊天消息与在线状态 100% 驻留内存，绝不落盘；
 * 当房间内最后一名成员离开或超时离线后，立即自动销毁房间并清空全部聊天记录）。
 *
 * 零 Node.js 内置模块依赖（无需 `nodejs_compat`），同时被 Cloudflare Durable Object (`ChatRoomDO`)、
 * Cloudflare Pages 零配置模式以及 Node.js 内存管理器复用。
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

    async verifyOrBindAccess(clientAuthToken, encryptionKey, bindIfNew = false) {
        if (this.isInitialized() && this.wsClients.size === 0) {
            this.getActiveUsers();
            if (this.httpUsers.size === 0) {
                this.resetMemory();
            }
        }

        const incomingHash = clientAuthToken ? await hashAuthToken(clientAuthToken, encryptionKey) : null;

        if (!this.isInitialized()) {
            if (bindIfNew) {
                this.authHash = incomingHash;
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

    attachClient(clientAdapter) {
        this.wsClients.add(clientAdapter);
        if (clientAdapter.username) {
            this.httpUsers.delete(clientAdapter.username.toLowerCase());
        }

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
            let str;
            if (typeof rawData === 'string') {
                str = rawData;
            } else if (rawData instanceof ArrayBuffer) {
                str = textDecoder.decode(new Uint8Array(rawData));
            } else if (ArrayBuffer.isView(rawData)) {
                str = textDecoder.decode(rawData);
            } else {
                str = String(rawData);
            }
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

    async handleHttpAction(action, method, request, url, encryptionKey, preVerifiedJoinInfo = null) {
        const clientRoomAuth = (request.headers.get('X-Room-Auth') || url.searchParams.get('roomAuth') || '').trim() || null;
        const sessionToken = (request.headers.get('X-Session-Token') || url.searchParams.get('token') || '').trim() || null;

        // GET /messages
        if (method === 'GET' && action === 'messages') {
            const access = await this.verifyOrBindAccess(clientRoomAuth, encryptionKey, false);
            if (!access.ok) {
                return jsonResponse({ error: access.error }, access.status);
            }

            const currentUser = url.searchParams.get('user');
            if (currentUser && sessionToken) {
                const session = await verifySessionToken(sessionToken, this.roomId, currentUser, encryptionKey);
                if (session) {
                    if (!this.isInitialized()) {
                        this.authHash = clientRoomAuth ? await hashAuthToken(clientRoomAuth, encryptionKey) : null;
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

        // POST /join
        if (method === 'POST' && action === 'join') {
            const { username, verified, roomAuth } = preVerifiedJoinInfo;
            const effectiveRoomAuth = roomAuth || clientRoomAuth;

            const access = await this.verifyOrBindAccess(effectiveRoomAuth, encryptionKey, true);
            if (!access.ok) {
                return jsonResponse({ error: access.error }, access.status);
            }

            if (this.isUsernameOnline(username) && !verified) {
                const existingSession = sessionToken
                    ? await verifySessionToken(sessionToken, this.roomId, username, encryptionKey)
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

            const issuedToken = await createSessionToken(this.roomId, username, verified, encryptionKey);
            return jsonResponse({
                success: true,
                username,
                verified: Boolean(verified),
                sessionToken: issuedToken
            });
        }

        // POST /send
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

            const session = sessionToken ? await verifySessionToken(sessionToken, this.roomId, username, encryptionKey) : null;
            if (!session) {
                return jsonResponse({ error: '会话无效或已过期，请重新加入聊天' }, 401);
            }

            const access = await this.verifyOrBindAccess(clientRoomAuth, encryptionKey, true);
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

        // POST /leave
        if (method === 'POST' && action === 'leave') {
            let body = {};
            try {
                body = await request.json();
            } catch (_) {}
            const username = typeof body.username === 'string' ? body.username.trim() : '';
            if (username && sessionToken && (await verifySessionToken(sessionToken, this.roomId, username, encryptionKey))) {
                this.httpUsers.delete(username.toLowerCase());
                const purged = this.checkAndPurgeIfEmpty();
                if (!purged) {
                    this.broadcastUsers();
                }
            }
            return jsonResponse({ success: true });
        }

        // POST /destroy
        if (method === 'POST' && action === 'destroy') {
            let body = {};
            try {
                body = await request.json();
            } catch (_) {}
            const username = typeof body.username === 'string' ? body.username.trim() : '';
            if (!username || !sessionToken || !(await verifySessionToken(sessionToken, this.roomId, username, encryptionKey))) {
                return jsonResponse({ error: '需要先加入房间才能执行销毁操作' }, 401);
            }
            const access = await this.verifyOrBindAccess(clientRoomAuth, encryptionKey, false);
            if (!access.ok) {
                return jsonResponse({ error: access.error }, access.status);
            }
            this.destroyRoom();
            return jsonResponse({ success: true });
        }

        return jsonResponse({ error: 'Not Found' }, 404);
    }
}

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

    async getEncryptionKeyBytes(request) {
        const internalKeyHex = request.headers.get('X-Internal-Master-Key');
        if (internalKeyHex && internalKeyHex.length === 64) {
            const parsed = hexToBytes(internalKeyHex);
            if (parsed) return parsed;
        }
        const { keyBytes } = await resolveRuntimeMasterKey(this.env);
        return keyBytes;
    }

    async fetch(request) {
        const url = new URL(request.url);
        const roomId = decodeURIComponent(request.headers.get('X-Internal-Room-Id') || url.pathname.split('/')[3] || 'default');
        const action = request.headers.get('X-Internal-Action') || url.pathname.split('/')[4] || '';
        const engine = this.ensureEngine(roomId);
        const encryptionKey = await this.getEncryptionKeyBytes(request);

        if (action === 'ws' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
            const roomAuth = url.searchParams.get('roomAuth') || '';
            const token = url.searchParams.get('token') || '';
            const username = url.searchParams.get('user') || '';

            const session = await verifySessionToken(token, roomId, username, encryptionKey);
            if (!session) {
                return new Response('Unauthorized session', { status: 401 });
            }
            const access = await engine.verifyOrBindAccess(roomAuth || null, encryptionKey, true);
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
