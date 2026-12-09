import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wranglerTomlPath = path.join(__dirname, '..', 'wrangler.toml');
const targetMode = process.argv.includes('--pages') ? 'pages' : 'worker';
const projectName = process.env.CF_PROJECT_NAME || '6eye';
const dbName = process.env.CF_D1_NAME || '6eye-accounts-db';

function runWrangler(args, capture = false) {
    if (capture) {
        return execFileSync('npx', ['wrangler', ...args], {
            cwd: path.join(__dirname, '..'),
            encoding: 'utf8',
            stdio: ['inherit', 'pipe', 'pipe']
        });
    }
    execFileSync('npx', ['wrangler', ...args], {
        cwd: path.join(__dirname, '..'),
        stdio: 'inherit'
    });
    return '';
}

function ensureD1DatabaseId() {
    const toml = fs.readFileSync(wranglerTomlPath, 'utf8');
    const activeMatch = toml.match(/^\s*database_id\s*=\s*"([0-9a-fA-F-]{36})"/m);
    if (activeMatch) {
        console.log(`[CF Auto] 已检测到 wrangler.toml 中的 D1 database_id: ${activeMatch[1]}`);
        return activeMatch[1];
    }

    console.log(`[CF Auto] 正在查询或自动创建 Cloudflare D1 数据库 (${dbName})...`);
    let dbId = null;

    // 1. 先检查账号下是否已存在同名 D1 数据库
    try {
        const listJson = runWrangler(['d1', 'list', '--json'], true);
        const list = JSON.parse(listJson);
        if (Array.isArray(list)) {
            const found = list.find(item => item && item.name === dbName);
            if (found && found.uuid) {
                dbId = found.uuid;
                console.log(`[CF Auto] 复用已存在的 D1 数据库: ${dbName} (${dbId})`);
            }
        }
    } catch (_) {}

    // 2. 不存在则自动创建
    if (!dbId) {
        const createOut = runWrangler(['d1', 'create', dbName], true);
        const idMatch = createOut.match(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/);
        if (!idMatch) {
            throw new Error(`无法从 wrangler d1 create 输出中解析 database_id:\n${createOut}`);
        }
        dbId = idMatch[0];
        console.log(`[CF Auto] 已成功自动创建 D1 数据库: ${dbName} (${dbId})`);
    }

    // 3. 自动将 [[d1_databases]] 绑定写回 wrangler.toml
    const cleaned = toml.replace(
        /#\s*\[\[d1_databases\]\][\s\S]*?#\s*database_id\s*=\s*"<YOUR_D1_DATABASE_ID>"/m,
        `[[d1_databases]]\nbinding = "DB"\ndatabase_name = "${dbName}"\ndatabase_id = "${dbId}"`
    );
    if (cleaned !== toml) {
        fs.writeFileSync(wranglerTomlPath, cleaned, 'utf8');
    } else if (!toml.includes(dbId)) {
        fs.appendFileSync(
            wranglerTomlPath,
            `\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "${dbName}"\ndatabase_id = "${dbId}"\n`,
            'utf8'
        );
    }
    console.log('[CF Auto] 已自动将 D1 数据库绑定写入 wrangler.toml！');
    return dbId;
}

async function main() {
    console.log('[CF Auto] 1/3 构建单文件 Worker 包 (dist/_worker.js)...');
    execFileSync('npm', ['run', 'build'], { cwd: path.join(__dirname, '..'), stdio: 'inherit' });

    console.log('[CF Auto] 2/3 自动检查并绑定 D1 数据库...');
    ensureD1DatabaseId();

    if (targetMode === 'pages') {
        console.log(`[CF Auto] 3/3 自动部署至 Cloudflare Pages (${projectName})...`);
        // 确保 Pages 项目存在（已存在则忽略错误）
        try {
            runWrangler(['pages', 'project', 'create', projectName, '--production-branch', 'master'], true);
        } catch (_) {}
        runWrangler(['pages', 'deploy', 'dist', '--project-name', projectName]);
    } else {
        console.log('[CF Auto] 3/3 自动部署至 Cloudflare Workers (含 Durable Objects 内存房间 + 自动绑定 D1)...');
        runWrangler(['deploy']);
    }
}

main().catch(err => {
    console.error('[CF Auto Deploy Failed]:', err.message || err);
    process.exit(1);
});
