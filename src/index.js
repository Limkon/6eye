import { initializeContext } from './config.js';
import { handleApiRequest } from './handlers/api.js';
import { handleAssetRequest } from './handlers/assets.js';
import { generateChatPage } from './pages/home.js';
import { jsonResponse } from './utils/helpers.js';
import { CONSTANTS } from './constants.js';
import { ChatRoomDO } from './room/memory-room.js';

export { ChatRoomDO };

const ipRateMap = new Map();

function checkRateLimit(clientIP, isWrite) {
    const now = Date.now();

    if (ipRateMap.size > CONSTANTS.RATE_LIMIT_MAX_ENTRIES) {
        for (const [key, entry] of ipRateMap.entries()) {
            if (now - entry.windowStart >= CONSTANTS.RATE_LIMIT_WINDOW_MS) {
                ipRateMap.delete(key);
            }
        }
        while (ipRateMap.size > CONSTANTS.RATE_LIMIT_MAX_ENTRIES) {
            const oldestKey = ipRateMap.keys().next().value;
            ipRateMap.delete(oldestKey);
        }
    }

    let bucket = ipRateMap.get(clientIP);
    if (!bucket || now - bucket.windowStart >= CONSTANTS.RATE_LIMIT_WINDOW_MS) {
        bucket = { windowStart: now, readCount: 0, writeCount: 0 };
        ipRateMap.set(clientIP, bucket);
    }

    if (isWrite) {
        if (bucket.writeCount >= CONSTANTS.RATE_LIMIT_MAX_WRITE) {
            return false;
        }
        bucket.writeCount += 1;
    } else {
        if (bucket.readCount >= CONSTANTS.RATE_LIMIT_MAX_READ) {
            return false;
        }
        bucket.readCount += 1;
    }

    return true;
}

function getClientIp(request) {
    return (
        request.headers.get('CF-Connecting-IP') ||
        (request.headers.get('X-Forwarded-For') || '').split(',')[0].trim() ||
        request.headers.get('X-Real-IP') ||
        'local-client'
    );
}

export default {
    async fetch(request, env, ctx) {
        try {
            const url = new URL(request.url);
            const path = url.pathname;

            // 1. 静态资源优先直接响应，豁免 API 速率限制
            if (path.startsWith('/src/vendor/')) {
                return await handleAssetRequest(path, request, env);
            }

            // 2. 首页 HTML 直接响应（附带严格 CSP 安全响应头，允许同源 ws:/wss: 连接）
            if (request.method === 'GET' && (path === '/' || path === '/index.html')) {
                return new Response(generateChatPage(), {
                    headers: {
                        'Content-Type': 'text/html; charset=utf-8',
                        'X-Content-Type-Options': 'nosniff',
                        'X-Frame-Options': 'DENY',
                        'Referrer-Policy': 'no-referrer',
                        'Content-Security-Policy':
                            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; font-src 'self'; connect-src 'self' ws: wss:; object-src 'none'; base-uri 'self'; form-action 'self';"
                    }
                });
            }

            // 3. API 与 WebSocket 路由
            if (path.startsWith('/api/')) {
                const isWsUpgrade = request.headers.get('Upgrade')?.toLowerCase() === 'websocket';
                const clientIP = getClientIp(request);
                const isWrite = !isWsUpgrade && request.method !== 'GET' && request.method !== 'HEAD';
                if (!checkRateLimit(clientIP, isWrite)) {
                    return jsonResponse({ error: '请求过于频繁，请稍后再试' }, 429);
                }

                const context = await initializeContext(request, env);
                return await handleApiRequest(request, context, url, ctx);
            }

            return new Response('Not Found', { status: 404 });
        } catch (e) {
            console.error('Unhandled worker error:', e);
            return jsonResponse({ error: 'Internal Server Error' }, 500);
        }
    },

    async scheduled(event, env, ctx) {
        // 聊天记录已采用 100% 纯内存中转且在房间无人时即时销毁清空，无需再定时扫描清理数据库！
    }
};
