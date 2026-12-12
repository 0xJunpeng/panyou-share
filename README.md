# 盘友圈 · 网盘资源分享社区

一个面向网盘资源分享的社区站点：资源发布与审核、积分兑换提取码、求片求助、站务公告、互动通知、网站分享，以及同片多链接自动合并。前后端一体化 Docker Compose 部署，开箱即用。

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | React 18 · Vite · Tailwind CSS · Phosphor Icons |
| 后端 | Rust · Axum 0.8 · SQLx 0.8（动态查询） |
| 数据库 | PostgreSQL 16（`pg_trgm` / `pgcrypto`） |
| 部署 | Docker Compose · nginx · 多阶段构建 |
| 认证 | JWT 短时效访问令牌 + 服务端刷新令牌 · RBAC · 分项权限 |

## 功能一览

- **资源库**：影视 / 剧集 / 综艺 / 动漫 / 音乐 / 电子书 / 软件分类，多网盘链接、提取码、秒传链接，富文本简介与插图
- **积分体系**：签到、发布过审、回答被采纳得积分；按分类固定价格兑换提取码，VIP 免积分；账本不可篡改
- **同片合并**：同一部影视由多人上传时自动合并为一个资源，逐条显示链接上传者，**兑换一次解锁全部链接**（P17）
- **网站分享**：分类 / 标签 / 富文本图文简介，独立详情页，网址选填（P14–P16）
- **互动**：评论 / 回复 / 求片应答 / 采纳 / 点赞，定向通知与未读铃铛
- **管理后台**：用户 / 资源 / 请求 / 举报 / VIP 授予 / 审计日志 / 站点设置 / 分项权限
- **邮箱验证与人机验证**：开发模式验证码落 outbox 并随接口返回；生产模式强制 SMTP

完整设计与接口契约见 [`docs/backend-design.md`](docs/backend-design.md)。

## 快速开始

### 方式一：Docker Compose（推荐）

前置条件：Docker 20.10+ 与 Docker Compose v2。

```bash
# 1. 构建镜像（后端 + 前端）并启动全部服务
docker compose build
docker compose up -d

# 2. 浏览器打开（前端在容器内完成构建，宿主机不需要 Node 环境）
open http://localhost:8080
```

前端构建在 `web` 镜像内完成：`node:20-alpine` 阶段执行 `npm ci && npm run build`，最终镜像只保留 `nginx` 与编译后的 `dist`，源码、`node_modules` 与 npm 缓存均不进入运行镜像（也无需挂载宿主机 `dist`）。数据库迁移由 `sqlx::migrate!` 在 API 启动时自动执行（迁移文件只增不改）；`db` 健康检查通过后 `api` 才会启动。

### 方式二：本地开发

```bash
# 前端
cd react-app
npm ci
npm run dev          # Vite 开发服务器，默认 5173

# 后端（需要本机 PostgreSQL，连接串见 .env.example）
cd server
cargo run            # 监听 3001
```

## 前端构建

生产 / Compose 模式下无需手动构建，`docker compose build` 会在容器内完成，并只把 `dist` 拷入 nginx 镜像。

仅在本地开发或调试构建产物时才需要：

```bash
cd react-app
npm ci
npm run build        # 产物写入 react-app/dist（仓库不跟踪该目录）
npm run preview      # 本地预览构建结果
```

## 端口与容器

| 服务 | 容器 | 端口 | 说明 |
|---|---|---|---|
| Web | `panyou-web` | `8080` | nginx，反代 `/api` 到后端 |
| API | `panyou-api` | `127.0.0.1:3002` | 宿主机调试口，容器内为 3001 |
| DB | `panyou-db` | `127.0.0.1:5433` | PostgreSQL 16 |

健康检查：`curl http://localhost:3002/health`

## 配置

无需 `.env` 即可启动：所有变量都内置了开发默认值（见 [`docker-compose.yml`](docker-compose.yml)）。要覆盖时复制模板并修改：

```bash
cp .env.example .env
```

主要配置项：

- **数据库**：`POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB`，以及迁移角色 `PG_MIGRATOR_*` 与应用角色 `PG_APP_*`
- **安全**：`JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` / `SECRET_ENC_KEY`（提取码与链接加密密钥）
- **邮件**：`SMTP_HOST` 等；未配置则进入开发模式（验证码写入 `server/outbox/` 并随接口返回 `devCode`）
- **元数据**：`DOUBAN_PROVIDER`（`builtin` / `custom` / `mobile`）；生产模式禁止 `mobile`
- **首管账号**：`BOOTSTRAP_KEEPER_NAME` / `BOOTSTRAP_KEEPER_PASSWORD`，留空则自动生成随机账号并强制首登改密

> **生产部署必做**：设置 `APP_ENV=production`，替换全部 `CHANGE_ME` 密钥，配置 `SMTP_HOST`，并为数据库三个角色设置各自独立的随机强密码。生产模式启动时校验配置，缺失会快速失败。

## 常用命令

```bash
docker compose ps                    # 查看服务状态
docker compose logs -f api           # 跟踪后端日志
docker compose restart api           # 重启后端
docker compose down                  # 停止（保留数据卷）
docker compose down -v               # 停止并清空数据库 / 上传文件（危险）

# 数据库直连
docker exec -it panyou-db psql -U <POSTGRES_USER> -d panyou_share
```

## 目录结构

```
.
├── docker-compose.yml          # 编排（db / api / web）
├── docker/                     # nginx 反代、PostgreSQL 角色初始化
├── docs/backend-design.md      # 详细设计：DDL、API 契约、权限矩阵、验收记录
├── server/
│   ├── migrations/             # 0001…0020 增量迁移
│   ├── src/routes/             # HTTP 控制器（资源、兑换、互动、管理…）
│   ├── src/models.rs           # 数据模型与 DTO
│   ├── Dockerfile
│   └── tests/                  # 集成测试
├── react-app/
│   ├── src/pages/              # 页面组件
│   ├── src/components/         # 通用组件
│   ├── src/api/                # API 客户端（401 自动刷新重试）
│   ├── public/assets/img/      # 静态图片
│   ├── Dockerfile              # 多阶段构建：node 编译 → nginx 仅保留 dist
│   └── dist/                   # 本地构建产物（不入库；容器内重新生成）
├── .dockerignore               # web 构建上下文：只放行 react-app/ 与 nginx 配置
└── .env.example                # 全量配置模板（仅占位值）
```

## 安全说明

- `.env`、构建产物、依赖目录、编译目标均已加入 `.gitignore`，不会入库
- 提取码与分享链接使用 AES-GCM 加密存储，仅在兑换成功后下发明文
- 富文本统一做白名单清洗，禁止脚本与危险属性；图片前端压缩后随正文保存
- 积分变动只走 `change_points` 唯一入口；账本 / 授予 / 审计表撤销 UPDATE/DELETE 权限
- 上传文件按文件头嗅探格式、服务端生成文件名，防路径穿越

演示环境的默认凭据仅用于本地开发，生产环境务必全部替换。详见设计文档第 12 章「安全设计清单」。

## 许可证

私有项目，仅供内部使用。
