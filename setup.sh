#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# 6eye (MO留書) 一键安装与部署脚本
# 兼容环境：Linux VPS (Debian/Ubuntu/CentOS/Alpine 等) / Alwaysdata / 共享主机 / 容器
# 支持通过环境变量自定义：
#   APP_DIR       安装目录 (默认: $HOME/6eye)
#   PORT          监听端口 (默认: 8100；Alwaysdata 面板运行时会自动注入 PORT)
#   HOST          监听地址 (默认: 0.0.0.0)
#   TRUST_PROXY   是否信任反向代理头 (默认: false)
#   REPO_URL      Git 仓库地址 (默认: https://github.com/Limkon/6eye.git)
#   BRANCH        Git 分支名 (默认: master)
#   AUTO_START    安装后是否立即配置后台自启 (auto | systemd | nohup | none，默认: auto)
# ==============================================================================

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
CYAN='\033[0;36m'
NC='\033[0m'

info()  { echo -e "${CYAN}[INFO]${NC} $*"; }
ok()    { echo -e "${GREEN}[OK]${NC} $*"; }
warn()  { echo -e "${YELLOW}[WARN]${NC} $*"; }
err()   { echo -e "${RED}[ERROR]${NC} $*" >&2; exit 1; }

APP_DIR="${APP_DIR:-$HOME/6eye}"
PORT="${PORT:-8100}"
HOST="${HOST:-0.0.0.0}"
INVITE_CODE="${INVITE_CODE:-}"
TRUST_PROXY="${TRUST_PROXY:-false}"
REPO_SLUG="${REPO_SLUG:-Limkon/6eye}"
REPO_URL="${REPO_URL:-https://github.com/${REPO_SLUG}.git}"
BRANCH="${BRANCH:-master}"
AUTO_START="${AUTO_START:-auto}"
TARBALL_URL="${TARBALL_URL:-https://codeload.github.com/${REPO_SLUG}/tar.gz/refs/heads/${BRANCH}}"

echo -e "${GREEN}=================================================${NC}"
echo -e "${GREEN}       6eye (MO留書) 一键安装部署向导            ${NC}"
echo -e "${GREEN}=================================================${NC}"

# ------------------------------------------------------------------------------
# 1. 检测并准备 Node.js (>= 18，推荐 22 LTS)
# ------------------------------------------------------------------------------
check_node_version() {
    if ! command -v node >/dev/null 2>&1; then
        return 1
    fi
    local ver
    ver="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
    [ "${ver}" -ge 18 ]
}

install_local_nodejs() {
    local os arch node_ver url install_base
    os="$(uname -s | tr '[:upper:]' '[:lower:]')"
    arch="$(uname -m)"

    case "${arch}" in
        x86_64|amd64) arch="x64" ;;
        aarch64|arm64) arch="arm64" ;;
        armv7l) arch="armv7l" ;;
        *) err "暂不支持自动下载此架构 (${arch}) 的 Node.js，请手动安装 Node.js 18+ 后重试。" ;;
    esac

    if [ "${os}" != "linux" ] && [ "${os}" != "darwin" ]; then
        err "暂不支持在此系统 (${os}) 自动安装 Node.js，请先手动安装 Node.js 18+。"
    fi

    node_ver="v22.14.0"
    install_base="${HOME}/.local/node-${node_ver}"
    mkdir -p "${HOME}/.local/bin"

    if [ ! -x "${install_base}/bin/node" ]; then
        local ext="tar.gz"
        url="https://nodejs.org/dist/${node_ver}/node-${node_ver}-${os}-${arch}.${ext}"
        info "未检测到 Node.js 18+，正在为用户目录下载免 root 版 Node.js ${node_ver} (${os}-${arch})..."
        local tmp_tar
        tmp_tar="$(mktemp)"
        if command -v curl >/dev/null 2>&1; then
            curl -fsSL "${url}" -o "${tmp_tar}"
        elif command -v wget >/dev/null 2>&1; then
            wget -qO "${tmp_tar}" "${url}"
        else
            rm -f "${tmp_tar}"
            err "系统中既无 curl 也无 wget，无法下载安装文件。"
        fi
        rm -rf "${install_base}"
        mkdir -p "${install_base}"
        tar -xzf "${tmp_tar}" -C "${install_base}" --strip-components=1
        rm -f "${tmp_tar}"
    fi

    ln -sf "${install_base}/bin/node" "${HOME}/.local/bin/node"
    ln -sf "${install_base}/bin/npm" "${HOME}/.local/bin/npm"
    ln -sf "${install_base}/bin/npx" "${HOME}/.local/bin/npx"
    export PATH="${HOME}/.local/bin:${PATH}"

    # 写入用户环境变量以便下次 SSH 登录直接使用
    for rc in "${HOME}/.bashrc" "${HOME}/.profile"; do
        if [ -f "${rc}" ] && ! grep -q '\.local/bin' "${rc}" 2>/dev/null; then
            echo 'export PATH="$HOME/.local/bin:$PATH"' >> "${rc}"
        fi
    done
}

if check_node_version; then
    NODE_BIN="$(command -v node)"
    ok "检测到可用 Node.js: $(node -v) (${NODE_BIN})"
else
    # 若是 root 且具备主流包管理器可尝试 NodeSource / 系统包，否则统一采用绿色免 root 安装法（兼容 Alwaysdata 等受限主机）
    install_local_nodejs
    NODE_BIN="$(command -v node)"
    ok "Node.js 安装就绪: $(node -v) (${NODE_BIN})"
fi

# ------------------------------------------------------------------------------
# 2. 拉取或更新项目代码（保留已有的 .env 和 data 数据目录）
# ------------------------------------------------------------------------------
info "准备安装目录: ${APP_DIR}"
mkdir -p "${APP_DIR}"

download_via_tarball() {
    local tmp_archive tmp_extract
    tmp_archive="$(mktemp)"
    tmp_extract="$(mktemp -d)"

    info "正在下载源码压缩包 (${BRANCH})..."
    if command -v curl >/dev/null 2>&1; then
        curl -fsSL "${TARBALL_URL}" -o "${tmp_archive}"
    elif command -v wget >/dev/null 2>&1; then
        wget -qO "${tmp_archive}" "${TARBALL_URL}"
    else
        rm -rf "${tmp_archive}" "${tmp_extract}"
        err "缺少 curl 或 wget，无法下载项目源码。"
    fi

    tar -xzf "${tmp_archive}" -C "${tmp_extract}" --strip-components=1
    # 覆盖代码文件但保留用户的 .env 和 data 目录
    cp -Rf "${tmp_extract}/." "${APP_DIR}/"
    rm -rf "${tmp_archive}" "${tmp_extract}"
}

if command -v git >/dev/null 2>&1; then
    if [ -d "${APP_DIR}/.git" ]; then
        info "检测到已有 Git 仓库，正在拉取最新代码 (${BRANCH})..."
        git -C "${APP_DIR}" fetch origin "${BRANCH}" && git -C "${APP_DIR}" reset --hard "origin/${BRANCH}" || download_via_tarball
    elif [ -z "$(ls -A "${APP_DIR}" 2>/dev/null)" ]; then
        info "正在克隆仓库 ${REPO_URL} (${BRANCH})..."
        git clone --depth 1 -b "${BRANCH}" "${REPO_URL}" "${APP_DIR}" || download_via_tarball
    else
        download_via_tarball
    fi
else
    download_via_tarball
fi

ok "项目源码已就绪: ${APP_DIR}"

# ------------------------------------------------------------------------------
# 3. 生成配置文件 (.env) 与安全随机加密密钥
# ------------------------------------------------------------------------------
mkdir -p "${APP_DIR}/data"
chmod 700 "${APP_DIR}/data" 2>/dev/null || true

ENV_FILE="${APP_DIR}/.env"
if [ ! -f "${ENV_FILE}" ]; then
    SECRET_KEY="$("${NODE_BIN}" -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
    # 在 Alwaysdata 等 PaaS 环境中不硬编码写入 PORT，避免覆盖面板动态分配的环境变量 PORT
    if [ -d "/home/${USER:-unknown}/admin" ] || env | grep -qi 'ALWAYSDATA'; then
        cat > "${ENV_FILE}" <<EOF
HOST=${HOST}
CHAT_ENCRYPTION_KEY=${SECRET_KEY}
INVITE_CODE=${INVITE_CODE}
DATA_DIR=./data
TRUST_PROXY=true
EOF
    else
        cat > "${ENV_FILE}" <<EOF
PORT=${PORT}
HOST=${HOST}
CHAT_ENCRYPTION_KEY=${SECRET_KEY}
INVITE_CODE=${INVITE_CODE}
DATA_DIR=./data
TRUST_PROXY=${TRUST_PROXY}
EOF
    fi
    chmod 600 "${ENV_FILE}" 2>/dev/null || true
    ok "已自动生成安全密钥与配置文件: ${ENV_FILE}"
else
    ok "检测到已存在配置文件 ${ENV_FILE}，保留原有配置与密钥。"
fi

# 生成便捷启动包装脚本 start.sh（固定使用安装时的 Node 绝对路径）
cat > "${APP_DIR}/start.sh" <<EOF
#!/usr/bin/env bash
cd "${APP_DIR}"
exec "${NODE_BIN}" "${APP_DIR}/server.js"
EOF
chmod +x "${APP_DIR}/start.sh"

# ------------------------------------------------------------------------------
# 4. 服务托管与启动（Alwaysdata 检测 / systemd / 后台守护）
# ------------------------------------------------------------------------------
IS_ALWAYSDATA=false
if [ -d "/home/${USER:-unknown}/admin" ] || hostname -f 2>/dev/null | grep -qi 'alwaysdata'; then
    IS_ALWAYSDATA=true
fi

start_with_systemd() {
    local service_file="/etc/systemd/system/6eye.service"
    local run_user
    run_user="$(id -un)"
    cat > "${service_file}" <<EOF
[Unit]
Description=6eye Encrypted Chat Server
After=network.target

[Service]
Type=simple
User=${run_user}
WorkingDirectory=${APP_DIR}
ExecStart=${NODE_BIN} ${APP_DIR}/server.js
Restart=always
RestartSec=3
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
EOF
    systemctl daemon-reload
    systemctl enable --now 6eye.service
    ok "已配置并启动 systemd 系统服务 (6eye.service)！"
}

start_with_nohup() {
    local pid_file="${APP_DIR}/data/6eye.pid"
    local log_file="${APP_DIR}/data/6eye.log"
    if [ -f "${pid_file}" ]; then
        local old_pid
        old_pid="$(cat "${pid_file}" 2>/dev/null || true)"
        if [ -n "${old_pid}" ] && kill -0 "${old_pid}" 2>/dev/null; then
            info "正在重启已有后台进程 (PID: ${old_pid})..."
            kill "${old_pid}" 2>/dev/null || true
            sleep 1
        fi
    fi
    (
        cd "${APP_DIR}"
        nohup "${NODE_BIN}" "${APP_DIR}/server.js" >> "${log_file}" 2>&1 &
        echo $! > "${pid_file}"
    )
    sleep 1
    local new_pid
    new_pid="$(cat "${pid_file}" 2>/dev/null || true)"
    if [ -n "${new_pid}" ] && kill -0 "${new_pid}" 2>/dev/null; then
        ok "已在后台启动 6eye 服务 (PID: ${new_pid}，日志: ${log_file})"
    else
        warn "后台进程未能持续运行，请检查日志: ${log_file}"
    fi
}

echo ""
if [ "${AUTO_START}" = "none" ] || [ "${IS_ALWAYSDATA}" = "true" ]; then
    ok "安装完成！（无需额外 npm install，零外部依赖）"
    echo -e "${YELLOW}-------------------------------------------------${NC}"
    echo -e "若在 ${CYAN}Alwaysdata${NC} 面板部署，请前往 Web -> Sites 编辑站点："
    echo -e "  • Type 选择: ${GREEN}Node.js${NC} (建议选择 Node.js 22 版本)"
    echo -e "  • Working directory 填写: ${GREEN}${APP_DIR}${NC}"
    echo -e "  • Command* 填写: ${GREEN}${NODE_BIN} server.js${NC}  (或 ${GREEN}node server.js${NC})"
    echo -e "${YELLOW}-------------------------------------------------${NC}"
    echo -e "手动前台启动命令: ${GREEN}cd ${APP_DIR} && node server.js${NC}"
elif [ "${AUTO_START}" = "systemd" ] || { [ "${AUTO_START}" = "auto" ] && [ "$(id -u)" -eq 0 ] && command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ]; }; then
    start_with_systemd
    echo -e "${GREEN}=================================================${NC}"
    echo -e "访问地址: ${CYAN}http://<服务器IP>:${PORT}${NC}"
    echo -e "服务状态: ${CYAN}systemctl status 6eye${NC}"
    echo -e "查看日志: ${CYAN}journalctl -u 6eye -f${NC}"
    echo -e "重启服务: ${CYAN}systemctl restart 6eye${NC}"
    echo -e "${GREEN}=================================================${NC}"
else
    start_with_nohup
    echo -e "${GREEN}=================================================${NC}"
    echo -e "访问地址: ${CYAN}http://<服务器IP>:${PORT}${NC}"
    echo -e "查看日志: ${CYAN}tail -f ${APP_DIR}/data/6eye.log${NC}"
    echo -e "停止服务: ${CYAN}kill \$(cat ${APP_DIR}/data/6eye.pid)${NC}"
    echo -e "重启服务: ${CYAN}${APP_DIR}/start.sh${NC}"
    echo -e "${GREEN}=================================================${NC}"
fi
