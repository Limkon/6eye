export function generateChatPage() {
    const css = `
    /* 全局重置 */
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Microsoft YaHei", sans-serif; height: 100vh; overflow: hidden; background-color: #f0f2f5; }
    #app { display: flex; flex-direction: column; height: 100%; }

    /* 顶部导航栏 */
    header { 
        background: #4CAF50; padding: 0 15px; height: 56px;
        display: flex; justify-content: space-between; align-items: center; 
        box-shadow: 0 2px 4px rgba(0,0,0,0.15); z-index: 100; flex-shrink: 0;
        gap: 10px;
    }
    
    header h1 { 
        margin: 0; font-size: 1.1rem; color: #fff; font-weight: 600; 
        display: flex; align-items: center; gap: 8px; white-space: nowrap; 
    }

    .controls { display: flex; align-items: center; gap: 8px; height: 100%; }
    #join-ui, #room-ui, #auth-bar { display: flex; align-items: center; gap: 8px; }
    #room-ui { display: none; }

    /* 无痕状态指示器 */
    .ephemeral-pill {
        display: inline-flex; align-items: center; gap: 5px;
        background: rgba(0,0,0,0.2); color: #e8f5e9;
        padding: 3px 10px; border-radius: 14px; font-size: 0.78rem;
        border: 1px solid rgba(255,255,255,0.3); white-space: nowrap;
    }
    .status-dot { width: 8px; height: 8px; border-radius: 50%; background: #ffeb3b; display: inline-block; }
    .status-dot.live { background: #69f0ae; box-shadow: 0 0 6px #69f0ae; }

    /* 输入框 */
    input { 
        padding: 6px 10px; border: 1px solid #ccc; border-radius: 4px; 
        font-size: 0.9rem; outline: none; background: #fff; color: #333;
    }
    input:disabled { background: #f5f5f5; color: #666; }

    /* 按钮通用 */
    button {
        padding: 0 12px; height: 34px;
        border-radius: 4px; border: 1px solid #ccc;
        font-size: 0.88rem !important;
        cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center; gap: 5px;
        white-space: nowrap;
        background-color: #fff;
        color: #333 !important;
        font-weight: 500;
    }
    button:hover { background-color: #f5f5f5; }
    button:disabled { opacity: 0.6; cursor: not-allowed; }

    /* 按钮颜色覆盖 */
    header button { opacity: 0.95; border: none; height: 32px; }
    button#destroy-room { background-color: #ffebee; color: #c62828 !important; }
    button#leave-room { background-color: #e3f2fd; color: #1565c0 !important; }
    button#join-room { background-color: #fff; color: #2e7d32 !important; }
    button#open-auth-modal { background-color: rgba(255,255,255,0.2); color: #fff !important; border: 1px solid rgba(255,255,255,0.45); }
    button#open-auth-modal:hover { background-color: rgba(255,255,255,0.3); }
    button#logout-btn { background-color: rgba(0,0,0,0.18); color: #fff !important; height: 28px; padding: 0 8px; font-size: 0.78rem !important; }

    .account-chip {
        display: none; align-items: center; gap: 6px;
        background: rgba(255,255,255,0.2); color: #fff;
        padding: 3px 8px 3px 10px; border-radius: 16px; font-size: 0.82rem;
        border: 1px solid rgba(255,255,255,0.4);
    }

    /* 状态徽章 */
    .e2ee-badge { 
        background: rgba(255,255,255,0.25); color: #fff; 
        font-size: 0.75rem; padding: 2px 6px; border-radius: 4px; 
        border: 1px solid rgba(255,255,255,0.5);
    }
    .verified-badge {
        display: inline-flex; align-items: center; gap: 2px;
        color: #1976d2; background: #e3f2fd; border: 1px solid #bbdefb;
        font-size: 0.68rem; padding: 0 5px; border-radius: 10px; font-weight: 600;
        vertical-align: middle; margin-left: 3px;
    }
    .guest-tag {
        color: #888; font-size: 0.68rem; margin-left: 3px;
    }

    /* 主体布局 */
    main { flex: 1; display: flex; overflow: hidden; position: relative; width: 100%; }
    #chat { 
        flex: 1; padding: 15px; overflow-y: auto; 
        display: flex; flex-direction: column; gap: 10px; 
        background: #f0f2f5;
        scroll-behavior: smooth;
    }
    #userlist { 
        width: 210px; background: #fff; border-left: 1px solid #ddd; 
        padding: 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; 
    }
    #userlist h3 { margin: 0 0 6px 0; font-size: 0.92rem; color: #444; }
    #userlist.hidden { display: none; }
    .user-item { font-size: 0.88rem; color: #333; display: flex; align-items: center; gap: 5px; word-break: break-all; }
    
    /* 消息气泡 */
    .message { max-width: 85%; padding: 8px 12px; border-radius: 8px; word-wrap: break-word; line-height: 1.5; position: relative; }
    .message p { margin: 0 0 6px 0; }
    .message p:last-child { margin-bottom: 0; }
    .message img { max-width: 100%; border-radius: 4px; }
    .message-left { align-self: flex-start; background: #fff; border: 1px solid #e5e5e5; }
    .message-right { align-self: flex-end; background: #dcf8c6; border: 1px solid #d4eac2; }
    .message-username { font-size: 0.75rem; color: #666; margin-bottom: 3px; display: flex; align-items: center; gap: 4px; }
    .message-sending { opacity: 0.7; }
    .message-sending::after { content: ' (发送中...)'; font-size: 0.7em; color: #999; }
    .message-error { color: #d32f2f; font-style: italic; font-size: 0.9em; display: flex; align-items: center; gap: 5px; }

    /* 底部输入区 */
    footer { 
        background: #fff; padding: 10px 15px; border-top: 1px solid #ddd; 
        display: flex; gap: 10px; align-items: center; flex-shrink: 0; 
    }
    #message { flex: 1; height: 38px; padding: 8px 12px; border: 1px solid #ccc; border-radius: 4px; resize: none; outline: none; font-family: inherit; }
    #message:focus { border-color: #4CAF50; }
    
    #send { 
        background-color: #4CAF50 !important; 
        color: white !important; 
        border: none; 
        border-radius: 4px;
        padding: 0 20px;
        font-weight: bold;
    }
    #send:hover { background-color: #43a047 !important; }
    #send:disabled { background-color: #ccc !important; cursor: not-allowed; }

    /* 账号注册 / 登录模态框 */
    .modal-backdrop {
        display: none; position: fixed; inset: 0;
        background: rgba(0,0,0,0.45); z-index: 1000;
        align-items: center; justify-content: center; padding: 16px;
    }
    .modal-backdrop.active { display: flex; }
    .modal-card {
        background: #fff; width: 100%; max-width: 360px;
        border-radius: 10px; box-shadow: 0 8px 28px rgba(0,0,0,0.22);
        overflow: hidden;
    }
    .modal-tabs { display: flex; border-bottom: 1px solid #eee; background: #fafafa; }
    .modal-tab {
        flex: 1; text-align: center; padding: 12px 0; cursor: pointer;
        font-weight: 600; color: #666; font-size: 0.95rem; border-bottom: 2px solid transparent;
    }
    .modal-tab.active { color: #2e7d32; border-bottom-color: #4CAF50; background: #fff; }
    .modal-body { padding: 18px 20px 20px; display: flex; flex-direction: column; gap: 12px; }
    .modal-body input { width: 100%; height: 38px; }
    .modal-hint { font-size: 0.78rem; color: #777; line-height: 1.4; margin: 0; }
    .modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
    .btn-submit-auth { background: #4CAF50 !important; color: #fff !important; border: none !important; flex: 1; height: 38px; }

    /* 移动端适配 */
    @media (max-width: 768px) {
        header { flex-wrap: wrap; height: auto; padding: 8px 10px; gap: 8px; }
        .controls { width: 100%; justify-content: space-between; flex-wrap: wrap; }
        #join-ui, #room-ui { width: 100%; justify-content: space-between; flex-wrap: wrap; }
        .ephemeral-pill { order: -1; width: 100%; justify-content: center; }
        footer { padding: 8px; flex-wrap: wrap; }
        #username { width: 110px; }
    }
    `;

    const js = `
    const STORAGE_AUTH_KEY = '6eye_account_auth_v1';

    const state = {
        roomId: '',
        cryptoKeyObj: null,
        roomAuthToken: '',
        sessionToken: '',
        username: '',
        isVerified: false,
        accountToken: '',
        accountUsername: '',
        ws: null,
        wsPingTimer: null,
        wsReconnectTimer: null,
        pollInterval: null,
        joinedChat: false,
        messages: [],
        users: [],
        authMode: 'login', // 'login' | 'register'
        registrationEnabled: false
    };

    const CONSTANTS = { POLL_RATE: 2500 };
    const decryptedCache = new Map();

    // 防御 XSS：转义 HTML 特殊字符
    function escapeHtml(str) {
        if (!str) return '';
        return String(str).replace(/[&<>'"]/g, 
            tag => ({
                '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
            }[tag] || tag)
        );
    }

    // 防御 Markdown 危险协议 XSS（严格要求以 https://、http:// 或 mailto: 显式开头）
    function sanitizeUrl(rawUrl, allowMailto = true) {
        if (!rawUrl || typeof rawUrl !== 'string') return null;
        const cleaned = rawUrl.replace(/[\\u0000-\\u001F\\u007F\\s]+/g, '').trim();
        if (!cleaned) return null;
        const lower = cleaned.toLowerCase();
        const isHttp = lower.startsWith('https://') || lower.startsWith('http://');
        const isMail = allowMailto && lower.startsWith('mailto:');
        if (!isHttp && !isMail) return null;
        try {
            const parsed = new URL(cleaned);
            const protocol = parsed.protocol.toLowerCase();
            if (protocol === 'http:' || protocol === 'https:' || (allowMailto && protocol === 'mailto:')) {
                return parsed.href;
            }
            return null;
        } catch (_) {
            return null;
        }
    }

    if (typeof marked !== 'undefined') {
        const renderer = new marked.Renderer();
        renderer.html = function(token) {
            const raw = (token && typeof token === 'object') ? token.text : token;
            return escapeHtml(raw);
        };
        renderer.link = function(token) {
            const href = (token && typeof token === 'object') ? token.href : arguments[0];
            const title = (token && typeof token === 'object') ? token.title : arguments[1];
            const label = (token && typeof token === 'object' && token.tokens && this.parser)
                ? this.parser.parseInline(token.tokens)
                : escapeHtml((token && token.text) || arguments[2] || '');
            const safeHref = sanitizeUrl(href, true);
            if (!safeHref) return label;
            const titleAttr = title ? \` title="\${escapeHtml(title)}"\` : '';
            return \`<a href="\${escapeHtml(safeHref)}"\${titleAttr} target="_blank" rel="noopener noreferrer">\${label}</a>\`;
        };
        renderer.image = function(token) {
            const href = (token && typeof token === 'object') ? token.href : arguments[0];
            const title = (token && typeof token === 'object') ? token.title : arguments[1];
            const alt = escapeHtml((token && typeof token === 'object') ? (token.text || '') : (arguments[2] || ''));
            const safeSrc = sanitizeUrl(href, false);
            if (!safeSrc) return alt;
            const titleAttr = title ? \` title="\${escapeHtml(title)}"\` : '';
            return \`<img src="\${escapeHtml(safeSrc)}" alt="\${alt}"\${titleAttr} loading="lazy" referrerpolicy="no-referrer">\`;
        };
        marked.setOptions({ breaks: true, gfm: true, renderer });
    }

    const ALLOWED_TAGS = new Set([
        'P', 'BR', 'STRONG', 'B', 'EM', 'I', 'DEL', 'S', 'CODE', 'PRE',
        'BLOCKQUOTE', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
        'HR', 'A', 'IMG', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD'
    ]);

    function sanitizeHtmlDom(dirtyHtml) {
        const template = document.createElement('template');
        template.innerHTML = dirtyHtml;

        function cleanNode(node) {
            const children = Array.from(node.childNodes);
            for (const child of children) {
                if (child.nodeType === Node.ELEMENT_NODE) {
                    const tag = child.tagName.toUpperCase();
                    if (!ALLOWED_TAGS.has(tag)) {
                        const textNode = document.createTextNode(child.textContent || '');
                        node.replaceChild(textNode, child);
                        continue;
                    }
                    const attrs = Array.from(child.attributes);
                    for (const attr of attrs) {
                        const name = attr.name.toLowerCase();
                        if (tag === 'A' && name === 'href') {
                            const safe = sanitizeUrl(attr.value, true);
                            if (safe) {
                                child.setAttribute('href', safe);
                                child.setAttribute('target', '_blank');
                                child.setAttribute('rel', 'noopener noreferrer');
                            } else {
                                child.removeAttribute('href');
                            }
                        } else if (tag === 'IMG' && name === 'src') {
                            const safe = sanitizeUrl(attr.value, false);
                            if (safe) {
                                child.setAttribute('src', safe);
                                child.setAttribute('loading', 'lazy');
                                child.setAttribute('referrerpolicy', 'no-referrer');
                            } else {
                                child.removeAttribute('src');
                            }
                        } else if ((tag === 'A' || tag === 'IMG') && name === 'title') {
                        } else if (tag === 'IMG' && name === 'alt') {
                        } else {
                            child.removeAttribute(attr.name);
                        }
                    }
                    if (tag === 'IMG' && !child.getAttribute('src')) {
                        node.replaceChild(document.createTextNode(child.getAttribute('alt') || ''), child);
                        continue;
                    }
                    if (child.parentNode === node) {
                        cleanNode(child);
                    }
                } else if (child.nodeType !== Node.TEXT_NODE) {
                    node.removeChild(child);
                }
            }
        }

        cleanNode(template.content);
        return template.innerHTML;
    }

    function renderSafeMarkdown(rawText) {
        if (!rawText) return '';
        if (typeof marked === 'undefined') return escapeHtml(rawText);
        const parsed = marked.parse(String(rawText));
        return sanitizeHtmlDom(parsed);
    }

    function bytesToHex(bytes) {
        return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
    }

    // --- 客户端端到端加密与密钥派生模块 ---
    const Crypto = {
        async deriveRoomCredentials(password, roomId) {
            const enc = new TextEncoder();
            if (!crypto.subtle) throw new Error('当前环境不支持 Web Crypto API（请使用 HTTPS 或 localhost）');
            const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey', 'deriveBits']);

            const encSalt = await crypto.subtle.digest('SHA-256', enc.encode(\`6eye:e2ee-key:v2:\${roomId}\`));
            const authSalt = await crypto.subtle.digest('SHA-256', enc.encode(\`6eye:room-auth:v2:\${roomId}\`));

            const [cryptoKeyObj, authBits] = await Promise.all([
                crypto.subtle.deriveKey(
                    { name: 'PBKDF2', salt: encSalt, iterations: 120000, hash: 'SHA-256' },
                    baseKey,
                    { name: 'AES-GCM', length: 256 },
                    false,
                    ['encrypt', 'decrypt']
                ),
                crypto.subtle.deriveBits(
                    { name: 'PBKDF2', salt: authSalt, iterations: 120000, hash: 'SHA-256' },
                    baseKey,
                    256
                )
            ]);

            return {
                cryptoKeyObj,
                roomAuthToken: bytesToHex(new Uint8Array(authBits))
            };
        },
        async encrypt(text, keyObj) { 
            if (!keyObj) return text;
            const iv = crypto.getRandomValues(new Uint8Array(12)); 
            const encoded = new TextEncoder().encode(text);
            const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, keyObj, encoded);
            
            const combined = new Uint8Array(iv.length + ciphertext.byteLength);
            combined.set(iv);
            combined.set(new Uint8Array(ciphertext), iv.length);
            
            let binary = '';
            for (let i = 0; i < combined.byteLength; i++) binary += String.fromCharCode(combined[i]);
            return btoa(binary);
        },
        async decrypt(b64, keyObj) { 
            try { 
                if (!keyObj) return null;
                let binaryStr;
                try { binaryStr = atob(b64); } catch (_) { return null; }
                const combined = new Uint8Array(binaryStr.length);
                for (let i = 0; i < binaryStr.length; i++) combined[i] = binaryStr.charCodeAt(i);
                if (combined.length <= 12) return null;
                const iv = combined.slice(0, 12);
                const ciphertext = combined.slice(12);
                const dec = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, keyObj, ciphertext); 
                return new TextDecoder().decode(dec); 
            } catch (_) { return null; } 
        }
    };

    document.addEventListener('DOMContentLoaded', () => {
        const ui = {
            joinUi: document.getElementById('join-ui'),
            roomUi: document.getElementById('room-ui'),
            roomIdInput: document.getElementById('room-id'),
            roomKeyInput: document.getElementById('room-key'),
            connDot: document.getElementById('conn-dot'),
            connText: document.getElementById('conn-status-text'),
            chatArea: document.getElementById('chat'),
            userListArea: document.getElementById('userlist'),
            msgInput: document.getElementById('message'),
            sendBtn: document.getElementById('send'),
            usernameInput: document.getElementById('username'),
            btnJoinRoom: document.getElementById('join-room'),
            btnJoinChat: document.getElementById('join'),
            btnLeave: document.getElementById('leave-room'),
            btnDestroy: document.getElementById('destroy-room'),
            btnUserList: document.getElementById('userlist-toggle'),
            currentRoomDisplay: document.getElementById('current-room-id'),
            // 账号相关 UI
            btnOpenAuth: document.getElementById('open-auth-modal'),
            accountChip: document.getElementById('account-chip'),
            accountNameText: document.getElementById('account-name-text'),
            btnLogout: document.getElementById('logout-btn'),
            authModal: document.getElementById('auth-modal'),
            tabLogin: document.getElementById('tab-login'),
            tabRegister: document.getElementById('tab-register'),
            authUsername: document.getElementById('auth-username'),
            authPassword: document.getElementById('auth-password'),
            authInviteCode: document.getElementById('auth-invite-code'),
            authSubmitBtn: document.getElementById('auth-submit'),
            authCancelBtn: document.getElementById('auth-cancel'),
            authHint: document.getElementById('auth-hint')
        };

        function buildApiHeaders(includeJson = false) {
            const headers = {};
            if (includeJson) headers['Content-Type'] = 'application/json';
            if (state.roomAuthToken) headers['X-Room-Auth'] = state.roomAuthToken;
            if (state.sessionToken) headers['X-Session-Token'] = state.sessionToken;
            if (state.accountToken) headers['X-Account-Token'] = state.accountToken;
            return headers;
        }

        function showToast(msg) {
            const div = document.createElement('div');
            div.style.cssText = 'position:fixed;top:20px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.84);color:#fff;padding:8px 16px;border-radius:4px;z-index:9999;font-size:14px;';
            div.innerText = msg;
            document.body.appendChild(div);
            setTimeout(() => div.remove(), 2600);
        }

        async function readErrorMessage(res, fallback) {
            try {
                const body = await res.json();
                return (body && body.error) ? body.error : fallback;
            } catch (_) {
                return fallback;
            }
        }

        // --- 账号注册 / 登录状态管理 ---
        function applyAccountUI() {
            if (state.accountToken && state.accountUsername) {
                ui.btnOpenAuth.style.display = 'none';
                ui.accountChip.style.display = 'inline-flex';
                ui.accountNameText.innerText = state.accountUsername;
                if (!state.joinedChat) {
                    ui.usernameInput.value = state.accountUsername;
                    ui.usernameInput.readOnly = true;
                    ui.usernameInput.title = '当前已登录正式账号，退出登录可切换为临时称呼';
                    ui.btnJoinChat.innerText = '以认证账号加入';
                }
            } else {
                ui.btnOpenAuth.style.display = 'inline-flex';
                ui.accountChip.style.display = 'none';
                ui.accountNameText.innerText = '';
                if (!state.joinedChat) {
                    ui.usernameInput.readOnly = false;
                    ui.usernameInput.title = '';
                    ui.usernameInput.placeholder = '输入临时称呼 (免注册)';
                    ui.btnJoinChat.innerText = '加入聊天';
                }
            }
        }

        async function restoreSavedAccount() {
            try {
                // 查询站点是否开启了邀请码注册并恢复本地已登录账号
                const raw = localStorage.getItem(STORAGE_AUTH_KEY);
                const saved = raw ? JSON.parse(raw) : null;
                const headers = (saved && saved.token) ? { 'X-Account-Token': saved.token } : {};

                const res = await fetch('/api/auth/me', { headers });
                if (res.ok) {
                    const data = await res.json();
                    if (typeof data.registrationEnabled === 'boolean') {
                        state.registrationEnabled = data.registrationEnabled;
                    }
                    if (saved && saved.token) {
                        if (data && data.authenticated) {
                            state.accountToken = saved.token;
                            state.accountUsername = data.username;
                        } else {
                            localStorage.removeItem(STORAGE_AUTH_KEY);
                        }
                    }
                } else {
                    if (saved && saved.token) localStorage.removeItem(STORAGE_AUTH_KEY);
                    try {
                        const cfgRes = await fetch('/api/auth/config');
                        if (cfgRes.ok) {
                            const cfg = await cfgRes.json();
                            state.registrationEnabled = Boolean(cfg.registrationEnabled);
                        }
                    } catch (_) {}
                }
            } catch (_) {}
            applyAccountUI();
        }

        function setAuthModalMode(mode) {
            state.authMode = mode;
            if (mode === 'login') {
                ui.tabLogin.classList.add('active');
                ui.tabRegister.classList.remove('active');
                ui.authInviteCode.style.display = 'none';
                ui.authUsername.disabled = false;
                ui.authPassword.disabled = false;
                ui.authSubmitBtn.disabled = false;
                ui.authSubmitBtn.innerText = '登录账号';
                ui.authHint.style.color = '#777';
                ui.authHint.innerText = '登录后可使用您的专属受保护昵称（带认证标识），也可随时退出使用临时称呼。';
            } else {
                ui.tabRegister.classList.add('active');
                ui.tabLogin.classList.remove('active');
                ui.authInviteCode.style.display = 'block';
                if (!state.registrationEnabled) {
                    ui.authInviteCode.disabled = true;
                    ui.authUsername.disabled = true;
                    ui.authPassword.disabled = true;
                    ui.authSubmitBtn.disabled = true;
                    ui.authSubmitBtn.innerText = '暂未开放注册';
                    ui.authHint.style.color = '#d32f2f';
                    ui.authHint.innerText = '当前站点未设置邀请码（INVITE_CODE），暂不开放新账号注册；您可直接关闭此窗口输入临时称呼聊天。';
                } else {
                    ui.authInviteCode.disabled = false;
                    ui.authUsername.disabled = false;
                    ui.authPassword.disabled = false;
                    ui.authSubmitBtn.disabled = false;
                    ui.authSubmitBtn.innerText = '凭邀请码注册';
                    ui.authHint.style.color = '#777';
                    ui.authHint.innerText = '本站采用邀请码注册制。注册后昵称全站防冒用，聊天记录依然 100% 纯内存中转、无人即焚。';
                }
            }
        }

        ui.btnOpenAuth.onclick = async () => {
            try {
                const cfgRes = await fetch('/api/auth/config');
                if (cfgRes.ok) {
                    const cfg = await cfgRes.json();
                    state.registrationEnabled = Boolean(cfg.registrationEnabled);
                }
            } catch (_) {}
            setAuthModalMode('login');
            ui.authPassword.value = '';
            ui.authInviteCode.value = '';
            ui.authModal.classList.add('active');
            ui.authUsername.focus();
        };
        ui.tabLogin.onclick = () => setAuthModalMode('login');
        ui.tabRegister.onclick = () => setAuthModalMode('register');
        ui.authCancelBtn.onclick = () => ui.authModal.classList.remove('active');
        ui.authModal.onclick = (e) => {
            if (e.target === ui.authModal) ui.authModal.classList.remove('active');
        };

        ui.authSubmitBtn.onclick = async () => {
            const username = ui.authUsername.value.trim();
            const password = ui.authPassword.value;
            const inviteCode = ui.authInviteCode.value.trim();
            if (!username || !password) return showToast('请填写用户名和密码');
            if (state.authMode === 'register') {
                if (!state.registrationEnabled) return showToast('当前站点未开放注册');
                if (!inviteCode) return showToast('请输入注册邀请码');
            }

            ui.authSubmitBtn.disabled = true;
            try {
                const endpoint = state.authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
                const payload = state.authMode === 'register'
                    ? { username, password, inviteCode }
                    : { username, password };
                const res = await fetch(endpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                if (!res.ok) {
                    const errMsg = await readErrorMessage(res, '操作失败');
                    throw new Error(errMsg);
                }
                const data = await res.json();
                state.accountToken = data.accountToken;
                state.accountUsername = data.username;
                localStorage.setItem(STORAGE_AUTH_KEY, JSON.stringify({
                    token: data.accountToken,
                    username: data.username
                }));
                ui.authModal.classList.remove('active');
                applyAccountUI();
                showToast(state.authMode === 'register' ? \`注册成功，欢迎 \${data.username}！\` : \`欢迎回来，\${data.username}！\`);
            } catch (e) {
                showToast(e.message || '请求失败');
            } finally {
                if (!(state.authMode === 'register' && !state.registrationEnabled)) {
                    ui.authSubmitBtn.disabled = false;
                }
            }
        };

        ui.btnLogout.onclick = () => {
            if (state.joinedChat && !confirm('退出账号将同时离开当前房间聊天，确定继续吗？')) {
                return;
            }
            localStorage.removeItem(STORAGE_AUTH_KEY);
            state.accountToken = '';
            state.accountUsername = '';
            if (state.roomId) {
                leaveCurrentRoom(false);
            }
            ui.usernameInput.value = '';
            applyAccountUI();
            showToast('已切换回临时访客模式');
        };

        // --- 连接与实时消息管理 ---
        function closeRealtimeTransport() {
            if (state.wsReconnectTimer) {
                clearTimeout(state.wsReconnectTimer);
                state.wsReconnectTimer = null;
            }
            if (state.wsPingTimer) {
                clearInterval(state.wsPingTimer);
                state.wsPingTimer = null;
            }
            if (state.pollInterval) {
                clearInterval(state.pollInterval);
                state.pollInterval = null;
            }
            if (state.ws) {
                const sock = state.ws;
                state.ws = null;
                sock.onclose = null;
                sock.onerror = null;
                sock.onmessage = null;
                try { sock.close(1000, 'Client离开'); } catch (_) {}
            }
            ui.connDot.classList.remove('live');
            ui.connText.innerText = '纯内存中转 · 无人自动清空';
        }

        function resetUI() {
            closeRealtimeTransport();
            state.roomId = '';
            state.username = '';
            state.isVerified = false;
            state.cryptoKeyObj = null;
            state.roomAuthToken = '';
            state.sessionToken = '';
            state.joinedChat = false;
            state.messages = [];
            state.users = [];
            decryptedCache.clear();

            ui.roomUi.style.display = 'none';
            ui.joinUi.style.display = 'flex';
            ui.chatArea.innerHTML = '<div style="text-align:center;color:#999;margin-top:50px"><i class="fas fa-shield-alt fa-3x"></i><br><br>服务端零存储中转 · 房间无人自动清空全部记录<br><small>支持注册专属账号或直接输入临时称呼进入</small></div>';
            ui.userListArea.innerHTML = '';
            ui.msgInput.disabled = true;
            ui.msgInput.value = '';
            ui.sendBtn.disabled = true;
            ui.btnDestroy.disabled = true;
            ui.btnDestroy.title = '加入聊天后可手动立即销毁房间';
            ui.btnJoinChat.style.display = 'inline-flex';
            ui.btnJoinChat.disabled = false;
            ui.usernameInput.disabled = false;
            ui.roomIdInput.value = '';
            ui.roomKeyInput.value = '';
            applyAccountUI();
        }

        async function leaveCurrentRoom(notifyToast = true) {
            const oldRoom = state.roomId;
            const oldUser = state.username;
            const oldToken = state.sessionToken;
            const oldRoomAuth = state.roomAuthToken;

            resetUI();

            if (oldRoom && oldUser && oldToken) {
                try {
                    const headers = { 'Content-Type': 'application/json', 'X-Session-Token': oldToken };
                    if (oldRoomAuth) headers['X-Room-Auth'] = oldRoomAuth;
                    await fetch(\`/api/room/\${encodeURIComponent(oldRoom)}/leave\`, {
                        method: 'POST',
                        headers,
                        body: JSON.stringify({ username: oldUser }),
                        keepalive: true
                    });
                } catch (_) {}
            }
            if (notifyToast) showToast('已离开房间（若房间已无人，记录已自动清空）');
        }

        // 关闭标签页时触发即时离开清理
        window.addEventListener('pagehide', () => {
            if (state.ws) {
                try { state.ws.close(1000, 'Page closed'); } catch (_) {}
            } else if (state.roomId && state.username && state.sessionToken) {
                const headers = { 'Content-Type': 'application/json', 'X-Session-Token': state.sessionToken };
                if (state.roomAuthToken) headers['X-Room-Auth'] = state.roomAuthToken;
                fetch(\`/api/room/\${encodeURIComponent(state.roomId)}/leave\`, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ username: state.username }),
                    keepalive: true
                }).catch(() => {});
            }
        });

        function formatUserBadge(verified) {
            return verified
                ? '<span class="verified-badge" title="已认证注册账号"><i class="fas fa-user-check"></i> 认证</span>'
                : '<span class="guest-tag">(临时)</span>';
        }

        function renderUsers(usersList) {
            state.users = Array.isArray(usersList) ? usersList : [];
            const normalized = state.users.map(u => (typeof u === 'string' ? { username: u, verified: false } : u));
            ui.userListArea.innerHTML =
                \`<h3>在线 (\${normalized.length})</h3>\` +
                normalized
                    .map(
                        u =>
                            \`<div class="user-item"><i class="fas fa-user" style="color:\${u.verified ? '#1976d2' : '#888'}"></i> <span>\${escapeHtml(u.username)}</span>\${formatUserBadge(u.verified)}</div>\`
                    )
                    .join('');
        }

        async function renderMessageElement(m) {
            const type = m.username === state.username ? 'message-right' : 'message-left';
            let plainText = m.message;
            let isDecryptError = false;

            if (state.cryptoKeyObj) {
                const cacheKey = \`\${m.id || m.timestamp}:\${m.message}\`;
                let decrypted;
                if (decryptedCache.has(cacheKey)) {
                    decrypted = decryptedCache.get(cacheKey);
                } else {
                    decrypted = await Crypto.decrypt(plainText, state.cryptoKeyObj);
                    if (decrypted !== null) {
                        if (decryptedCache.size > 200) decryptedCache.clear();
                        decryptedCache.set(cacheKey, decrypted);
                    }
                }
                if (decrypted === null) {
                    isDecryptError = true;
                } else {
                    plainText = decrypted;
                }
            }

            const renderedBody = isDecryptError
                ? '<span class="message-error"><i class="fas fa-exclamation-triangle"></i> 无法解密（房间密码不匹配）</span>'
                : renderSafeMarkdown(plainText);

            const time = new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            return \`<div class="message \${type}" data-msg-id="\${m.id || ''}">
                <span class="message-username"><span>\${escapeHtml(m.username)}</span>\${formatUserBadge(m.verified)} <span>\${time}</span></span>
                <div>\${renderedBody}</div>
            </div>\`;
        }

        async function renderAllMessages() {
            const htmlParts = await Promise.all(state.messages.map(m => renderMessageElement(m)));
            const html = htmlParts.length
                ? htmlParts.join('')
                : '<div class="empty-tip" style="text-align:center;color:#999;margin-top:20px;">当前暂无消息（消息仅在内存中实时中转，全员离开即刻清空）</div>';

            const atBottom = ui.chatArea.scrollTop + ui.chatArea.clientHeight >= ui.chatArea.scrollHeight - 60;
            ui.chatArea.innerHTML = html;
            if (atBottom || state.messages.length <= 1) {
                ui.chatArea.scrollTop = ui.chatArea.scrollHeight;
            }
        }

        async function appendIncomingMessage(msgObj) {
            if (state.messages.some(existing => existing.id === msgObj.id)) return;
            state.messages.push(msgObj);
            if (state.messages.length > 100) state.messages.shift();

            // 移除本地乐观等待气泡或空状态提示
            const pendingNodes = ui.chatArea.querySelectorAll('.message-sending, .empty-tip');
            pendingNodes.forEach(n => n.remove());

            const atBottom = ui.chatArea.scrollTop + ui.chatArea.clientHeight >= ui.chatArea.scrollHeight - 60;
            const itemHtml = await renderMessageElement(msgObj);
            ui.chatArea.insertAdjacentHTML('beforeend', itemHtml);
            if (atBottom || msgObj.username === state.username) {
                ui.chatArea.scrollTop = ui.chatArea.scrollHeight;
            }
        }

        function appendLocalOptimisticMessage(text) {
            const emptyTip = ui.chatArea.querySelector('.empty-tip');
            if (emptyTip) emptyTip.remove();

            const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const rendered = renderSafeMarkdown(text);
            const div = document.createElement('div');
            div.className = 'message message-right message-sending';
            div.innerHTML = \`<span class="message-username"><span>\${escapeHtml(state.username)}</span>\${formatUserBadge(state.isVerified)} <span>\${time}</span></span><div>\${rendered}</div>\`;
            ui.chatArea.appendChild(div);
            ui.chatArea.scrollTop = ui.chatArea.scrollHeight;
            return div;
        }

        // 建立 WebSocket 实时连接（若环境不支持则无缝回退至内存态轮询）
        function connectWebSocket() {
            if (!state.roomId || !state.joinedChat || !state.sessionToken) return;

            if (state.pollInterval) {
                clearInterval(state.pollInterval);
                state.pollInterval = null;
            }
            if (state.ws) {
                try { state.ws.close(); } catch (_) {}
                state.ws = null;
            }

            const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
            const params = new URLSearchParams({
                user: state.username,
                token: state.sessionToken
            });
            if (state.roomAuthToken) {
                params.set('roomAuth', state.roomAuthToken);
            }
            const wsUrl = \`\${wsProto}//\${window.location.host}/api/room/\${encodeURIComponent(state.roomId)}/ws?\${params.toString()}\`;

            let opened = false;
            const sock = new WebSocket(wsUrl);
            state.ws = sock;

            sock.onopen = () => {
                opened = true;
                ui.connDot.classList.add('live');
                ui.connText.innerText = '实时直连中 · 无人自动清空';
                if (state.wsPingTimer) clearInterval(state.wsPingTimer);
                state.wsPingTimer = setInterval(() => {
                    if (sock.readyState === WebSocket.OPEN) {
                        sock.send(JSON.stringify({ type: 'ping' }));
                    }
                }, 20000);
            };

            sock.onmessage = async (evt) => {
                try {
                    const packet = JSON.parse(evt.data);
                    if (packet.type === 'init') {
                        state.messages = Array.isArray(packet.messages) ? packet.messages : [];
                        renderUsers(packet.users || []);
                        await renderAllMessages();
                    } else if (packet.type === 'message' && packet.data) {
                        await appendIncomingMessage(packet.data);
                    } else if (packet.type === 'users') {
                        renderUsers(packet.users || []);
                    } else if (packet.type === 'room_destroyed') {
                        showToast('房间已被销毁，所有内存记录已清空');
                        resetUI();
                    } else if (packet.type === 'error' && packet.error) {
                        showToast(packet.error);
                    }
                } catch (_) {}
            };

            sock.onclose = () => {
                if (state.ws !== sock) return;
                state.ws = null;
                ui.connDot.classList.remove('live');
                if (!state.roomId || !state.joinedChat) return;

                if (opened) {
                    ui.connText.innerText = '重连中...';
                    state.wsReconnectTimer = setTimeout(connectWebSocket, 2000);
                } else {
                    // 当前代理或单实例环境不支持 WS 升级时，平滑回退到纯内存 HTTP 同步
                    ui.connText.innerText = '内存同步中 · 无人自动清空';
                    startHttpFallbackPolling();
                }
            };

            sock.onerror = () => {};
        }

        function startHttpFallbackPolling() {
            if (state.pollInterval) clearInterval(state.pollInterval);
            pollMessagesHttp();
            state.pollInterval = setInterval(pollMessagesHttp, CONSTANTS.POLL_RATE);
        }

        async function pollMessagesHttp() {
            if (!state.roomId || state.ws) return;
            try {
                const params = new URLSearchParams({ _t: String(Date.now()) });
                if (state.username && state.sessionToken) {
                    params.set('user', state.username);
                }
                const res = await fetch(\`/api/room/\${encodeURIComponent(state.roomId)}/messages?\${params.toString()}\`, {
                    headers: buildApiHeaders(false)
                });
                if (res.status === 403) {
                    showToast('房间访问权限已变更，请重新进入');
                    resetUI();
                    return;
                }
                if (!res.ok) return;
                const data = await res.json();
                renderUsers(data.users || []);
                const incoming = Array.isArray(data.messages) ? data.messages : [];
                const oldSig = state.messages.map(m => m.id).join(',');
                const newSig = incoming.map(m => m.id).join(',');
                if (oldSig !== newSig || ui.chatArea.querySelector('.message-sending')) {
                    state.messages = incoming;
                    await renderAllMessages();
                }
            } catch (_) {}
        }

        // --- 房间进入 / 加入聊天 / 发送 / 销毁事件 ---
        ui.btnJoinRoom.onclick = async () => {
            const id = ui.roomIdInput.value.trim();
            if (!id) return showToast('请输入房间ID');
            if (id.length > 64) return showToast('房间ID长度不能超过 64 字符');

            ui.btnJoinRoom.disabled = true;
            ui.btnJoinRoom.innerText = '...';
            try {
                let cryptoKeyObj = null;
                let roomAuthToken = '';
                const password = ui.roomKeyInput.value.trim();

                if (password) {
                    try {
                        const creds = await Crypto.deriveRoomCredentials(password, id);
                        cryptoKeyObj = creds.cryptoKeyObj;
                        roomAuthToken = creds.roomAuthToken;
                    } catch (e) {
                        showToast(e.message || '密钥生成失败');
                        return;
                    }
                }

                const checkHeaders = roomAuthToken ? { 'X-Room-Auth': roomAuthToken } : {};
                const checkRes = await fetch(\`/api/room/\${encodeURIComponent(id)}/messages?_t=\${Date.now()}\`, {
                    headers: checkHeaders
                });
                if (!checkRes.ok) {
                    const errMsg = await readErrorMessage(checkRes, '无法进入该房间');
                    showToast(errMsg);
                    return;
                }

                const initialData = await checkRes.json();

                state.roomId = id;
                state.cryptoKeyObj = cryptoKeyObj;
                state.roomAuthToken = roomAuthToken;
                state.messages = Array.isArray(initialData.messages) ? initialData.messages : [];
                decryptedCache.clear();

                ui.joinUi.style.display = 'none';
                ui.roomUi.style.display = 'flex';
                ui.currentRoomDisplay.innerHTML = \`<strong>#\${escapeHtml(state.roomId)}</strong> \${state.cryptoKeyObj ? '<span class="e2ee-badge">端到端加密</span>' : ''}\`;

                renderUsers(initialData.users || []);
                await renderAllMessages();

                // 若当前已登录正式账号，自动以其认证身份加入房间聊天！
                if (state.accountToken && state.accountUsername) {
                    await joinChatWithIdentity();
                } else {
                    startHttpFallbackPolling();
                    ui.usernameInput.focus();
                }
            } catch (_) {
                showToast('网络请求失败');
            } finally {
                ui.btnJoinRoom.disabled = false;
                ui.btnJoinRoom.innerText = '进入';
            }
        };

        async function joinChatWithIdentity() {
            const name = state.accountToken && state.accountUsername
                ? state.accountUsername
                : ui.usernameInput.value.trim();
            if (!name) return showToast('请输入临时称呼或右上角登录账号');
            if (name.length > 32) return showToast('称呼长度不能超过 32 字符');

            ui.btnJoinChat.disabled = true;
            try {
                const res = await fetch(\`/api/room/\${encodeURIComponent(state.roomId)}/join\`, {
                    method: 'POST',
                    headers: buildApiHeaders(true),
                    body: JSON.stringify({ username: name, authToken: state.roomAuthToken || undefined })
                });
                if (!res.ok) {
                    const errMsg = await readErrorMessage(res, '加入失败');
                    throw new Error(errMsg);
                }
                const data = await res.json();
                state.username = data.username || name;
                state.isVerified = Boolean(data.verified);
                state.sessionToken = data.sessionToken || '';
                state.joinedChat = true;

                ui.usernameInput.value = state.username;
                ui.usernameInput.disabled = true;
                ui.btnJoinChat.style.display = 'none';
                ui.msgInput.disabled = false;
                ui.sendBtn.disabled = false;
                ui.btnDestroy.disabled = false;
                ui.btnDestroy.title = '立即清空并销毁当前房间';
                ui.msgInput.focus();

                showToast(state.isVerified ? \`已以认证账号 \${state.username} 加入\` : \`已以临时身份 \${state.username} 加入\`);
                connectWebSocket();
            } catch (e) {
                showToast(e.message || '加入失败');
                ui.btnJoinChat.disabled = false;
            }
        }

        ui.btnJoinChat.onclick = joinChatWithIdentity;

        async function sendMessage() {
            const rawText = ui.msgInput.value.trim();
            if (!rawText || ui.sendBtn.disabled) return;
            if (!state.sessionToken || !state.username) {
                showToast('请先加入聊天');
                return;
            }

            ui.msgInput.value = '';
            const pendingNode = appendLocalOptimisticMessage(rawText);

            try {
                let payloadText = rawText;
                if (state.cryptoKeyObj) {
                    payloadText = await Crypto.encrypt(rawText, state.cryptoKeyObj);
                }

                // 优先走 WebSocket 毫秒级纯内存实时广播
                if (state.ws && state.ws.readyState === WebSocket.OPEN) {
                    state.ws.send(JSON.stringify({ type: 'send', message: payloadText }));
                    return;
                }

                // 降级走 HTTP 内存投递
                const res = await fetch(\`/api/room/\${encodeURIComponent(state.roomId)}/send\`, {
                    method: 'POST',
                    headers: buildApiHeaders(true),
                    body: JSON.stringify({ username: state.username, message: payloadText })
                });
                if (!res.ok) {
                    const errMsg = await readErrorMessage(res, '发送失败');
                    throw new Error(errMsg);
                }
                await pollMessagesHttp();
            } catch (e) {
                if (pendingNode && pendingNode.parentNode) {
                    pendingNode.remove();
                }
                if (!ui.msgInput.value) {
                    ui.msgInput.value = rawText;
                }
                showToast('发送失败: ' + (e.message || '网络错误'));
            }
        }

        ui.sendBtn.onclick = sendMessage;

        ui.msgInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
                e.preventDefault();
                sendMessage();
            }
        });
        ui.roomIdInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.isComposing) ui.btnJoinRoom.click();
        });
        ui.roomKeyInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.isComposing) ui.btnJoinRoom.click();
        });
        ui.usernameInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.isComposing) ui.btnJoinChat.click();
        });
        ui.authPassword.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.isComposing) ui.authSubmitBtn.click();
        });
        ui.authInviteCode.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.isComposing) ui.authSubmitBtn.click();
        });

        ui.btnDestroy.onclick = async () => {
            if (!state.sessionToken || !state.username) {
                return showToast('请先加入聊天后再操作');
            }
            if (!confirm('确定立即清空并销毁当前房间的全部内存记录吗？')) return;
            try {
                const res = await fetch(\`/api/room/\${encodeURIComponent(state.roomId)}/destroy\`, {
                    method: 'POST',
                    headers: buildApiHeaders(true),
                    body: JSON.stringify({ username: state.username })
                });
                if (res.ok) {
                    showToast('房间内存记录已彻底清空');
                    resetUI();
                } else {
                    const errMsg = await readErrorMessage(res, '销毁失败');
                    showToast(errMsg);
                }
            } catch (_) {
                showToast('网络错误');
            }
        };

        ui.btnLeave.onclick = () => {
            if (confirm('确定离开房间吗？（当最后一人离开时，房间记录会自动彻底清空）')) {
                leaveCurrentRoom(true);
            }
        };
        ui.btnUserList.onclick = () => ui.userListArea.classList.toggle('hidden');

        resetUI();
        restoreSavedAccount();
    });
    `;

    return `
    <!DOCTYPE html>
    <html lang="zh-CN">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
        <title>6eye Chat — 阅后即焚实时聊天室</title>
        <link rel="stylesheet" href="/src/vendor/fontawesome/css/all.min.css">
        <script src="/src/vendor/marked/marked.min.js"></script>
        <style>${css}</style>
    </head>
    <body>
        <div id="app">
            <header>
                <h1><i class="fas fa-eye"></i> MO留書</h1>
                <div class="controls">
                    <div id="join-ui">
                        <input type="password" id="room-key" placeholder="房间密码 (可选)" style="width:115px">
                        <input type="text" id="room-id" placeholder="房间ID" maxlength="64" style="width:90px">
                        <button id="join-room">进入</button>
                    </div>
                    <div id="room-ui">
                        <span class="ephemeral-pill" title="聊天记录绝不写入服务器数据库或磁盘，房间无人后立即自动清空">
                            <span id="conn-dot" class="status-dot"></span>
                            <span id="conn-status-text">纯内存中转 · 无人自动清空</span>
                        </span>
                        <span id="current-room-id"></span>
                        <button id="userlist-toggle" class="info"><i class="fas fa-users"></i> 在线</button>
                        <button id="leave-room" class="info"><i class="fas fa-sign-out-alt"></i> 离开</button>
                        <button id="destroy-room" class="danger" disabled><i class="fas fa-trash-alt"></i> 清空</button>
                    </div>
                    <div id="auth-bar">
                        <button id="open-auth-modal" title="注册或登录专属保护账号（也可免登录直接用临时称呼聊天）">
                            <i class="fas fa-user-circle"></i> 登录 / 注册
                        </button>
                        <div id="account-chip" class="account-chip">
                            <i class="fas fa-user-check"></i>
                            <span id="account-name-text"></span>
                            <button id="logout-btn" title="退出账号，切换为临时访客">退出</button>
                        </div>
                    </div>
                </div>
            </header>
            <main>
                <section id="chat"></section>
                <section id="userlist" class="hidden"></section>
            </main>
            <footer>
                <input type="text" id="username" placeholder="输入临时称呼 (免注册)" maxlength="32">
                <button id="join" class="primary">加入聊天</button>
                <textarea id="message" placeholder="输入消息 (支持 Markdown，Enter 发送，Shift+Enter 换行)" disabled></textarea>
                <button id="send" disabled><i class="fas fa-paper-plane"></i> 发送</button>
            </footer>
        </div>

        <!-- 账号登录 / 注册弹窗 -->
        <div id="auth-modal" class="modal-backdrop">
            <div class="modal-card">
                <div class="modal-tabs">
                    <div id="tab-login" class="modal-tab active">账号登录</div>
                    <div id="tab-register" class="modal-tab">注册新账号</div>
                </div>
                <div class="modal-body">
                    <input type="text" id="auth-username" placeholder="用户名 (2~32 个字符)" maxlength="32" autocomplete="username">
                    <input type="password" id="auth-password" placeholder="密码 (至少 6 位)" maxlength="128" autocomplete="current-password">
                    <input type="text" id="auth-invite-code" placeholder="注册邀请码 (必填)" maxlength="128" autocomplete="off" style="display:none">
                    <p id="auth-hint" class="modal-hint">登录后可使用您的专属受保护昵称（带认证标识），也可随时退出使用临时称呼。</p>
                    <div class="modal-actions">
                        <button id="auth-cancel">取消</button>
                        <button id="auth-submit" class="btn-submit-auth">登录账号</button>
                    </div>
                </div>
            </div>
        </div>

        <script>${js}</script>
    </body>
    </html>
    `;
}
