# 6eye (MO留書) — 加密轻量留言聊天室

基于 **Cloudflare Workers + Cloudflare D1** 构建的轻量级实时留言聊天应用，支持可选的客户端端到端加密（E2EE）与服务端静态加密（AES-256-GCM + AAD），打包为单文件 `_worker.js`（内置静态图标与 Markdown 渲染资源），开箱即用。

## 特性

- **双层加密保护**：
  - **客户端端到端加密 (E2EE)**：房间可选设置密码，浏览器通过 `Web Crypto API`（PBKDF2-SHA256 域分离派生 + AES-256-GCM）在本地加解密消息，密码与加密密钥永不上传服务器。
  - **服务端存储加密**：所有落库消息统一经 `AES-256-GCM` 认证加密并绑定房间/发送者/时间戳关联数据（AAD）。
- **会话与房间访问控制**：
  - 加密房间使用独立域分离派生的访问凭证校验权限，防止未授权读取或恶意销毁。
  - 加入房间后签发 HMAC 会话令牌，防止冒充在线用户发言或未授权销毁房间。
- **自动阅后清理**：支持 30 分钟无活动倒计时提示与 Cloudflare Cron Triggers 定时清理过期消息、离线用户及闲置房间元数据。
- **安全 Markdown 消息**：支持 Markdown 语法渲染、回车快捷发送（`Enter` 发送，`Shift + Enter` 换行），内置严格 HTML 转义与链接协议白名单防护 XSS。
- **单文件零外部依赖部署**：`esbuild` 构建时自动将 FontAwesome 图标样式/字体与 Marked 脚本内联进 `dist/_worker.js`，无需额外配置静态资源桶或 CDN。

## 项目结构

```text
/
├── build.js                # esbuild 打包脚本（含静态资源内联加载器）
├── package.json            # 项目配置与构建脚本
├── wrangler.toml           # Cloudflare Workers 配置文件
└── src/
    ├── index.js            # Worker 入口（路由分发、滑动窗口限流、CSP 安全头、Cron 清理）
    ├── config.js           # 环境变量与密钥强校验初始化
    ├── constants.js        # 全局常量配置
    ├── handlers/
    │   ├── api.js          # 聊天室核心 API 与 D1 数据库交互
    │   └── assets.js       # 内联静态资源（FontAwesome / Marked）响应处理
    ├── pages/
    │   └── home.js         # 前端页面生成器（HTML / CSS / E2EE & UI 逻辑）
    ├── utils/
    │   └── helpers.js      # AES-256-GCM 加解密、HMAC 会话令牌与响应辅助函数
    └── vendor/             # 本地前端依赖资源（构建时打包进 Worker）
```

## 部署指南

### 1. 安装依赖与构建

要求 Node.js 18+ 环境：

```bash
npm install
npm run build
```

构建产物将输出至 `dist/_worker.js`。

### 2. 配置 Cloudflare D1 与密钥

1. 创建 D1 数据库：
   ```bash
   npx wrangler d1 create 6eye-db
   ```
2. 编辑 `wrangler.toml`，取消注释 `[[d1_databases]]` 并填入返回的 `database_id`：
   ```toml
   [[d1_databases]]
   binding = "DB"
   database_name = "6eye-db"
   database_id = "你的-D1-Database-ID"
   ```
3. 生成并注入 64 位十六进制（32 字节）服务端加密密钥 `CHAT_ENCRYPTION_KEY`：
   ```bash
   # 生成随机 64 位 Hex 密钥示例：node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   npx wrangler secret put CHAT_ENCRYPTION_KEY
   ```

### 3. 本地开发与发布

- **本地预览**：
  在根目录创建 `.dev.vars` 文件写入测试密钥：
  ```ini
  CHAT_ENCRYPTION_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
  ```
  运行构建与本地 Worker：
  ```bash
  npm run build
  npx wrangler dev --local
  ```
- **部署上线**：
  ```bash
  npm run deploy
  ```
