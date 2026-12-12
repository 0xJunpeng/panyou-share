# syntax=docker/dockerfile:1
# 构建提速：cargo registry 与 target 目录用 BuildKit 缓存挂载持久化，
# 依赖只在首次编译；之后改业务代码只需重编译应用层（约 1–2 分钟）。
FROM rust:1.100-slim-bookworm AS builder
WORKDIR /app
ENV SQLX_OFFLINE=true
COPY Cargo.toml Cargo.lock ./
COPY migrations ./migrations
COPY src ./src
RUN --mount=type=cache,target=/app/target \
    --mount=type=cache,target=/usr/local/cargo/registry \
    cargo build --release --bin panyou-server --bin seed \
    && cp target/release/panyou-server target/release/seed /usr/local/bin/

FROM debian:bookworm-slim
WORKDIR /app
COPY --from=builder /usr/local/bin/panyou-server /app/panyou-server
COPY --from=builder /usr/local/bin/seed /app/seed
# 迁移已由 sqlx::migrate! 编译进二进制，无需额外文件。
# 运行态不执行 apt-get：容器内只连内网 PostgreSQL，不需要 CA 证书 / 出站 HTTPS，
# 这样镜像构建不依赖 deb.debian.org（避免宿主静态代理在容器内不可达导致失败）。
# 开发模式的邮件 outbox 目录 + 本地上传目录（头像），预建并授权给非 root 运行用户。
# 注意：uploads 用命名卷挂载，首次创建命名卷时 Docker 会继承镜像里该目录的属主，
# 因此必须在这里 chown，否则容器内 10001 无法写入。
RUN mkdir -p /app/outbox /app/uploads/avatars && chown -R 10001:10001 /app/outbox /app/uploads
# 直接用数值 UID/GID，无需 useradd。
USER 10001:10001
EXPOSE 3001
CMD ["/app/panyou-server"]
