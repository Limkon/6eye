import { verifyAccountToken, verifySessionToken, jsonResponse } from '../utils/helpers.js';
import { handleAuthRequest, ensureAuthTables, getRegisteredAccount } from './auth.js';
import { getOrCreateLocalRoom } from '../room/memory-room.js';
import { CONSTANTS } from '../constants.js';

async function parseJsonBody(request) {
    try {
        const body = await request.json();
        return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
    } catch (_) {
        return null;
    }
}

export async function handleApiRequest(request, context, url, ctx) {
    const pathParts = url.pathname.split('/');
    const { db, roomHub, encryptionKey } = context;

    // 1. 账号注册与登录路由：/api/auth/*
    if (pathParts[2] === 'auth') {
        return await handleAuthRequest(request, context, url);
    }

    // 2. 手动初始化账号表接口：POST /api/init
    if (pathParts[2] === 'init' && !pathParts[3]) {
        if (request.method !== 'POST') {
            return jsonResponse({ error: 'Method Not Allowed' }, 405);
        }
        try {
            if (db) await ensureAuthTables(db);
            return jsonResponse({ success: true, message: '账号存储初始化成功（聊天消息采用纯内存中转，零落盘）' });
        } catch (e) {
            console.error('Manual init error:', e);
            return jsonResponse({ error: 'Database initialization failed' }, 500);
        }
    }

    // 3. 聊天房间路由：/api/room/:roomId/:action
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

    // 在进入房间（join）前，先在 API 层校验：
    // - 如果该昵称已被正式注册，必须提供匹配的已登录账号令牌 X-Account-Token，防止游客冒用注册账号昵称；
    // - 如果未登录或昵称未注册，则允许作为“临时账号（游客）”直接进入！
    let preVerifiedJoinInfo = null;
    if (request.method === 'POST' && action === 'join') {
        const body = await parseJsonBody(request);
        if (!body || typeof body.username !== 'string') {
            return jsonResponse({ error: 'Invalid request body' }, 400);
        }

        const rawUsername = body.username.trim();
        if (
            rawUsername.length < 1 ||
            rawUsername.length > CONSTANTS.MAX_USERNAME_LENGTH ||
            /[\u0000-\u001F\u007F]/.test(rawUsername)
        ) {
            return jsonResponse({ error: '称呼长度不合法或包含非法字符' }, 400);
        }

        const accountToken = (request.headers.get('X-Account-Token') || '').trim();
        const verifiedAccount = accountToken ? verifyAccountToken(accountToken, encryptionKey) : null;

        // 检查目标昵称是否为已注册专属账号
        const registeredRecord = await getRegisteredAccount(db, rawUsername);

        let finalUsername = rawUsername;
        let isVerifiedUser = false;

        if (registeredRecord) {
            if (!verifiedAccount || verifiedAccount.username.toLowerCase() !== registeredRecord.username_lower) {
                return jsonResponse(
                    { error: `“${registeredRecord.username}” 是已注册专属账号，请先登录该账号或更换其他临时称呼` },
                    403
                );
            }
            finalUsername = registeredRecord.username; // 使用注册时的标准大小写展示
            isVerifiedUser = true;
        } else if (verifiedAccount && verifiedAccount.username.toLowerCase() === rawUsername.toLowerCase()) {
            finalUsername = verifiedAccount.username;
            isVerifiedUser = true;
        }

        const roomAuth =
            (typeof body.authToken === 'string' && body.authToken.trim()) ||
            (request.headers.get('X-Room-Auth') || '').trim() ||
            null;

        preVerifiedJoinInfo = {
            username: finalUsername,
            verified: isVerifiedUser,
            roomAuth
        };
    }

    // 若运行在绑定了 Durable Object (ROOM_HUB) 的 Cloudflare Workers 上，转发给对应房间的唯一内存 DO 实例
    if (roomHub && typeof roomHub.idFromName === 'function') {
        const doId = roomHub.idFromName(roomId);
        const stub = roomHub.get(doId);

        const headers = new Headers(request.headers);
        headers.set('X-Internal-Room-Id', encodeURIComponent(roomId));
        headers.set('X-Internal-Action', action || '');

        if (action === 'ws') {
            return await stub.fetch(new Request(request.url, { method: request.method, headers }));
        }

        if (action === 'join' && request.method === 'POST') {
            headers.set('Content-Type', 'application/json');
            return await stub.fetch(
                new Request(request.url, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify(preVerifiedJoinInfo)
                })
            );
        }

        return await stub.fetch(new Request(request, { headers }));
    }

    // 单实例 / Node.js 模式：直接操作进程内纯内存房间引擎
    const engine = getOrCreateLocalRoom(roomId);

    // Cloudflare 单实例（无 DO 时）若收到 WebSocket 升级且环境存在 WebSocketPair，也可直接升级
    if (
        action === 'ws' &&
        request.headers.get('Upgrade')?.toLowerCase() === 'websocket' &&
        typeof globalThis.WebSocketPair === 'function'
    ) {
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

        const pair = new globalThis.WebSocketPair();
        const [clientWs, serverWs] = Object.values(pair);
        serverWs.accept();

        const adapter = {
            username: session.username,
            verified: session.verified,
            send: data => serverWs.send(data),
            close: (code, reason) => serverWs.close(code, reason)
        };
        engine.attachClient(adapter);
        serverWs.addEventListener('message', evt => engine.handleClientFrame(adapter, evt.data));
        serverWs.addEventListener('close', () => engine.detachClient(adapter));
        serverWs.addEventListener('error', () => engine.detachClient(adapter));

        return new Response(null, { status: 101, webSocket: clientWs });
    }

    return await engine.handleHttpAction(action, request.method, request, url, encryptionKey, preVerifiedJoinInfo);
}
