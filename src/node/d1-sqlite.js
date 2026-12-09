import fs from 'node:fs';
import path from 'node:path';

/**
 * 在普通 Node.js 环境下提供与 Cloudflare D1 (prepare / bind / run / first / all / batch)
 * 完全一致的数据库适配器（仅用于轻量级账号表 accounts，聊天消息全程内存流转零落盘）。
 *
 * 驱动优先级：
 * 1. Node.js 22.5+ 内置 `node:sqlite` (DatabaseSync) —— 零第三方依赖，持久化 SQLite 文件
 * 2. 可选已安装的 `better-sqlite3` —— 兼容 Node.js 18 / 20 的高性能原生 SQLite
 * 3. 纯 JS 持久化 JSON 存储引擎 —— 零编译、零外部依赖兜底，兼容任意 Node.js 18+ 环境
 */
export async function createNodeD1Database(dbPath) {
    const resolvedPath = dbPath === ':memory:' ? ':memory:' : path.resolve(process.cwd(), dbPath);
    if (resolvedPath !== ':memory:') {
        fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }

    // 1. 优先尝试 Node.js 原生内置 node:sqlite
    try {
        const sqliteMod = await import('node:sqlite');
        if (sqliteMod && sqliteMod.DatabaseSync) {
            const sqlite = new sqliteMod.DatabaseSync(resolvedPath);
            sqlite.exec('PRAGMA journal_mode = WAL;');
            sqlite.exec('PRAGMA busy_timeout = 5000;');
            return createSqliteD1Wrapper(sqlite, 'node:sqlite');
        }
    } catch (_) {}

    // 2. 尝试可选依赖 better-sqlite3
    try {
        const betterMod = await import('better-sqlite3');
        const Database = betterMod.default || betterMod;
        const sqlite = new Database(resolvedPath);
        sqlite.pragma('journal_mode = WAL');
        sqlite.pragma('busy_timeout = 5000');
        return createSqliteD1Wrapper(sqlite, 'better-sqlite3');
    } catch (_) {}

    // 3. 纯 JS 持久化引擎兜底
    const jsonFilePath = resolvedPath === ':memory:' ? null : `${resolvedPath}.json`;
    return createJsonFileD1Wrapper(jsonFilePath);
}

function createSqliteD1Wrapper(sqlite, driverName) {
    class SqlitePreparedStatement {
        constructor(sql, params = []) {
            this.sql = sql;
            this.params = params;
        }

        bind(...params) {
            return new SqlitePreparedStatement(this.sql, params);
        }

        async run() {
            const stmt = sqlite.prepare(this.sql);
            const info = stmt.run(...this.params);
            return {
                success: true,
                meta: {
                    changes: info?.changes ?? 0,
                    last_row_id: Number(info?.lastInsertRowid ?? 0)
                }
            };
        }

        async first(colName) {
            const stmt = sqlite.prepare(this.sql);
            const row = stmt.get(...this.params) ?? null;
            if (!row) return null;
            return colName ? (row[colName] ?? null) : row;
        }

        async all() {
            const stmt = sqlite.prepare(this.sql);
            const rows = stmt.all(...this.params);
            return { success: true, results: rows || [] };
        }
    }

    return {
        driver: driverName,
        prepare(sql) {
            return new SqlitePreparedStatement(sql);
        },
        async batch(statements) {
            const results = [];
            sqlite.exec('BEGIN IMMEDIATE');
            try {
                for (const stmt of statements) {
                    results.push(await stmt.run());
                }
                sqlite.exec('COMMIT');
                return results;
            } catch (err) {
                try {
                    sqlite.exec('ROLLBACK');
                } catch (_) {}
                throw err;
            }
        },
        close() {
            if (typeof sqlite.close === 'function') {
                sqlite.close();
            }
        }
    };
}

function createJsonFileD1Wrapper(filePath) {
    let state = {
        sysConfig: {},
        accounts: {} // key: username_lower -> { username_lower, username, password_hash, salt, created_at, last_login }
    };

    if (filePath && fs.existsSync(filePath)) {
        try {
            const raw = fs.readFileSync(filePath, 'utf8');
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
                if (parsed.sysConfig && typeof parsed.sysConfig === 'object') {
                    state.sysConfig = parsed.sysConfig;
                }
                if (parsed.accounts && typeof parsed.accounts === 'object') {
                    state.accounts = parsed.accounts;
                }
            }
        } catch (e) {
            console.warn('[DB Warning] 读取持久化 JSON 账号文件失败，将使用空状态启动:', e.message);
        }
    }

    let saveTimer = null;
    function flushSync() {
        if (!filePath) return;
        const tmpPath = `${filePath}.tmp`;
        fs.writeFileSync(tmpPath, JSON.stringify(state), 'utf8');
        fs.renameSync(tmpPath, filePath);
    }

    function scheduleSave() {
        if (!filePath) return;
        if (saveTimer) return;
        saveTimer = setTimeout(() => {
            saveTimer = null;
            try {
                flushSync();
            } catch (e) {
                console.error('[DB Error] 写入 JSON 账号文件失败:', e.message);
            }
        }, 50);
        if (typeof saveTimer.unref === 'function') {
            saveTimer.unref();
        }
    }

    function normalizeSql(sql) {
        return sql.replace(/\s+/g, ' ').trim();
    }

    function executeStatement(rawSql, params) {
        const sql = normalizeSql(rawSql);
        const upper = sql.toUpperCase();

        if (upper.startsWith('CREATE TABLE') || upper.startsWith('CREATE INDEX')) {
            return { rows: [], changes: 0 };
        }

        if (upper.startsWith('INSERT INTO _SYS_CONFIG')) {
            const [k, v, createdAt] = params;
            if (!state.sysConfig[k]) {
                state.sysConfig[k] = { k, v, created_at: createdAt };
                scheduleSave();
                return { rows: [], changes: 1 };
            }
            return { rows: [], changes: 0 };
        }

        if (upper.startsWith('SELECT V FROM _SYS_CONFIG WHERE K = ?')) {
            const rec = state.sysConfig[params[0]];
            return { rows: rec ? [{ v: rec.v }] : [], changes: 0 };
        }

        if (upper.includes('FROM ACCOUNTS WHERE USERNAME_LOWER = ?')) {
            const rec = state.accounts[params[0]];
            return { rows: rec ? [{ ...rec }] : [], changes: 0 };
        }

        if (upper.startsWith('INSERT INTO ACCOUNTS')) {
            const [usernameLower, username, passwordHash, salt, createdAt, lastLogin] = params;
            if (state.accounts[usernameLower]) {
                throw new Error('UNIQUE constraint failed: accounts.username_lower');
            }
            state.accounts[usernameLower] = {
                username_lower: usernameLower,
                username,
                password_hash: passwordHash,
                salt,
                created_at: createdAt,
                last_login: lastLogin
            };
            scheduleSave();
            return { rows: [], changes: 1 };
        }

        if (upper.startsWith('UPDATE ACCOUNTS SET LAST_LOGIN = ? WHERE USERNAME_LOWER = ?')) {
            const [lastLogin, usernameLower] = params;
            if (state.accounts[usernameLower]) {
                state.accounts[usernameLower].last_login = lastLogin;
                scheduleSave();
                return { rows: [], changes: 1 };
            }
            return { rows: [], changes: 0 };
        }

        throw new Error(`Unsupported SQL in JSON fallback driver: ${sql}`);
    }

    class JsonPreparedStatement {
        constructor(sql, params = []) {
            this.sql = sql;
            this.params = params;
        }
        bind(...params) {
            return new JsonPreparedStatement(this.sql, params);
        }
        async run() {
            const res = executeStatement(this.sql, this.params);
            return { success: true, meta: { changes: res.changes, last_row_id: 0 } };
        }
        async first(colName) {
            const res = executeStatement(this.sql, this.params);
            const row = res.rows[0] ?? null;
            if (!row) return null;
            return colName ? (row[colName] ?? null) : row;
        }
        async all() {
            const res = executeStatement(this.sql, this.params);
            return { success: true, results: res.rows };
        }
    }

    return {
        driver: 'json-file',
        prepare(sql) {
            return new JsonPreparedStatement(sql);
        },
        async batch(statements) {
            const out = [];
            for (const s of statements) {
                out.push(await s.run());
            }
            return out;
        },
        close() {
            if (saveTimer) {
                clearTimeout(saveTimer);
                saveTimer = null;
            }
            try {
                flushSync();
            } catch (_) {}
        }
    };
}
