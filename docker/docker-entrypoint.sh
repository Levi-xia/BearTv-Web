#!/bin/sh
set -e
if ! node /app/scripts/write-runtime-config.mjs /usr/share/nginx/html/runtime-config.js; then
    echo "[beartv] runtime config could not be written; using build configuration" >&2
fi

# 启动 Node 代理服务（后台），供 Nginx 反代 /proxy/ 使用
PROXY_HOST="${PROXY_HOST:-127.0.0.1}" \
PROXY_PORT="${PROXY_PORT:-3000}" \
PASSWORD="${PASSWORD:-}" \
DEBUG="${DEBUG:-}" \
CACHE_TTL="${CACHE_TTL:-}" \
MAX_RECURSION="${MAX_RECURSION:-}" \
USER_AGENTS_JSON="${USER_AGENTS_JSON:-}" \
node /app/scripts/proxy-server.mjs &

PROXY_PID=$!

# 任一进程退出则整体退出，方便容器编排系统感知异常
trap 'kill -TERM $PROXY_PID 2>/dev/null; exit 0' TERM INT

# 前台运行 Nginx，作为容器主进程
nginx -g "daemon off;" &
NGINX_PID=$!

wait -n "$PROXY_PID" "$NGINX_PID"
EXIT_CODE=$?

kill -TERM $PROXY_PID $NGINX_PID 2>/dev/null || true
exit $EXIT_CODE
