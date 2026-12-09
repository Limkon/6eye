import { initializeContext } from './config.js';
import { handleApiRequest, ensureTables } from './handlers/api.js';
import { handleAssetRequest } from './handlers/assets.js';
import { generateChatPage } from './pages/home.js';
import { jsonResponse } from './utils/helpers.js';
import { CONSTANTS } from './constants.js';

const ipRateMap = new Map();

function checkRateLimit(clientIP, isWrite) {
    const now = Date.now();

    // 定期清理过期条目，防止持续请求造成内存增长，同时避免一刀切 clear() 清空正在生效的限流计数
    if (ipRateMap.size > CONSTANTS.RATE_LIMIT_MAX_ENTRIES) {
        for (const [key, entry] of ipRateMap.entries()) {
            if (now - entry.windowStart >= CONSTANTS.RATE_LIMIT_WINDOW_MS) {
                ipRateMap.delete(key);
            }
        }
        // 极端高并发下若仍超上限，淘汰最早插入的旧记录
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
        'local-client'
    );
}

export default {
    async fetch(request, env, ctx) {
        try {
            const url = new URL(request.url);
            const path = url.pathname;

            // 1. 静态资源优先直接响应，豁免 API 速率限制与数据库初始化开销
            if (path.startsWith('/src/vendor/')) {
                return await handleAssetRequest(path, request, env);
            }

            // 2. 首页 HTML 直接响应（不强依赖 API 限流，附带安全响应头）
            if (request.method === 'GET' && (path === '/' || path === '/index.html')) {
                return new Response(generateChatPage(), {
                    headers: {
                        'Content-Type': 'text/html; charset=utf-8',
                        'X-Content-Type-Options': 'nosniff',
                        'X-Frame-Options': 'DENY',
                        'Referrer-Policy': 'no-referrer',
                        'Content-Security-Policy':
                            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';"
                    }
                });
            }

            // 3. API 路由：执行滑动窗口速率限制与上下文初始化
            if (path.startsWith('/api/')) {
                const clientIP = getClientIp(request);
                const isWrite = request.method !== 'GET' && request.method !== 'HEAD';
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
        if (!env || !env.DB) return;

        try {
            await ensureTables(env.DB);
            const cutoff = Date.now() - CONSTANTS.CLEANUP_TIMEOUT_MS;
            await env.DB.batch([
                env.DB.prepare('DELETE FROM messages WHERE timestamp < ?').bind(cutoff),
                env.DB.prepare('DELETE FROM users WHERE last_seen < ?').bind(cutoff),
                env.DB.prepare('DELETE FROM rooms WHERE last_active < ?').bind(cutoff)
            ]);
        } catch (e) {
            console.error('Scheduled cleanup error:', e);
        }
    }
};
