import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import worker from './src/index.js';
import { createNodeD1Database } from './src/node/d1-sqlite.js';
import { upgradeNodeWebSocket } from './src/node/ws-server.js';
import { getOrCreateLocalRoom } from './src/room/memory-room.js';
import { verifySessionToken, hexToBytes } from './src/utils/helpers.js';
import { CONSTANTS } from './src/constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 加载项目根目录下的 .env 或 .dev.vars 配置文件（不覆盖已有系统环境变量）
 */
function loadDotEnvFiles() {
    for (const filename of ['.env', '.dev.vars']) {
        const filePath = path.join(__dirname, filename);
        if (!fs.existsSync(filePath)) continue;
        try {
            const content = fs.readFileSync(filePath, 'utf8');
            for (const rawLine of content.split(/\r?\n/)) {
                const line = rawLine.trim();
                if (!line || line.startsWith('#')) continue;
                const eqIdx = line.indexOf('=');
                if (eqIdx <= 0) continue;
                const key = line.slice(0, eqIdx).trim();
                let val = line.slice(eqIdx + 1).trim();
                if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                    val = val.slice(1, -1);
                }
                if (process.env[key] === undefined) {
                    process.env[key] = val;
                }
            }
        } catch (e) {
            console.warn(`[Config] 读取 ${filename} 失败:`, e.message);
        }
    }
}

/**
 * 获取或自动初始化持久化服务端密钥（64位 Hex，用于签名账号令牌与房间会话）
 */
function resolveEncryptionKey(dataDir) {
    const hexRegex = /^[0-9a-fA-F]{64}$/;
    const envKey = process.env.CHAT_ENCRYPTION_KEY;
    if (envKey) {
        if (!hexRegex.test(envKey)) {
            console.error('[FATAL] 环境变量 CHAT_ENCRYPTION_KEY 格式无效，必须为 64 位十六进制字符串（32 字节）。');
            process.exit(1);
        }
        return envKey;
    }

    fs.mkdirSync(dataDir, { recursive: true });
    const keyFile = path.join(dataDir, '.secret.key');
    if (fs.existsSync(keyFile)) {
        const savedKey = fs.readFileSync(keyFile, 'utf8').trim();
        if (hexRegex.test(savedKey)) {
            return savedKey;
        }
    }

    const generatedKey = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(keyFile, `${generatedKey}\n`, { encoding: 'utf8', mode: 0o600 });
    console.log(`[Init] 未检测到 CHAT_ENCRYPTION_KEY，已自动生成并持久化密钥至 ${keyFile}`);
    return generatedKey;
}

/**
 * 构建安全本地静态资源读取器（仅允许读取 src/vendor 目录）
 */
function createLocalAssetsFetcher() {
    const vendorRoot = path.resolve(__dirname, 'src/vendor');
    const mimeTypes = {
        '.css': 'text/css; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.woff2': 'font/woff2',
        '.woff': 'font/woff',
        '.ttf': 'font/ttf',
        '.svg': 'image/svg+xml'
    };

    const memoryCache = new Map();

    return {
        async fetch(request) {
            const url = new URL(request.url);
            let pathname = '';
            try {
                pathname = decodeURIComponent(url.pathname);
            } catch (_) {
                return new Response('Bad Request', { status: 400 });
            }

            if (!pathname.startsWith('/src/vendor/')) {
                return new Response('Not Found', { status: 404 });
            }

            const relPath = pathname.slice('/src/vendor/'.length);
            const fullPath = path.resolve(vendorRoot, relPath);

            if (fullPath !== vendorRoot && !fullPath.startsWith(vendorRoot + path.sep)) {
                return new Response('Forbidden', { status: 403 });
            }

            let entry = memoryCache.get(fullPath);
            if (!entry) {
                try {
                    const stat = await fs.promises.stat(fullPath);
                    if (!stat.isFile()) {
                        return new Response('Not Found', { status: 404 });
                    }
                    const buf = await fs.promises.readFile(fullPath);
                    const ext = path.extname(fullPath).toLowerCase();
                    entry = {
                        body: buf,
                        contentType: mimeTypes[ext] || 'application/octet-stream'
                    };
                    memoryCache.set(fullPath, entry);
                } catch (_) {
                    return new Response('Not Found', { status: 404 });
                }
            }

            return new Response(entry.body, {
                status: 200,
                headers: {
                    'Content-Type': entry.contentType,
                    'Cache-Control': 'public, max-age=86400, immutable',
                    'X-Content-Type-Options': 'nosniff'
                }
            });
        }
    };
}

function readRequestBody(req, maxBytes = 256 * 1024) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let total = 0;
        let aborted = false;

        req.on('data', chunk => {
            if (aborted) return;
            total += chunk.length;
            if (total > maxBytes) {
                aborted = true;
                const err = new Error('Payload Too Large');
                err.statusCode = 413;
                reject(err);
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            if (!aborted) resolve(Buffer.concat(chunks));
        });
        req.on('error', err => {
            if (!aborted) reject(err);
        });
    });
}

export async function startNodeServer(options = {}) {
    loadDotEnvFiles();

    const port = Number(options.port ?? process.env.PORT ?? 8100);
    const host = options.host ?? process.env.HOST ?? process.env.IP ?? '0.0.0.0';
    const dataDir = path.resolve(__dirname, options.dataDir ?? process.env.DATA_DIR ?? './data');
    const dbPath = options.dbPath ?? process.env.DB_PATH ?? path.join(dataDir, '6eye-accounts.sqlite');
    const trustProxy = (options.trustProxy ?? process.env.TRUST_PROXY) === 'true' || options.trustProxy === true;

    const encryptionKeyHex = options.encryptionKey ?? resolveEncryptionKey(dataDir);
    const encryptionKeyBytes = hexToBytes(encryptionKeyHex);
    const inviteCode = options.inviteCode ?? process.env.INVITE_CODE ?? '';

    // 数据库仅存储极轻量的注册账号表 (accounts)，聊天消息 100% 在内存中实时中转且无人即焚
    const db = await createNodeD1Database(dbPath);
    const assets = createLocalAssetsFetcher();

    const env = {
        DB: db,
        CHAT_ENCRYPTION_KEY: encryptionKeyHex,
        INVITE_CODE: inviteCode,
        ASSETS: assets
    };

    const ctx = {
        waitUntil(promise) {
            Promise.resolve(promise).catch(err => {
                console.error('[waitUntil error]:', err);
            });
        }
    };

    const server = http.createServer(async (req, res) => {
        try {
            const proto =
                trustProxy && req.headers['x-forwarded-proto']
                    ? String(req.headers['x-forwarded-proto']).split(',')[0].trim()
                    : 'http';
            const hostHeader = req.headers.host || `${host}:${port}`;
            const fullUrl = `${proto}://${hostHeader}${req.url || '/'}`;

            const headers = new Headers();
            for (const [key, value] of Object.entries(req.headers)) {
                if (value === undefined) continue;
                if (Array.isArray(value)) {
                    for (const v of value) headers.append(key, v);
                } else {
                    headers.set(key, value);
                }
            }

            const socketIp = req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : '127.0.0.1';
            if (!trustProxy) {
                headers.delete('cf-connecting-ip');
                headers.delete('x-forwarded-for');
                headers.set('x-real-ip', socketIp);
            } else if (!headers.has('cf-connecting-ip') && !headers.has('x-forwarded-for') && !headers.has('x-real-ip')) {
                headers.set('x-real-ip', socketIp);
            }

            const method = (req.method || 'GET').toUpperCase();
            let bodyBuffer;
            if (method !== 'GET' && method !== 'HEAD') {
                bodyBuffer = await readRequestBody(req);
            }

            const webRequest = new Request(fullUrl, {
                method,
                headers,
                body: bodyBuffer && bodyBuffer.length > 0 ? bodyBuffer : undefined
            });

            const webResponse = await worker.fetch(webRequest, env, ctx);

            const responseHeaders = {};
            webResponse.headers.forEach((val, key) => {
                responseHeaders[key] = val;
            });

            res.writeHead(webResponse.status, responseHeaders);
            const arrayBuf = await webResponse.arrayBuffer();
            res.end(Buffer.from(arrayBuf));
        } catch (err) {
            if (err && err.statusCode === 413) {
                res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ error: 'Payload Too Large' }));
                return;
            }
            console.error('[Server Error]:', err);
            if (!res.headersSent) {
                res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
            }
            res.end(JSON.stringify({ error: 'Internal Server Error' }));
        }
    });

    // 原生处理 WebSocket 实时房间中转（路径：/api/room/:roomId/ws）
    server.on('upgrade', async (req, socket, head) => {
        try {
            const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
            const parts = url.pathname.split('/');
            // ['', 'api', 'room', ':roomId', 'ws']
            if (parts[1] !== 'api' || parts[2] !== 'room' || parts[4] !== 'ws') {
                socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
                socket.destroy();
                return;
            }

            let roomId = '';
            try {
                roomId = decodeURIComponent(parts[3] || '').trim();
            } catch (_) {
                socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
                socket.destroy();
                return;
            }

            if (!roomId || roomId.length > CONSTANTS.MAX_ROOM_ID_LENGTH) {
                socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
                socket.destroy();
                return;
            }

            const token = url.searchParams.get('token') || '';
            const username = url.searchParams.get('user') || '';
            const roomAuth = url.searchParams.get('roomAuth') || '';

            const session = await verifySessionToken(token, roomId, username, encryptionKeyBytes);
            if (!session) {
                socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
                socket.destroy();
                return;
            }

            const engine = getOrCreateLocalRoom(roomId);
            const access = await engine.verifyOrBindAccess(roomAuth || null, encryptionKeyBytes, true);
            if (!access.ok) {
                socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
                socket.destroy();
                return;
            }

            const ws = upgradeNodeWebSocket(req, socket, head);
            if (!ws) return;

            const adapter = {
                username: session.username,
                verified: session.verified,
                send: data => ws.send(data),
                close: (code, reason) => ws.close(code, reason)
            };

            engine.attachClient(adapter);
            ws.on('message', text => engine.handleClientFrame(adapter, text));
            ws.on('close', () => engine.detachClient(adapter));
            ws.on('error', () => engine.detachClient(adapter));
        } catch (err) {
            console.error('[WS Upgrade Error]:', err);
            try {
                socket.destroy();
            } catch (_) {}
        }
    });

    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, resolve);
    });

    const addressInfo = server.address();
    const actualPort = typeof addressInfo === 'object' && addressInfo ? addressInfo.port : port;
    console.log(
        `[6eye] Node.js 实时中转服务器已启动: http://${host}:${actualPort} (消息零落盘 | 账号驱动: ${db.driver})`
    );

    const shutdown = () => {
        server.close(() => {
            db.close();
            process.exit(0);
        });
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);

    return { server, db, port: actualPort };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    startNodeServer().catch(err => {
        console.error('[Fatal Startup Error]:', err);
        process.exit(1);
    });
}
