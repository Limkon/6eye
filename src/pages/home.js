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
    }
    
    header h1 { 
        margin: 0; font-size: 1.1rem; color: #fff; font-weight: 600; 
        display: flex; align-items: center; gap: 8px; white-space: nowrap; 
    }

    .controls { display: flex; align-items: center; gap: 8px; height: 100%; }
    #join-ui, #room-ui { display: flex; align-items: center; gap: 8px; height: 100%; }
    #room-ui { display: none; } 

    /* 倒计时容器 */
    #timer-wrapper {
        display: none;
        align-items: center;
        background: rgba(0,0,0,0.2);
        padding: 2px 4px 2px 10px;
        border-radius: 16px;
        margin-right: 8px;
        border: 1px solid rgba(255,255,255,0.3);
    }
    #cleanup-timer { 
        color: #fff176; font-weight: bold; font-size: 0.85rem; 
        margin-right: 6px; font-variant-numeric: tabular-nums; 
    }
    
    /* 停止按钮 */
    button#cancel-cleanup {
        background-color: #ff5252 !important;
        color: white !important;
        border: none !important;
        border-radius: 12px;
        height: 24px;
        padding: 0 8px;
        font-size: 0.75rem !important;
        line-height: 24px;
        min-width: auto;
    }
    button#cancel-cleanup:hover { background-color: #d32f2f !important; }

    /* 输入框 */
    input { 
        padding: 6px 10px; border: 1px solid #ccc; border-radius: 4px; 
        font-size: 0.9rem; outline: none; background: #fff; color: #333;
    }

    /* 按钮通用 */
    button {
        padding: 0 12px; height: 34px;
        border-radius: 4px; border: 1px solid #ccc;
        font-size: 0.9rem !important;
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
    header button { opacity: 0.95; border: none; }
    button#destroy-room { background-color: #ffebee; color: #c62828 !important; }
    button#leave-room { background-color: #e3f2fd; color: #1565c0 !important; }
    button#join-room { background-color: #fff; color: #2e7d32 !important; }

    /* 状态徽章 */
    .e2ee-badge { 
        background: rgba(255,255,255,0.25); color: #fff; 
        font-size: 0.75rem; padding: 2px 6px; border-radius: 4px; 
        border: 1px solid rgba(255,255,255,0.5);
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
        width: 200px; background: #fff; border-left: 1px solid #ddd; 
        padding: 10px; overflow-y: auto; display: flex; flex-direction: column; gap: 5px; 
    }
    #userlist.hidden { display: none; }
    
    /* 消息气泡 */
    .message { max-width: 85%; padding: 8px 12px; border-radius: 8px; word-wrap: break-word; line-height: 1.5; position: relative; }
    .message p { margin: 0 0 6px 0; }
    .message p:last-child { margin-bottom: 0; }
    .message img { max-width: 100%; border-radius: 4px; }
    .message-left { align-self: flex-start; background: #fff; border: 1px solid #e5e5e5; }
    .message-right { align-self: flex-end; background: #dcf8c6; border: 1px solid #d4eac2; }
    .message-username { font-size: 0.75rem; color: #888; margin-bottom: 2px; display: block; }
    /* 正在发送状态 */
    .message-sending { opacity: 0.7; }
    .message-sending::after { content: ' (发送中...)'; font-size: 0.7em; color: #999; }
    /* 错误消息 */
    .message-error { color: #d32f2f; font-style: italic; font-size: 0.9em; display: flex; align-items: center; gap: 5px; }

    /* 底部输入区 */
    footer { 
        background: #fff; padding: 10px 15px; border-top: 1px solid #ddd; 
        display: flex; gap: 10px; align-items: center; flex-shrink: 0; 
    }
    #message { flex: 1; height: 38px; padding: 8px 12px; border: 1px solid #ccc; border-radius: 4px; resize: none; outline: none; font-family: inherit; }
    #message:focus { border-color: #4CAF50; }
    
    /* 发送按钮样式 */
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

    /* 移动端适配 */
    @media (max-width: 768px) {
        header { flex-wrap: wrap; height: auto; padding: 8px 10px; gap: 8px; }
        .controls { width: 100%; justify-content: center; }
        #join-ui, #room-ui { width: 100%; justify-content: space-between; flex-wrap: wrap; }
        #timer-wrapper { order: -1; width: 100%; justify-content: center; margin-bottom: 5px; }
        footer { padding: 8px; }
        #username { width: 80px; }
    }
    `;

    const js = `
    const state = {
        roomId: '',
        cryptoKeyObj: null,
        roomAuthToken: '',
        sessionToken: '',
        username: '',
        pollInterval: null,
        cleanupEnabled: true,
        lastActivity: Date.now(),
        lastRenderSignature: '',
        lastUsersSignature: ''
    };
    
    const CONSTANTS = { POLL_RATE: 2000, CLEANUP_TIMEOUT: 30 * 60 * 1000 };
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

    // 配置安全版 Marked 渲染器，彻底阻断 javascript:/data:/vbscript: 协议与原生 HTML 注入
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
                            // 允许普通 title 提示文本
                        } else if (tag === 'IMG' && name === 'alt') {
                            // 允许图片 alt 文本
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

    // --- 加密与密钥派生模块 ---
    const Crypto = {
        // 使用独立域分离 Salt 分别派生 E2EE 加密密钥与房间访问认证令牌（服务端永远无法从认证令牌反推加密密钥）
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
            try {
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
            } catch (e) { 
                console.warn('Encryption failed:', e);
                throw new Error('加密失败');
            }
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
            timerWrapper: document.getElementById('timer-wrapper'),
            timerText: document.getElementById('cleanup-timer'),
            cancelTimerBtn: document.getElementById('cancel-cleanup'),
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
            currentRoomDisplay: document.getElementById('current-room-id')
        };

        function buildApiHeaders(includeJson = false) {
            const headers = {};
            if (includeJson) headers['Content-Type'] = 'application/json';
            if (state.roomAuthToken) headers['X-Room-Auth'] = state.roomAuthToken;
            if (state.sessionToken) headers['X-Session-Token'] = state.sessionToken;
            return headers;
        }

        function refreshTimer() {
            if (!state.roomId || !state.cleanupEnabled) {
                ui.timerWrapper.style.display = 'none';
                return;
            }
            const remaining = Math.max(0, CONSTANTS.CLEANUP_TIMEOUT - (Date.now() - state.lastActivity));
            const mins = Math.floor(remaining / 60000);
            const secs = Math.floor((remaining % 60000) / 1000);
            ui.timerText.innerText = remaining <= 0 ? '建议清理' : \`\${mins}:\${secs.toString().padStart(2, '0')} 后清理\`;
            ui.timerWrapper.style.display = 'flex';
        }
        setInterval(refreshTimer, 1000);

        function resetUI() {
            if (state.pollInterval) clearInterval(state.pollInterval);
            state.pollInterval = null;
            state.roomId = '';
            state.username = '';
            state.cryptoKeyObj = null;
            state.roomAuthToken = '';
            state.sessionToken = '';
            state.cleanupEnabled = true;
            state.lastRenderSignature = '';
            state.lastUsersSignature = '';
            decryptedCache.clear();

            ui.roomUi.style.display = 'none';
            ui.joinUi.style.display = 'flex';
            ui.chatArea.innerHTML = '<div style="text-align:center;color:#999;margin-top:50px"><i class="fas fa-shield-alt fa-3x"></i><br><br>请输入房间ID进入</div>';
            ui.userListArea.innerHTML = '';
            ui.msgInput.disabled = true;
            ui.msgInput.value = '';
            ui.sendBtn.disabled = true;
            ui.btnDestroy.disabled = true;
            ui.btnDestroy.title = '加入聊天后可销毁房间';
            ui.btnJoinChat.style.display = 'inline-flex';
            ui.btnJoinChat.disabled = false;
            ui.usernameInput.disabled = false;
            ui.roomIdInput.value = '';
            ui.roomKeyInput.value = '';
            refreshTimer();
        }

        resetUI();

        function showToast(msg) {
            const div = document.createElement('div');
            div.style.cssText = 'position:fixed;top:20px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.82);color:#fff;padding:8px 16px;border-radius:4px;z-index:9999;font-size:14px;';
            div.innerText = msg;
            document.body.appendChild(div);
            setTimeout(() => div.remove(), 2500);
        }

        function appendLocalMessage(text) {
            const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const rendered = renderSafeMarkdown(text);
            const div = document.createElement('div');
            div.className = 'message message-right message-sending'; 
            div.innerHTML = \`<span class="message-username">\${escapeHtml(state.username)} \${time}</span><div>\${rendered}</div>\`;
            ui.chatArea.appendChild(div);
            ui.chatArea.scrollTop = ui.chatArea.scrollHeight;
            state.lastRenderSignature = '';
            return div;
        }

        async function readErrorMessage(res, fallback) {
            try {
                const body = await res.json();
                return (body && body.error) ? body.error : fallback;
            } catch (_) {
                return fallback;
            }
        }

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

                // 进入前先预校验房间访问权限（密码是否匹配）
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
                state.lastActivity = Date.now();
                state.cleanupEnabled = true;
                state.lastRenderSignature = '';
                state.lastUsersSignature = '';
                decryptedCache.clear();

                ui.joinUi.style.display = 'none';
                ui.roomUi.style.display = 'flex';
                ui.currentRoomDisplay.innerHTML = \`<strong>#\${escapeHtml(state.roomId)}</strong> \${state.cryptoKeyObj ? '<span class="e2ee-badge">密</span>' : ''}\`;
                refreshTimer();

                if (initialData.messages && initialData.messages.length > 0) {
                    const latest = Math.max(...initialData.messages.map(m => m.timestamp));
                    state.lastActivity = Math.max(state.lastActivity, latest);
                }
                await renderData(initialData);
                startPolling(false);
            } catch (e) {
                showToast('网络请求失败');
            } finally {
                ui.btnJoinRoom.disabled = false;
                ui.btnJoinRoom.innerText = '进入';
            }
        };

        ui.btnJoinChat.onclick = async () => {
            const name = ui.usernameInput.value.trim();
            if (!name) return showToast('请输入称呼');
            if (name.length > 50) return showToast('称呼长度不能超过 50 字符');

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
                state.username = name;
                state.sessionToken = data.sessionToken || '';
                state.lastRenderSignature = '';

                ui.usernameInput.disabled = true;
                ui.btnJoinChat.style.display = 'none';
                ui.msgInput.disabled = false;
                ui.sendBtn.disabled = false;
                ui.btnDestroy.disabled = false;
                ui.btnDestroy.title = '永久销毁当前房间消息';
                ui.msgInput.focus();
                showToast('已加入');
                setTimeout(pollMessages, 300);
            } catch (e) {
                showToast(e.message || '加入失败');
                ui.btnJoinChat.disabled = false;
            }
        };

        async function sendMessage() {
            const rawText = ui.msgInput.value.trim();
            if (!rawText || ui.sendBtn.disabled) return;
            if (!state.sessionToken || !state.username) {
                showToast('请先加入聊天');
                return;
            }

            ui.msgInput.value = '';
            const pendingNode = appendLocalMessage(rawText);

            try {
                let payloadText = rawText;
                if (state.cryptoKeyObj) {
                    payloadText = await Crypto.encrypt(rawText, state.cryptoKeyObj);
                }

                const res = await fetch(\`/api/room/\${encodeURIComponent(state.roomId)}/send\`, {
                    method: 'POST',
                    headers: buildApiHeaders(true),
                    body: JSON.stringify({ username: state.username, message: payloadText })
                });
                
                if (!res.ok) {
                    const errMsg = await readErrorMessage(res, '发送失败');
                    throw new Error(errMsg);
                }

                state.lastActivity = Date.now();
                refreshTimer();
                setTimeout(pollMessages, 350);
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

        // 支持 Enter 发送，Shift + Enter 换行；在房间ID/昵称框也支持回车快捷操作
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

        ui.btnDestroy.onclick = async () => {
            if (!state.sessionToken || !state.username) {
                return showToast('请先加入聊天后再操作');
            }
            if (!confirm('确定永久销毁房间记录吗？')) return;
            try {
                const res = await fetch(\`/api/room/\${encodeURIComponent(state.roomId)}/destroy\`, {
                    method: 'POST',
                    headers: buildApiHeaders(true),
                    body: JSON.stringify({ username: state.username })
                });
                if (res.ok) {
                    showToast('房间已销毁');
                    resetUI();
                } else {
                    const errMsg = await readErrorMessage(res, '销毁失败');
                    showToast(errMsg);
                }
            } catch (_) {
                showToast('网络错误');
            }
        };

        ui.btnLeave.onclick = () => { if (confirm('确定离开房间吗？')) resetUI(); };
        ui.cancelTimerBtn.onclick = () => { state.cleanupEnabled = false; refreshTimer(); showToast('已停止自动清理提示'); };
        ui.btnUserList.onclick = () => ui.userListArea.classList.toggle('hidden');

        function startPolling(immediate = true) {
            if (immediate) pollMessages();
            if (state.pollInterval) clearInterval(state.pollInterval);
            state.pollInterval = setInterval(pollMessages, CONSTANTS.POLL_RATE);
        }

        async function pollMessages() {
            if (!state.roomId) return;
            try {
                const url = \`/api/room/\${encodeURIComponent(state.roomId)}/messages\`;
                const params = [];
                if (state.username && state.sessionToken) params.push(\`user=\${encodeURIComponent(state.username)}\`);
                params.push(\`_t=\${Date.now()}\`);
                const fullUrl = \`\${url}?\${params.join('&')}\`;
                
                const res = await fetch(fullUrl, { headers: buildApiHeaders(false) });
                if (res.status === 403) {
                    showToast('房间访问权限已变更，请重新进入');
                    resetUI();
                    return;
                }
                if (!res.ok) return;
                const data = await res.json();
                
                if (data.messages && data.messages.length > 0) {
                    const latest = Math.max(...data.messages.map(m => m.timestamp));
                    state.lastActivity = Math.max(state.lastActivity, latest);
                }
                await renderData(data);
            } catch (_) {}
        }

        async function renderData(data) {
            const users = Array.isArray(data.users) ? data.users : [];
            const messages = Array.isArray(data.messages) ? data.messages : [];

            const usersSig = users.join('\\u0001');
            if (usersSig !== state.lastUsersSignature) {
                state.lastUsersSignature = usersSig;
                ui.userListArea.innerHTML = '<h3>在线</h3>' + users.map(u => \`<div><i class="fas fa-user"></i> \${escapeHtml(u)}</div>\`).join('');
            }

            // 如果消息列表与上次完全一致且没有待确认的本地消息，跳过重绘以保护用户的文本选中与滚动体验
            const hasPendingLocal = !!ui.chatArea.querySelector('.message-sending');
            const messagesSig = messages.map(m => \`\${m.id || ''}:\${m.timestamp}:\${m.username}\`).join('|');
            if (!hasPendingLocal && messagesSig === state.lastRenderSignature && ui.chatArea.children.length > 0) {
                return;
            }

            const validMessages = (await Promise.all(messages.map(async m => {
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
                        if ((Date.now() - m.timestamp) < 60000) {
                            isDecryptError = true;
                        } else {
                            return null;
                        }
                    } else {
                        plainText = decrypted;
                    }
                }
                
                // 使用显式布尔状态区分系统错误与用户消息，杜绝字符串前缀伪造绕过
                const renderedBody = isDecryptError
                    ? '<span class="message-error"><i class="fas fa-exclamation-triangle"></i> 无法解密（密钥不匹配）</span>'
                    : renderSafeMarkdown(plainText);

                const time = new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                return \`<div class="message \${type}">
                    <span class="message-username">\${escapeHtml(m.username)} \${time}</span>
                    <div>\${renderedBody}</div>
                </div>\`;
            }))).filter(msg => msg !== null);
            
            const html = validMessages.length ? validMessages.join('') : '<div style="text-align:center;color:#999;margin-top:20px;">暂无消息</div>';
            
            const atBottom = ui.chatArea.scrollTop + ui.chatArea.clientHeight >= ui.chatArea.scrollHeight - 50;
            ui.chatArea.innerHTML = html;
            state.lastRenderSignature = messagesSig;
            if (atBottom || messages.length <= 1) ui.chatArea.scrollTop = ui.chatArea.scrollHeight;
        }
    });
    `;

    return `
    <!DOCTYPE html>
    <html lang="zh-CN">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
        <title>6eye Chat</title>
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
                        <input type="password" id="room-key" placeholder="密码 (可选)" style="width:100px">
                        <input type="text" id="room-id" placeholder="房间ID" maxlength="64" style="width:80px">
                        <button id="join-room">进入</button>
                    </div>
                    <div id="room-ui">
                        <div id="timer-wrapper">
                            <span id="cleanup-timer"></span>
                            <button id="cancel-cleanup" title="停止倒计时">停止</button>
                        </div>
                        <span id="current-room-id"></span>
                        <button id="userlist-toggle" class="info"><i class="fas fa-users"></i> 用户</button>
                        <button id="leave-room" class="info"><i class="fas fa-sign-out-alt"></i> 离开</button>
                        <button id="destroy-room" class="danger" disabled><i class="fas fa-trash-alt"></i> 销毁</button>
                    </div>
                </div>
            </header>
            <main>
                <section id="chat"></section>
                <section id="userlist" class="hidden"></section>
            </main>
            <footer>
                <input type="text" id="username" placeholder="您的称呼" maxlength="50">
                <button id="join" class="primary">加入聊天</button>
                <textarea id="message" placeholder="输入消息 (支持 Markdown，Enter 发送，Shift+Enter 换行)" disabled></textarea>
                <button id="send" disabled><i class="fas fa-paper-plane"></i> 发送</button>
            </footer>
        </div>
        <script>${js}</script>
    </body>
    </html>
    `;
}
