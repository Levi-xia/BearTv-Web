## ---------- 构建阶段：安装依赖并打包前端 ----------
FROM node:20-alpine AS builder

WORKDIR /app

# 单独拷贝依赖清单，最大化利用 layer 缓存
COPY package.json package-lock.json* ./
RUN npm ci

COPY . .

# PASSWORD 可在构建时通过 --build-arg PASSWORD=xxx 传入，
# 用于把哈希写进 dist/index.html；不传则表示不启用密码校验。
ARG PASSWORD=""
ENV PASSWORD=${PASSWORD}
RUN npm run build:server

## ---------- 运行阶段：Nginx + Node 代理 ----------
FROM nginx:1.27-alpine

# 安装 Node 运行时，用于跑代理服务
RUN apk add --no-cache nodejs

WORKDIR /app

# 代理服务及其依赖（scripts/proxy-server.mjs 通过相对路径引用 ../dev/proxyCore.mjs）
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/dev ./dev
COPY --from=builder /app/package.json ./package.json

# 前端静态资源
COPY --from=builder /app/dist /usr/share/nginx/html

# Nginx 站点配置
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf

# 启动脚本：同时拉起 Nginx（前台）与 Node 代理（后台）
COPY docker/docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

# 代理服务默认监听地址/端口，与 nginx.conf 中的 proxy_pass 保持一致
ENV PROXY_HOST=127.0.0.1
ENV PROXY_PORT=3000
# 运行时密码需与构建时一致，否则鉴权哈希不匹配；可在 docker run -e PASSWORD=xxx 覆盖
ENV PASSWORD=""

EXPOSE 80

ENTRYPOINT ["/docker-entrypoint.sh"]
