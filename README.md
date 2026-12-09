# 6eye (MO留書) — 纯内存中转 · 无人即焚实时聊天室

**6eye** 是一个注重隐私与极简体验的实时聊天应用，采用 **WebSocket 纯内存实时中转架构**：
- **聊天记录零落盘**：服务端绝不将聊天记录写入任何数据库或磁盘，仅在房间有人在线期间于内存中暂存最近上下文，**一旦房间最后一人离开，所有聊天记录瞬间自动清空**。
- **正式账号 + 临时访客双模式**：支持注册/登录专属受保护账号（全站昵称防冒用 + 认证徽章），也保留免注册输入任意临时称呼即刻进入。
- **全平台兼容**：同一套核心代码同时支持 **Cloudflare Workers (Durable Objects + D1)** 与 **普通 Node.js 服务器（VPS / Alwaysdata / Docker / 共享主机）零第三方依赖运行**。

---

## 一键安装（Linux VPS / Alwaysdata / 共享主机）

SSH 登录服务器后执行以下命令，即可自动检测/准备 Node.js 环境、拉取代码、生成安全密钥并完成部署：

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/Limkon/6eye/master/setup.sh)
```

> 支持环境变量自定义安装参数（例如设置注册邀请码、端口与安装目录）：
> ```bash
> INVITE_CODE=my-secret-invite PORT=8080 APP_DIR=$HOME/6eye bash <(curl -fsSL https://raw.githubusercontent.com/Limkon/6eye/master/setup.sh)
> ```
> - **Linux VPS (root + systemd)**：自动注册并启动 `6eye.service` 开机自启服务（`systemctl status 6eye` 查看状态）。
> - **非 root 普通环境**：自动在用户目录就绪环境并通过后台守护运行（日志位于 `~/6eye/data/6eye.log`）。
> - **Alwaysdata 空间一键部署**：SSH 执行上述一键安装命令后，进入 Alwaysdata 后台 `Web -> Sites` 设置：
>   - **Type**: 选择 `Node.js`（推荐选择 Node.js 22）
>   - **Working directory**: 填写 `/home/<你的用户名>/6eye`
>   - **Command\***: 填写 `node server.js`（或脚本提示输出的绝对路径 `.../start.sh`）

---

## 核心特性

- **纯内存中转 · 无人自动清空（方案 B）**：
  - 聊天消息通过 **WebSocket** 毫秒级实时广播，仅在房间有人在线时于内存维护最近 50 条上下文（方便中途刷新或刚进入的同伴衔接对话）。
  - 当房间内最后一个连接断开（关闭网页、点击离开或断网超时），服务端立即销毁该房间内存对象，**消息与房间密钥痕迹 100% 归零，不占用任何云端存储配额**。
- **邀请码制账号注册 + 临时访客共存**：
  - **邀请码准入注册**：通过环境变量 `INVITE_CODE` 控制注册开放（支持英文逗号分隔配置多个邀请码）；**未设置 `INVITE_CODE` 时系统自动关闭注册**，彻底杜绝恶意批量抢注占用数据库。
  - **注册账号保护**：密码经 `PBKDF2-HMAC-SHA256`（10 万次迭代 + 随机盐）哈希存储，登录后自动带 **“认证”** 专属徽章，他人无法在任何房间冒用已注册的用户名（每万名注册用户仅占约 1.2 MB 空间）。
  - **临时身份**：无需注册登录，输入未被注册的临时称呼即可一键加入聊天。
- **客户端端到端加密 (E2EE)**：
  - 房间可选设置密码，浏览器通过 `Web Crypto API`（PBKDF2 域分离派生 + `AES-256-GCM`）在本地完成加解密与房间准入鉴权，密码与明文永不经过服务器。
- **安全 Markdown 消息**：支持 Markdown 语法渲染、回车快捷发送（`Enter` 发送，`Shift + Enter` 换行），内置严格 HTML 转义、DOM 白名单与 CSP 策略彻底阻断 XSS。

## 项目结构

```text
/
├── setup.sh                # 一键安装与自动服务配置脚本（VPS / Alwaysdata 通用）
├── server.js               # 普通 Node.js 服务器入口（HTTP + 原生 RFC6455 WebSocket 服务）
├── build.js                # Cloudflare Worker 单文件打包脚本（静态资源内联）
├── package.json            # 项目配置与启动/构建脚本
├── wrangler.toml           # Cloudflare Workers (Durable Objects + D1) 配置文件
├── .env.example            # Node.js 部署环境变量示例
└── src/
    ├── index.js            # 核心路由入口与导出 ChatRoomDO
    ├── config.js           # 环境变量与密钥强校验初始化
    ├── constants.js        # 全局常量配置
    ├── room/
    │   └── memory-room.js  # 纯内存房间状态机与 Cloudflare Durable Object (无人即焚核心)
    ├── node/
    │   ├── ws-server.js    # 零依赖 Node.js 原生 RFC 6455 WebSocket 协议实现
    │   └── d1-sqlite.js    # Node.js 轻量账号数据库适配器 (node:sqlite / better-sqlite3 / JSON)
    ├── handlers/
    │   ├── api.js          # 房间路由与身份核验分发
    │   ├── auth.js         # 完整账号注册 / 登录 / 令牌校验接口
    │   ├── assets.js       # 静态资源响应器（兼容 Worker 内联与 Node 磁盘读取）
    │   └── vendor-bundle.js# 构建时内联挂载点
    ├── pages/
    │   └── home.js         # 前端页面生成器（WebSocket 实时通信、账号弹窗、E2EE）
    ├── utils/
    │   └── helpers.js      # PBKDF2 密码哈希、HMAC 令牌签发与辅助函数
    └── vendor/             # 本地前端依赖资源（FontAwesome / Marked）
```

---

## 部署方式一：普通 Node.js 服务器手动部署

无需安装任何生产第三方依赖（零 `npm install` 即可运行），克隆代码后直接用 Node.js（推荐 **Node.js 22 LTS**，最低支持 Node.js 18+）启动：

```bash
git clone https://github.com/Limkon/6eye.git
cd 6eye

# 可选：复制并编辑环境变量（不配置时首次启动会自动在 ./data/.secret.key 生成持久化密钥）
cp .env.example .env

# 启动服务（默认监听 0.0.0.0:8100）
npm start
# 或直接执行：
node server.js
```

---

## 部署方式二：Cloudflare 零配置部署（支持 Pages 拖拽上传 & Workers 全自动绑定）

代码已全面迁移至 **100% 纯 Web 标准 API**：
- **无需设置 `nodejs_compat` 兼容性标志**；
- **无需手动配置 `CHAT_ENCRYPTION_KEY` 密钥环境变量**（绑定 D1 时自动生成并全局持久化至 `_sys_config` 表；未绑 D1 时自动生成内存密钥直接运行）；
- **聊天记录 0 数据库消耗**（全程内存流转，房间无人即焚）。

### 方式 A：一行命令全自动创建/绑定 D1 并部署（最推荐）

只需执行一条命令，脚本（`scripts/cf-deploy.js`）会自动完成打包、自动检查/创建 `6eye-accounts-db` D1 数据库、自动写回 `wrangler.toml` 绑定并发布上线：

```bash
npm install

# 自动创建/绑定 D1 + Durable Objects 并部署到 Cloudflare Workers（推荐）
npm run deploy

# 或自动创建/绑定 D1 并部署到 Cloudflare Pages
npm run deploy:pages
```

> **可选**：若需开启邀请码注册，可在后台添加环境变量 `INVITE_CODE`（或执行 `npx wrangler secret put INVITE_CODE`）；不设置则默认关闭注册，直接以临时称呼聊天。

### 方式 B：手动拖拽上传到 Cloudflare Pages

1. 运行 `npm install && npm run build`（或在 GitHub Actions 运行 `Build & Auto Deploy Cloudflare` 下载 `6eye-pages-dist` 产物）。
2. 在 Cloudflare 控制台进入 **Workers & Pages -> 创建 -> Pages -> 直接上传 (Upload assets)**，直接上传 **`dist` 文件夹**即可立即访问使用（**零必填环境变量、零兼容性标志**）！
3. *(可选)* 若需开启邀请码注册并持久化保存账号：在 Pages 项目的 **设置 -> 绑定** 中绑定一个 D1 数据库（变量名填 `DB`），并在 **环境变量** 中设置 `INVITE_CODE`。
