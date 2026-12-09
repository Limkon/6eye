import { hexToBytes, randomHex } from './utils/helpers.js';

const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/;

// 进程内缓存：避免每次请求重复查询 D1 的 _sys_config 表，也为无 D1 裸跑模式提供实例级固定密钥
const dbKeyCache = new WeakMap();
let ephemeralProcessKeyHex = null;

function parseInviteCodes(raw) {
    if (typeof raw !== 'string') return [];
    return raw
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
}

/**
 * 获取或自动生成 256-bit 服务端签名主密钥：
 * 1. 若配置了环境变量 `CHAT_ENCRYPTION_KEY`，优先校验并使用；
 * 2. 若未配置环境变量但绑定了 D1 数据库 (`DB`)，自动在 `_sys_config` 表初始化并读取全局共享主密钥；
 * 3. 若既未设环境变量也未绑 D1（纯零配置拖拽上传 Pages），自动在当前实例内存生成随机密钥运行。
 */
export async function resolveRuntimeMasterKey(env) {
    const envKey = env && typeof env.CHAT_ENCRYPTION_KEY === 'string' ? env.CHAT_ENCRYPTION_KEY.trim() : '';
    if (envKey) {
        if (!HEX_64_REGEX.test(envKey)) {
            console.error('[FATAL ERROR] 环境变量 CHAT_ENCRYPTION_KEY 格式错误（若手动配置，必须为 64 位十六进制字符串）。');
            throw new Error('Server Configuration Error: Invalid Encryption Key');
        }
        return {
            keyHex: envKey,
            keyBytes: hexToBytes(envKey)
        };
    }

    const db = env && env.DB ? env.DB : null;
    if (db && typeof db === 'object') {
        if (dbKeyCache.has(db)) {
            const cachedHex = dbKeyCache.get(db);
            return { keyHex: cachedHex, keyBytes: hexToBytes(cachedHex) };
        }

        try {
            await db
                .prepare(`CREATE TABLE IF NOT EXISTS _sys_config (k TEXT PRIMARY KEY, v TEXT NOT NULL, created_at INTEGER NOT NULL);`)
                .run();

            const candidateHex = randomHex(32);
            await db
                .prepare(`INSERT INTO _sys_config (k, v, created_at) VALUES (?, ?, ?) ON CONFLICT(k) DO NOTHING`)
                .bind('master_key', candidateHex, Date.now())
                .run();

            const row = await db.prepare(`SELECT v FROM _sys_config WHERE k = ?`).bind('master_key').first();
            if (row && typeof row.v === 'string' && HEX_64_REGEX.test(row.v)) {
                dbKeyCache.set(db, row.v);
                return { keyHex: row.v, keyBytes: hexToBytes(row.v) };
            }
        } catch (e) {
            console.warn('[Config Warning] 无法从 D1 自动初始化主密钥，将回退至实例内存随机密钥:', e.message);
        }
    }

    if (!ephemeralProcessKeyHex) {
        ephemeralProcessKeyHex = randomHex(32);
        console.log('[Init] 未配置 CHAT_ENCRYPTION_KEY 且未绑定 D1，已自动生成实例级内存随机主密钥。');
    }

    return {
        keyHex: ephemeralProcessKeyHex,
        keyBytes: hexToBytes(ephemeralProcessKeyHex)
    };
}

export async function initializeContext(request, env) {
    const rawInvite = env ? (env.INVITE_CODE ?? '') : '';
    const inviteCodes = parseInviteCodes(rawInvite);
    const { keyHex, keyBytes } = await resolveRuntimeMasterKey(env);

    return {
        db: (env && env.DB) ? env.DB : null,
        roomHub: (env && env.ROOM_HUB) ? env.ROOM_HUB : null,
        encryptionKey: keyBytes,
        encryptionKeyHex: keyHex,
        inviteCodes,
        registrationEnabled: inviteCodes.length > 0,
        startTime: Date.now()
    };
}
