# syntax=docker/dockerfile:1
# P18 前端在容器内构建：builder 阶段产出 dist，运行阶段只保留 nginx + 静态文件。
# 构建上下文是项目根（见 docker-compose.yml），因此路径都带 react-app/ 前缀。
FROM node:20-alpine AS builder
WORKDIR /app

# 先只拷依赖清单，利用层缓存：源码变动时不重复 npm ci
COPY react-app/package.json react-app/package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY react-app/ ./
RUN npm run build \
    # 构建完清掉依赖与 npm 缓存；中间层不会进入最终镜像
    && rm -rf node_modules /root/.npm /app/.cache

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
