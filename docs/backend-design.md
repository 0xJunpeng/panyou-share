# 盘友圈 · 后端详细设计文档 v2.11（已实现）

- 状态：**已实现**（2026-11-28 完成 P1–P8；同日追加 P9 零配置编排 / 邮箱验证码注册 / 人机验证；2026-11-30 追加 P10 影视元数据填充；2026-12-01 追加 P11 互动通知 / 评论点赞 / 网盘筛选扩展、P12 本地上传头像、P13 下线下载量口径、P14 网站分享模块、P15 网站分享富文本与详情页、P16 网站分享网址改为选填、P17 同一部影视多人上传自动合并与链接上传者、P18 前端容器内构建、P19 网站分享写作页（知乎专栏风格）、P20 编辑器全套工具栏与 MD 输入/草稿备份、P21 网站分享正文取消字数上限、P22 导入 md 大文件解除体积限制。本机实测 API 端到端 23/23 + 20/20、浏览器 22/22 + 18/18 通过，P11/P12/P13/P14/P15/P16/P17 另做接口级回归见 9.4.2 / 9.4.4 / 9.4.5 / 9.4.6 / 9.4.7）
- 日期：2026-11-28
- 适用对象：`react-app/` 前端（含新增管理界面）+ 新增 `server/` Rust 后端 + PostgreSQL 16
- 本文目标：评审通过后可直接照此实现，无需再做架构级决策

---

## 0.5 实施结果与偏离说明（v2.0 评审后补记）

### 已落地
- `server/`：Axum 0.8 + SQLx 0.8 + Tokio 单 crate 分层，17 张表迁移、AES-256-GCM 提取码、argon2id、JWT 双令牌、行锁兑换事务、签到幂等、VIP 五种授予模式、Append-only 流水/审计、6 类可检索管理接口。
- `react-app/`：新增 `api/` 客户端（401 自动 refresh）、登录/注册/改密页、`/admin/*` 七个页面、通用 `AdminTable`（防抖检索 / 筛选 / 排序 / 分页 / 手机卡片化 / URL 同步）、`VipGrantDialog`（实时到期预览）。
- 编排：`docker-compose.yml`（db / api / web）**所有变量内置默认值，无 `.env` 也能 `docker compose up -d`**（数据库默认密码 `<本地数据库口令>`）、`docker/postgres/init-roles.sh`、`docker/nginx/default.conf`、`server/Dockerfile`、`.env.example`。
- 安全：前端 `data.js` 与 `store.jsx` 已彻底移除明文提取码与本地积分；首个管理员为 `keeper_dev2026`（本地演示），生产为随机 `keeper_<随机>` + 强制改密。数据库角色名带随机后缀，禁用 admin/root/postgres/sa 等默认名。
- **P9 增量**：`docker-compose.yml` 全量 `${VAR:-默认值}`；迁移 `0003_email_captcha.sql`（2 张表 + users 邮箱列）；`server/src/captcha.rs` 内置点阵 SVG 人机验证；`server/src/mailer.rs` 支持 lettre SMTP 与零配置开发模式；注册改为「人机验证 → 邮箱验证码 → 建号」，登录支持邮箱；前端 `Login.jsx` 注册页接入全部新流程。详见 6.5 节。
- **P10 增量（2026-11-30）**：`server/src/metadata.rs` + `server/src/routes/metadata.rs` 实现三级可插拔影视元数据源（builtin / mobile / custom）与图片代理；`reqwest` 仅在非 builtin 时发起外部请求；`Publish.jsx` 按分类白名单条件渲染「豆瓣信息填充」面板并修正发布字段映射。详见 9.4.1 节。数据源思路参考 [wulintang/douban-api](https://github.com/wulintang/douban-api)。
- **P11 增量（2026-12-01）**：站务公告详情页 + 定向互动通知（评论 / 回复 / 求贴回复 / 采纳 / **点赞**）+ 评论点赞与软删除 + 资源库网盘筛选扩展到 11 家并支持多值。新增迁移 `0013_interaction_notifications.sql`、`0014_comment_likes.sql`、`0015_like_notifications.sql`。详见 9.4.2 节。
- **P12 增量（2026-12-01）**：头像改为**本地上传**——`routes/uploads.rs` 提供 `POST/DELETE /me/avatar` 与公开读取 `GET /uploads/avatars/{file}`；前端 `avatarFileToDataUrl()` 居中裁方压到 256×256，`Profile.jsx` 去掉 URL 输入框改选图；文件落 `UPLOAD_DIR`（容器命名卷 `uploads`）。详见 9.4.4 节。
- **P13 增量（2026-12-01）**：**下线「下载量」全部口径**——下载发生在第三方网盘，本站只能给出跳转链接，拿不到真实次数，展示与按下载排序都会误导用户与作者。迁移 `0016_drop_resource_downloads.sql` 删除 `resources.downloads` 与 `idx_res_downloads`；`RES_COLUMNS` / `ResourceDto` / `/me/resources` / `/stats` / 排序白名单同步移除字段；前端改为展示可观测的**点击量**与**兑换数**。详见 9.4.5 节。
- **P14 增量（2026-12-02）**：新增**网站分享**模块——`site_links` 表 + `routes/links.rs`（列表 / 详情 / 发布 / 编辑 / 软删除 / 点击计数 / 分类配置 / 我的分享）；分类、图标、配色全走服务端白名单；URL 规范化去重；`/links` 页面 + 导航 + 首页入口。详见 9.4.6 节。
- **P15 增量（2026-12-02）**：网站分享简介升级为**富文本**（知乎式图文）——迁移 `0018` 把 `description` 放宽为 `TEXT`；复用 `html_util::sanitize_html` 白名单清洗与 `plain_text` 摘要；前端用现成 `RichTextEditor`（加粗/斜体/下划线/列表/插图）并新增 `/links/:id` 详情页渲染完整图文。详见 9.4.6 节末尾。
- **P16 增量（2026-12-02）**：**网址改为非必需**——迁移 `0019` 去掉 `site_links.url` 的 `NOT NULL`；`LinkReq.url` 改 `Option<String>`，留空存 `NULL`，填了仍走 `normalize_url` 严格校验；新增「网址与正文至少有一项」的兜底校验，防止只剩标题的空壳分享。前端标签改为「网址（选填）」并去掉 `required` 与提交拦截，卡片/详情/首页对空网址分别显示「图文介绍」「看介绍」而不渲染访问按钮。详见 9.4.6 节。
- **P17 增量（2026-12-11）**：**同一部影视多人上传自动合并**——迁移 `0020` 给 `resources` 加 `match_key`（豆瓣 ID 优先、规范化标题兜底，仅影视四类写入）、给 `resource_links` 加 `uploader_id`；第二位网友发布同一部片时不再新建资源，只把链接挂到已有资源并记为贡献者；详情页逐条显示「由 @谁 上传」，一次兑换下发该资源**全部**链接（含他人贡献），刷新页面后仍保留。详见 9.4.7 节。
- **P19 增量（2026-12-12）**：网站分享写作页改为**知乎专栏写作风格**——新增独立路由 `/links/write`（`LinkWrite.jsx`），列表页「分享网站」与详情页「编辑」都跳这里；顶部 sticky 发布栏（标题 / 字数 / ⌘+Enter 发布）、中间白纸式大标题 + 富文本正文、右侧「文章设置」面板（分类、选填网址、标签、图标、配色、卡片预览）与写作贴士；`RichTextEditor` 增加 `writing` 模式（无粗边框、轻量工具条、正文 15px/1.9 行高）。后端接口与 DTO 不变，编辑按 `?edit=id` 回填同一套字段。

- **P21 增量（2026-12-13）**：**网站分享正文取消字数上限**——移除 `routes/links.rs` 中「清洗后纯文本 ≤5000 字」校验，前端 `LinkWrite.jsx` 不再显示「正文最多 5000 字」但保留实时字数统计。
- **P22 增量（2026-12-17）**：**导入 md 等大文件不再被截断**——排查发现导入链路上还有四道叠加限制：前端 `RichTextEditor` 导入文件 ≤2 MB、Axum 全局 `RequestBodyLimitLayer` ≤4 MB、nginx `client_max_body_size 6m`、后端 `desc` 原文 ≤800 KB。统一放宽并对齐为：前端导入 ≤20 MB、Axum ≤24 MB、nginx ≤25 MB、后端 `desc` ≤20 MB；XSS 白名单清洗不变。**关键坑**：axum 0.8 的 `Json` extractor 自带 `DefaultBodyLimit` 默认 2 MB，只改 `RequestBodyLimitLayer` 无效——必须显式 `.layer(DefaultBodyLimit::max(24MB))` 覆盖，否则 2 MB 以上请求直接 413「Failed to buffer the request body」。

### 与设计文档的技术性偏离（均为等价或更稳的实现选择）
| 设计 | 实际 | 原因 |
|---|---|---|
| `sqlx::query!` 编译期校验 + `.sqlx/` + `SQLX_OFFLINE` | 动态 `query_as` / `QueryBuilder`，无需 `.sqlx/` | 动态检索条件多；运行时 API 免去构建期连库，Docker 构建更简单。编译期 SQL 校验的收益以「排序白名单 + 全部参数 `push_bind`」补偿 |
| `NUMERIC(2,1)` rating | `REAL` | 避免 bigdecimal 依赖与 numeric/float 绑定转换 |
| `validator` / `utoipa` / OpenAPI → `types.ts` | 手写字段校验；接口契约以本文 + `api/*.js` 为准 | 未引入 utoipa 派生；**OpenAPI 3.0 与自动生成的 `types.ts` 本期未产出**，属已知欠项 |
| `governor` 限流 | 自写按 IP+路径的固定窗口内存限流 | 单实例足够，减少泛型复杂度 |
| 可逆迁移 `.up.sql` / `.down.sql` | 单向编号 `.sql` | `sqlx::migrate!` 编译期嵌入，启动即用 |
| 用户名 NFKC 归一化 | 大小写折叠 + 字符集白名单 + 黑名单 | 不引入 unicode-normalization；常见绕过已覆盖 |
| 展示数据全部来自 API | 保留静态展示数据（不含提取码），业务状态全走 API | 保证前台 8 个页面零改动、后端未启动时仍可浏览；兑换/收藏/签到等一律服务端结算 |

### 本机验证
- `cargo check --all-targets` 零错误零警告；`npm run build` 通过。
- PostgreSQL 16 容器内超级用户为 `panyou_yang_admin`，另两个带随机后缀的 `panyou_migrator_*` / `panyou_app_*` 角色；应用角色无 DDL 权限，流水/授予/审计表已 REVOKE UPDATE/DELETE；不存在 `postgres` / `admin` / `root` 等独立默认账号。
- API 用例：黑名单、越权 403、响应不含提取码、签到幂等 409、积分不足 402（含 shortfall）、兑换事务并发幂等、VIP 授予/续期/过期时间 422、VIP 免积分、审计与管理检索全部通过。
- 浏览器：管理员登录 → 仪表盘 → 用户检索（URL 同步）→ VIP 弹窗预览 → 6 个管理页；390 / 1440 断点无横向溢出，无 JS 报错。
- **P9 验证**：`cargo test --lib` 5/5；`docker compose --env-file /tmp/empty.env config` 校验零 `.env` 默认值生效；`0003_email_captcha` 迁移应用成功（3 条迁移）；API 20/20（图形无 `<text>`、错误人机答案拒绝、发码、挑战不可复用、冷却、错误/缺失验证码、保留名、注册成功 `emailVerified=true`、验证码一次性、已注册邮箱 409、邮箱登录、旧流程未受影响）；浏览器 18/18（图形渲染 / 发送 / 自动填入 / 注册跳转 / 390 与 1440 无溢出 / 无 JS 错误）；数据库 `verification_codes` 中 0 条明文 6 位码，`captcha_challenges` 3 条全部已消费。
- 人机验证与邮箱验证码均在 `/auth/*` 限流范围内（默认 30 次/分钟/IP/路径），叠加一次性挑战与邮箱冷却。

### 交付与启动方式
- **本机开发模式（已完整实测）**：`docker compose up -d db` 起 PostgreSQL（`127.0.0.1:5433`）→ `cd server && ./target/debug/panyou-server`（API `3001`，启动即跑迁移与 seed）→ `cd react-app && npx vite preview --port 5184`（`vite.config.js` 把 `/api` 代理到 `3001`）。前端 `npm run dev` / `npm run build` 均可用。
- **容器一键模式（推荐，零配置）**：直接 `docker compose build api && docker compose up -d`，**不需要 `.env`**，所有变量（含数据库默认密码 `<本地数据库口令>`）已内置在 compose 中 → 前端 `http://localhost:8080`，`web`(nginx) 反代 `/api` 到 `api:3001`，API 调试口 `127.0.0.1:3002`（刻意避开本机 `cargo run` 占用的 3001）。注册页在默认开发模式下会直接显示验证码，无需 SMTP 即可走通完整流程。
- **容器环境变量隔离**：compose 里 `DOUBAN_PROVIDER` 等使用**独立变量名** `DOUBAN_PROVIDER_CONTAINER` / `DOUBAN_API_BASE_CONTAINER` / `DOUBAN_API_KEY_CONTAINER`，默认 `builtin`。因为 Compose 会自动读取项目根目录 `.env` 做变量插值，若共用同名变量，本机开发用的 `DOUBAN_PROVIDER=mobile` 会污染容器配置（生产模式还会因此拒绝启动）。本机 `cargo run` 仍直接读 `.env` 的 `DOUBAN_PROVIDER`。
- **Docker 国内镜像源**：本机 Docker Hub 拉取间歇性 `DeadlineExceeded` / `Bad Gateway`。已在 `~/.docker/daemon.json` 配置 4 个实测可用的 `registry-mirrors`（`docker.m.daocloud.io` / `docker.1ms.run` / `docker.1panel.live` / `docker.xuanyuan.me`），重启 Docker Desktop 后 `docker info` 可见；此前反复超时的 `debian:bookworm-slim`、`node:20-alpine` 均已拉取成功。镜像源属**本机环境配置**，不在项目仓库内；新机器部署需自行配置或确保 Docker Hub 可达。
- 本地演示账号：管理员 `keeper_dev2026` / `<本地演示口令>`；演示用户统一密码 `<本地演示口令>`。`.env` 仅供本机，生产须换随机值（`APP_ENV=production` 时 `CHANGE_ME` 与**缺少 `SMTP_HOST`** 都会拒绝启动）。
- **数据库凭据（按用户指定）**：`.env` 中三个 PG 角色密码统一为 `<本地数据库口令>`；超级用户默认名为 `panyou_yang_admin`，另两个角色为 `panyou_migrator_d31664643a` / `panyou_app_aa7101f423`（项目前缀 + 随机后缀）。改超级用户名后须重建 `pgdata` 卷（`docker compose down -v && docker compose up -d`），因为 PG 镜像仅在卷为空时读取 `POSTGRES_USER`；重建前已用 `pg_dump` 备份到 `backup/panyou_share_before_owner_rename.sql`，演示数据由 seed 自动恢复。生产环境请为三个角色分别设置独立随机密码。
- 收尾清理：`react-app/src/pages/Publish.jsx` 的提取码输入框 placeholder 中的示例明文码已移除，改为中性说明并标注「提交后会加密存储」；全站源码不再含任何明文提取码线索（运行时仅由 `/resources/{id}/redeem` 成功后下发）。
- **环境限制（非代码缺陷）**：本机 Docker Desktop 配置了静态 HTTP 代理（构建容器内表现为 `127.0.0.1:1082` 不可达，daemon 侧为 `http.docker.internal:3128`），导致 Docker Hub 拉取与 `apt-get` 偶发 `DeadlineExceeded` / 500。为此运行态 Dockerfile 已去掉 `apt-get`（见第 11 章）；本机 `cargo build --release --bin panyou-server --bin seed` 已实测通过（1m30s，零错误），证明 Dockerfile 的编译步骤本身无误。若镜像构建仍因网络失败，直接使用上面的「本机开发模式」即可，功能与验证结果完全一致；或在 Docker Desktop 配置可达的镜像加速后重试 `docker compose build api`。

---

## 0. 版本变更（v1.0 → v2.0）

| 项 | v1.0 | v2.0（本版） |
|---|---|---|
| 后端语言 | Node.js + TypeScript | **Rust**（edition 2021，stable） |
| Web 框架 | Fastify | **Axum 0.8**（tokio 生态） |
| 数据访问 | Prisma ORM | **SQLx 0.8**（SQL-first，编译期校验） |
| 校验 | Zod | **serde + validator + utoipa** |
| 管理后台 UI | 明确划到「本期不做」 | **纳入本期**，且必须支持检索 |
| VIP | 套餐展示 + 手动开通 | **完整到期模型**：授予/续期/指定到期日/永久/撤销 + 授予流水 |
| 角色 | USER / MODERATOR / KEEPER | **USER / MODERATOR / ADMIN**，ADMIN 拥有全量管理权 |
| 前后端类型契约 | TS 类型直接共享 | **OpenAPI 3.0 → 生成 TS 类型**（utoipa → openapi-typescript） |

> 说明：账号命名规则（禁用 admin/root 等默认名）、`panyou_*` 数据库账号分层、开放注册登录三项决策沿用不变。

---

## 1. 决策记录

| 编号 | 决策 | 结论 | 来源 |
|---|---|---|---|
| D1 | 后端语言 | Rust stable | 用户指定 |
| D2 | Web 框架 | Axum 0.8 + tokio 1 | 评审推荐 |
| D3 | 数据访问 | SQLx 0.8（Postgres, rustls, migrate）+ `.sqlx` 离线缓存 | 评审推荐 |
| D4 | 数据库 | PostgreSQL 16 | 用户指定 pgsql |
| D5 | 账号体系 | 开放注册 + 登录（JWT 双令牌） | 用户确认 |
| D6 | 数据库账号命名 | `panyou_*` 分层，禁用 admin/root 等默认名 | 用户确认 |
| D7 | 推进方式 | 先出详细设计文档，评审后再编码 | 用户确认 |
| D8 | 管理员 | 系统必须有管理员账号；ADMIN 可管理全部用户/资源/帖子、开通 VIP、设置到期时间 | 用户指定 |
| D9 | 管理界面 | React 新增 `/admin/*`，所有列表必须可检索（关键词 + 筛选 + 排序 + 分页） | 用户指定 |
| D10 | 交付物 | 设计文档以 Markdown 输出 | 用户指定 |

---

## 2. 目标与边界

### 2.1 后端化要解决的问题

1. **提取码明文泄漏**：`react-app/src/data.js` 中 `code: 'a8k2'`、`'gv7m'`、`'k9wx'` 等直接写在前端源码，打开 DevTools 即可拿到全部资源，积分兑换形同虚设。
2. **积分可任意篡改**：`store.jsx` 把积分、签到、VIP、收藏存在 `localStorage`，用户改一个数字即可无限兑换。
3. **无账号体系**：单一本地用户，无法多人分享、审核、追责，换设备数据丢失。
4. **无审计**：兑换、加分、审核、VIP 授予没有留痕。

### 2.2 本期目标

- 提取码只在服务端加密存储，仅兑换成功后下发一次
- 积分、签到、兑换由数据库事务保证，前端不可信
- 开放注册登录；**管理员可管理全部用户 / 资源 / 帖子 / 回答 / 举报**
- **管理员可为任意用户开通 VIP，支持指定时长、绝对到期时间、永久、续期、撤销，并可查询授予流水**
- **React 管理界面**：用户、资源、帖子、举报、VIP 授予、审计日志六个列表均可检索
- 资源发布进审核队列，审核通过才可见、才加分
- Docker Compose 一键启动

### 2.3 本期不做

- 真实支付网关（VIP 由管理员手动授予；套餐表仅作时长预设与展示）
- 网盘链接存活自动检测
- 对象存储 / 图片上传（沿用 `public/assets/img/` 静态资源，库里只存 URL）
- 邮件 / 短信验证码
- 中文分词（本期 `ILIKE` + `pg_trgm` GIN 索引）
- 管理员自助修改自己的角色（防止权限逃逸，见 12.4）

---

## 3. 技术栈与选型理由（Rust）

### 3.1 依赖清单

| 用途 | crate | 说明 |
|---|---|---|
| 异步运行时 | `tokio` 1（full） | Axum / SQLx 共同基座 |
| Web 框架 | `axum` 0.8 | 类型安全 extractor、tower 中间件生态、无宏魔法 |
| HTTP 中间件 | `tower` / `tower-http` | CORS、trace、请求体限制、压缩、超时 |
| 数据库 | `sqlx` 0.8（postgres / runtime-tokio / tls-rustls / uuid / chrono / json / migrate） | 异步、SQL-first、`query!` 编译期校验 |
| 序列化 | `serde` / `serde_json` | 请求响应 DTO |
| 校验 | `validator` 0.18 | 字段级约束（长度、范围、邮箱） |
| OpenAPI | `utoipa` + `utoipa-swagger-ui` | 生成 OpenAPI 3.0，前端据此生成 TS 类型 |
| 认证 | `jsonwebtoken` 9 + `argon2` 0.5 | JWT 双令牌；argon2id 密码哈希 |
| 加密 | `aes-gcm` 0.10 + `rand` | 提取码 AES-256-GCM |
| 错误处理 | `thiserror` + `anyhow` | 领域错误 / 应用层错误 |
| 日志 | `tracing` + `tracing-subscriber` | 结构化日志 + 脱敏拦截 |
| 配置 | `dotenvy` + 自定义 `Env` 结构 | 启动 fail-fast |
| 限流 | `governor` | 登录 / 注册 / 兑换 / 签到接口 |
| 时间 / ID | `chrono` 0.4 / `uuid` 1(v7) | UUIDv7 有序，索引友好 |
| 测试 | `#[tokio::test]` + `sqlx::test` + `tower::ServiceExt::oneshot` | 测试自带事务回滚 |

### 3.2 为什么 Axum + SQLx（而不是 ORM）

- 积分兑换必须写 `SELECT ... FOR UPDATE` + 事务 + 唯一约束兜底，**原生 SQL 表达最直接**，ORM 反而遮住关键语义。
- 管理界面有大量「关键词 + 多条件筛选 + 排序 + 分页」的动态查询，SQLx `QueryBuilder` 可安全参数化拼接，比 ORM 的动态条件 API 更可控。
- `sqlx::query!` 在**编译期**用真实 schema 校验 SQL（列名、类型、可空性），这是 Rust 相对 Node/Java 的实质优势；通过 `cargo sqlx prepare` 生成 `.sqlx/` 离线元数据，Docker 构建用 `SQLX_OFFLINE=true`，无需构建期连库。
- 取舍：编译期校验要求 schema 与代码同步，迁移后必须重跑 `cargo sqlx prepare`；纳入 CI 检查（见 14.2）。

### 3.3 换 Rust 后的代价与缓解（诚实记录）

| 代价 | 缓解措施 |
|---|---|
| 前后端无法直接共享 TS 类型 | `utoipa` 生成 OpenAPI 3.0 → `openapi-typescript` 生成 `src/api/types.ts`，CI 中校验产物无 diff |
| 所有权/生命周期带来开发摩擦 | 单 crate 分层，DTO 全用 owned `String`/`Uuid`，仓储层统一返回 `Row` 结构体，禁止在 handler 里持有引用跨 await |
| 编译较慢 | `cargo-chef` 缓存依赖层；Docker 多阶段构建；开发用 `cargo watch` |
| 动态检索 SQL 拼接易错 | 统一 `SearchParams` + `SortField` 白名单枚举，禁止把用户输入拼进 SQL 文本（仅 `push_bind` 传值） |

### 3.4 与 Java / Rust 对比的结论（本题答复归档）

排除「本机已有环境」后，Node 相对 Java 的优势是秒级冷启动、样板代码少、JSON 原生、运行时轻量；相对 Rust 的优势是开发效率与业务轮子成熟度。**但本项目选择 Rust，是因为数据一致性与编译期 SQL 校验的价值高于迭代速度**——本站正确性风险集中在数据层（重复签到、并发重复扣费、余额为负、VIP 到期判断），`UNIQUE` 约束 + 事务行锁 + 编译期 SQL 校验比语言层的动态性更重要。Rust 在内存安全、无 GC、单二进制镜像上另有收益；代价是开发周期更长，已在上表给出缓解方案。

---

## 4. 角色与权限矩阵（重点）

### 4.1 角色定义

| 角色 | 枚举值 | 说明 | 来源 |
|---|---|---|---|
| 普通用户 | `USER` | 注册默认 | 开放注册 |
| 内容审核员 | `MODERATOR` | 只管内容与举报 | ADMIN 提升 |
| 管理员 | `ADMIN` | **全量管理权** | seed 创建首个，之后由 ADMIN 提升 |

> **重要区分**：用户要求「系统要有管理员用户」，指的是**角色 `ADMIN`**，不是账号名叫 `admin`。管理员账号的登录名仍使用 `keeper_<随机后缀>` 等非默认名（见 6.1），严禁创建 `admin` / `root` / `administrator` 等账号。角色枚举值叫 `ADMIN` 属于权限标识，与登录用户名无关。

### 4.2 权限矩阵

| 能力 | USER | MODERATOR | ADMIN |
|---|:---:|:---:|:---:|
| 浏览资源、搜索、签到、兑换、收藏 | ✓ | ✓ | ✓ |
| 发布资源、发求助、回答、举报 | ✓ | ✓ | ✓ |
| 评论 / 回复（受 `can_comment` 分项权限控制）、点赞评论 | ✓ | ✓ | ✓ |
| 浏览 / 搜索网站分享 | ✓ | ✓ | ✓ |
| 发布网站（受 `can_publish` 分项权限控制）、编辑或下架自己的分享 | ✓ | ✓ | ✓ |
| 编辑 / 下架任意网站分享（软删除） | ✗ | ✓ | ✓ |
| 删除自己发布的资源、帖子、评论 | ✓ | ✓ | ✓ |
| 审核资源（通过/驳回）、处理举报 | ✗ | ✓ | ✓ |
| 检索 / 编辑 / 下架 / 恢复任意资源与帖子 | ✗ | ✓ | ✓ |
| 删除任意资源、帖子、回答、评论（软删除） | ✗ | ✓ | ✓ |
| **检索用户、查看用户详情** | ✗ | ✗ | ✓ |
| **编辑用户资料、调整积分、封禁/解封** | ✗ | ✗ | ✓ |
| **开通 / 续期 / 撤销 VIP，设置到期时间** | ✗ | ✗ | ✓ |
| **提升 / 降级用户角色** | ✗ | ✗ | ✓ |
| **查看 VIP 授予流水、审计日志** | ✗ | ✗ | ✓ |
| 查看站点统计仪表盘 | ✗ | 部分 | ✓ |

所有 `/api/v1/admin/*` 路由统一挂 `require_role(Role::Admin)` 中间件；MODERATOR 的审核能力走 `/api/v1/moderator/*`，不复用 admin 路由，避免越权。

---

## 5. 工程目录结构

```
网盘资源分享/
├── react-app/                          # 现有前端
│   ├── public/assets/img/              # 27 张配图，保持不变
│   └── src/
│       ├── api/
│       │   ├── client.js               # fetch 封装、token 注入、401 自动 refresh
│       │   ├── types.ts                # 由 OpenAPI 自动生成（禁止手改）
│       │   ├── public.js               # 公开接口
│       │   └── admin.js                # 管理接口
│       ├── pages/
│       │   ├── (现有 8 个页面)
│       │   └── admin/                  # 新增管理界面
│       │       ├── AdminLayout.jsx     # 侧栏 + 权限守卫 + 面包屑
│       │       ├── Dashboard.jsx       # 统计卡片
│       │       ├── Users.jsx           # 用户检索表格 + VIP 授予弹窗
│       │       ├── VipGrants.jsx       # VIP 授予流水检索
│       │       ├── Resources.jsx       # 资源检索 + 审核/下架
│       │       ├── Requests.jsx        # 帖子检索 + 关闭/删除
│       │       ├── Reports.jsx         # 举报处理
│       │       └── AuditLogs.jsx       # 审计日志检索
│       ├── components/admin/
│       │   ├── AdminTable.jsx          # 通用：检索框+筛选+排序+分页+批量选择
│       │   ├── SearchBar.jsx
│       │   ├── VipGrantDialog.jsx      # 授予/续期/指定到期日/永久/撤销
│       │   ├── RoleBadge.jsx / VipBadge.jsx / StatusBadge.jsx
│       │   └── RequireAdmin.jsx
│       ├── data.js                     # 仅保留图标/配色静态配置，删除全部 code 字段
│       └── store.jsx                   # 改为调用 api/，对外方法名不变
├── server/                             # 新增 Rust 后端（单 crate 分层）
│   ├── Cargo.toml / Cargo.lock
│   ├── .sqlx/                          # cargo sqlx prepare 生成的离线元数据（入库）
│   ├── migrations/                     # sqlx migrate，按序编号 .sql
│   │   ├── 0001_init.up.sql / 0001_init.down.sql
│   │   └── 0002_seed_reference.up.sql
│   ├── src/
│   │   ├── main.rs                     # 入口
│   │   ├── app.rs                      # Router 装配、分层中间件
│   │   ├── state.rs                    # AppState { pool, env, http }
│   │   ├── env.rs                      # 环境变量校验（fail-fast）
│   │   ├── error.rs                    # AppError → IntoResponse，统一错误码
│   │   ├── middleware/
│   │   │   ├── auth.rs                 # JWT 解析、CurrentUser extractor
│   │   │   ├── require_role.rs         # require_role!(Admin)
│   │   │   ├── rate_limit.rs
│   │   │   └── audit.rs                # 敏感操作自动留痕
│   │   ├── routes/
│   │   │   ├── auth.rs / me.rs / catalog.rs
│   │   │   ├── resources.rs / requests.rs / points.rs
│   │   │   ├── moderator.rs
│   │   │   └── admin.rs                # 用户/VIP/资源/帖子/审计 管理接口
│   │   ├── domain/
│   │   │   ├── user.rs / points.rs / vip.rs
│   │   │   ├── resource.rs / request.rs
│   │   │   └── search.rs               # SearchParams / SortField 白名单 / Page<T>
│   │   ├── repo/                       # sqlx 查询层，每个模块一个文件
│   │   │   ├── users.rs / vip.rs / resources.rs / requests.rs / reports.rs / audit.rs
│   │   └── lib/
│   │       ├── crypto.rs               # aes-gcm 提取码加解密
│   │       ├── password.rs             # argon2id
│   │       ├── jwt.rs
│   │       ├── reserved.rs             # 保留用户名黑名单
│   │       └── pagination.rs
│   ├── tests/                          # 集成测试（并发兑换、签到幂等、越权）
│   ├── Dockerfile                      # cargo-chef 多阶段 → distroless
│   └── .dockerignore
├── docker/
│   ├── postgres/init-roles.sh          # 首次启动创建 panyou_* 角色与授权
│   └── nginx/default.conf              # 静态托管 + /api 反代
├── docs/backend-design.md              # 本文
├── docker-compose.yml
├── .env.example
└── .gitignore                          # 必须含 .env、target/
```

---

## 6. 账号、凭据与命名规范

### 6.1 账号分层（沿用 D6）

| 账号 | 类型 | 用途 | 权限 | 应用可用 |
|---|---|---|---|---|
| `panyou_yang_admin` | PG 超级用户 | 仅容器内初始化、建库 | ALL | **否** |
| `panyou_migrator_<随机后缀>` | PG 角色 | `sqlx migrate run` | DDL + `CREATEDB` | 否 |
| `panyou_app_<随机后缀>` | PG 角色 | API 运行时唯一连接账号 | 业务表 CRUD；无 DDL、无 SUPERUSER | **是** |
| `keeper_<随机后缀>` | 应用层账号（`role=ADMIN`） | 首个管理员 | 全量管理权 | 是（登录） |

- 库名 `panyou_share`，schema `public`；三个 PG 账号密码独立随机（本地开发统一为 `<本地数据库口令>`）。
- **超级用户 `POSTGRES_USER` 默认 `panyou_yang_admin`**（用户指定的固定自定义名，带项目+个人前缀，不是 `admin` / `root` / `postgres` 这类独立默认账号）；另两个最小权限角色名仍为「项目前缀 + 随机后缀」，如 `panyou_app_aa7101f423`，`init-roles.sh` 不为它们提供可猜测的默认值，变量缺失即拒绝初始化。
- 官方镜像 `POSTGRES_USER` 若留空会创建默认超级用户 `postgres`，**必须显式设置**。
- 禁止使用 `admin` / `root` / `postgres` / `administrator` / `sa` / `test` / `guest` 等**独立默认账号名**；带前缀的自定义名（如 `panyou_yang_admin`）不在此列。
- 本地开发（`.env`）三个角色统一使用用户指定密码 `<本地数据库口令>`；生产环境必须换成各自独立的随机强密码。
- 由于迁移脚本需要按角色名授权，实际实现采用**前缀动态匹配**：`0001_init.sql` 遍历 `pg_roles` 中 `rolname LIKE 'panyou_app%' AND rolcanlogin AND NOT rolsuper` 的角色逐个 `GRANT` / `REVOKE`，因此后缀变化无需改迁移 SQL。

### 6.2 最小权限授权

```sql
-- init-roles.sh，角色名与密码均由环境变量注入（角色名带随机后缀）
CREATE ROLE :"migrator_user" LOGIN PASSWORD :'migrator_pw' CREATEDB;
CREATE ROLE :"app_user"     LOGIN PASSWORD :'app_pw' NOSUPERUSER NOCREATEDB NOREPLICATION;
GRANT CONNECT ON DATABASE :"dbname" TO :"migrator_user", :"app_user";
GRANT USAGE, CREATE ON SCHEMA public TO :"migrator_user";
GRANT USAGE ON SCHEMA public TO :"app_user";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator_user" IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"app_user";

-- 0001_init.sql 末尾：按前缀动态匹配应用角色，逐个授权（不硬编码角色名）
DO $grants$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles
           WHERE rolname LIKE 'panyou_app%' AND rolcanlogin AND NOT rolsuper
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', r.rolname);
    EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', r.rolname);
    -- append-only 表：app 只能 SELECT + INSERT
    EXECUTE format('REVOKE UPDATE, DELETE ON point_ledger, vip_grants, audit_logs FROM %I', r.rolname);
  END LOOP;
END
$grants$;
```

### 6.3 应用层用户名校验（注册 / 管理员创建用户）

- NFKC 归一化 + 大小写折叠；`username_lower` 唯一索引
- 黑名单精确：`admin`, `root`, `postgres`, `administrator`, `sysadmin`, `superuser`, `sa`, `test`, `guest`, `operator`, `system`, `support`, `webmaster`, `moderator`, `keeper`, `null`, `undefined`
- 包含匹配：`*admin*`, `admin*`, `root*`；常见变体 `adm1n`, `r00t`, `4dmin`
- 长度 3–20，字符集 `[a-zA-Z0-9_\u4e00-\u9fa5]`，首尾不得为下划线
- 首个 `keeper_<随机>` 由 seed 生成，随机密码打印一次，`must_change_password = true`

### 6.4 `.env.example` 清单

```dotenv
POSTGRES_USER=panyou_yang_admin
POSTGRES_PASSWORD=CHANGE_ME_RANDOM_1
POSTGRES_DB=panyou_share
PG_MIGRATOR_USER=panyou_migrator_CHANGE_ME_RANDOM_SUFFIX
PG_MIGRATOR_PASSWORD=CHANGE_ME_RANDOM_2
PG_APP_USER=panyou_app_CHANGE_ME_RANDOM_SUFFIX
PG_APP_PASSWORD=CHANGE_ME_RANDOM_3

DATABASE_URL=postgresql://panyou_app_CHANGE_ME_RANDOM_SUFFIX:CHANGE_ME_RANDOM_3@db:5432/panyou_share
MIGRATE_DATABASE_URL=postgresql://panyou_migrator_CHANGE_ME_RANDOM_SUFFIX:CHANGE_ME_RANDOM_2@db:5432/panyou_share
SQLX_OFFLINE=true

APP_ENV=production
API_PORT=3001
TZ=Asia/Shanghai
CORS_ORIGINS=http://localhost:8080,http://localhost:5173,http://localhost:5181
RUST_LOG=info,sqlx=warn

JWT_ACCESS_SECRET=CHANGE_ME_RANDOM_4
JWT_REFRESH_SECRET=CHANGE_ME_RANDOM_5
JWT_ACCESS_TTL_MIN=15
JWT_REFRESH_TTL_DAYS=7
ARGON2_M_COST=19456
ARGON2_T_COST=2
ARGON2_P_COST=1

SECRET_ENC_KEY=CHANGE_ME_RANDOM_6      # 32 字节 base64
RATE_LIMIT_AUTH_MAX=10

BOOTSTRAP_KEEPER_NAME=                 # 留空则随机 keeper_xxxx
BOOTSTRAP_KEEPER_PASSWORD=
```

`env.rs` 启动时校验必填项，且生产模式下若仍为 `CHANGE_ME_*` 直接 panic 退出。

### 6.5 邮箱注册、人机验证与零配置编排（v2.1 增量）

#### 6.5.1 编排：不带 `.env` 直接 `docker compose up -d`

`docker-compose.yml` 中**所有变量都写成 `${VAR:-默认值}`**，Compose 无 `.env` 也能解析出完整配置：

- 数据库三个角色默认密码均为用户指定值 `<本地数据库口令>`；超级用户名默认 `panyou_yang_admin`，另两个角色保持 `panyou_migrator_d31664643a` / `panyou_app_aa7101f423`。
- `JWT_*` / `SECRET_ENC_KEY` / `CORS_ORIGINS` / `RATE_LIMIT_AUTH_MAX` / `BOOTSTRAP_KEEPER_*` 均有开发默认值；`APP_ENV` 默认 `development`。
- 邮件与人机验证参数全部有默认值（`SMTP_HOST` 默认为空 → 开发模式）。
- `web`(nginx) → `http://localhost:8080`；`api` 调试口 `127.0.0.1:3002`（避开本机 `cargo run` 的 3001）；`db` → `127.0.0.1:5433`。
- 覆盖方式：在项目根目录放 `.env`，或导出同名环境变量；生产环境必须 `APP_ENV=production` + 独立随机密钥 + `SMTP_HOST`。

生产模式在 `Env::from_env()` 增加一条硬约束：**未配置 `SMTP_HOST` 直接拒绝启动**，避免出现「能注册但永远收不到验证码」的线上事故。

#### 6.5.2 人机验证（内置，零外部依赖）

- `GET /auth/captcha` → `server/src/captcha.rs` 生成 **5×7 点阵 SVG**：只有 `<rect>` / `<path>`，**无 `<text>` 节点**，脚本无法从 DOM 直接读出答案；含干扰线、干扰点、逐字符随机偏移/倾斜/配色。
- 答案经 `SHA-256("panyou:v1:" + SECRET_ENC_KEY + ":" + id + ":" + answer)` 存入 `captcha_challenges`，**明文不落库**。
- 属性：120s 过期（`CAPTCHA_TTL_SEC`）、**一次性**（`consumed_at`）、最多 5 次尝试（`CAPTCHA_MAX_ATTEMPTS`）、`SELECT ... FOR UPDATE` 行锁防并发复用、过期记录惰性清理。
- 开发模式（`DEV_RETURN_CODE=true` 且非 production）额外返回 `devAnswer`，用于本地演示与自动化 E2E；**生产模式恒为 null**。
- 如要换成 Cloudflare Turnstile / hCaptcha 等第三方方案，只需替换 `consume_captcha()` 与前端组件，接口契约不变。

#### 6.5.3 邮箱验证码

- `POST /auth/email/send-code` 流程：`consume_captcha()` → 邮箱格式校验 → 已注册检查（409）→ 60s 冷却 → 生成 6 位数字码 → `verification_codes` 写 `code_hash`（pepper + id + email + 明文码的 SHA-256，**明文不落库**）→ 发送 → 审计 `EMAIL_CODE_SENT`。
- 发送通道 `server/src/mailer.rs`：
  - 配置 `SMTP_HOST` → `lettre` 异步 SMTP，`SMTP_STARTTLS=true` 走 STARTTLS（`Tls::Required`），`false` 走隐式 TLS（`Tls::Wrapper`），支持账号密码认证与 rustls。
  - 未配置 → **开发模式**：日志打印验证码 + 写 `.eml` 到 `MAIL_OUTBOX_DIR`（默认 `/app/outbox`，compose 挂载 `./server/outbox`）+ 接口返回 `devCode`；前端直接展示并自动填入，零外部服务即可跑通完整流程。
  - SMTP 发送失败会删除刚插入的验证码记录，避免冷却期把用户卡死。
- `POST /auth/register` 在**同一事务**内 `FOR UPDATE` 取最新未消费验证码 → 比对哈希 → 标记消费 → 建号（`email` / `email_lower` / `email_verified=true`）。错误码尝试计数、一次性消费、邮箱部分唯一索引 `idx_users_email_lower` 共同保证幂等。
- 登录标识支持用户名或邮箱；`MeResp` 新增 `email` / `emailVerified`。种子账号邮箱为 NULL（部分唯一索引允许），仍可用用户名登录。

#### 6.5.4 新增数据表（迁移 `0003_email_captcha.sql`）

| 表 | 用途 | 关键字段 |
|---|---|---|
| `verification_codes` | 邮箱验证码 | `email`, `purpose`, `code_hash`, `expires_at`, `consumed_at`, `attempts`, `ip` |
| `captcha_challenges` | 人机验证挑战 | `answer_hash`, `expires_at`, `consumed_at`, `attempts`, `ip` |

`users` 增加 `email` / `email_lower` / `email_verified`。新表按 `panyou_app%` 前缀动态 `GRANT SELECT, INSERT, UPDATE, DELETE`（需要消费/清理，不属于 append-only 表）。

---

## 7. 数据库设计（完整 DDL 要点）

> 使用 `sqlx migrate`，迁移文件为原生 SQL。以下为合并后的核心定义，字段类型均为 PostgreSQL。

### 7.1 枚举与扩展

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE user_role     AS ENUM ('USER','MODERATOR','ADMIN');
CREATE TYPE user_status   AS ENUM ('ACTIVE','SUSPENDED');
CREATE TYPE res_status    AS ENUM ('PENDING','APPROVED','REJECTED');
CREATE TYPE price_type    AS ENUM ('COIN','VIP','FREE');
CREATE TYPE req_status    AS ENUM ('OPEN','SOLVED','CLOSED');
CREATE TYPE point_reason  AS ENUM ('CHECKIN','PUBLISH','ADOPT','INVITE','COMMENT','BROWSE',
                                   'DOWNLOAD_MILESTONE','REDEEM','REFUND','ADMIN_ADJUST','VIP_GRANT');
CREATE TYPE vip_action    AS ENUM ('GRANT','EXTEND','SET_UNTIL','PERMANENT','REVOKE','EXPIRE');
```

### 7.2 用户与 VIP

```sql
CREATE TABLE users (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username              VARCHAR(20)  NOT NULL UNIQUE,
  username_lower        VARCHAR(20)  NOT NULL UNIQUE,
  password_hash         TEXT         NOT NULL,
  nickname              VARCHAR(32)  NOT NULL,
  avatar                TEXT,
  role                  user_role    NOT NULL DEFAULT 'USER',
  status                user_status  NOT NULL DEFAULT 'ACTIVE',
  suspend_until         TIMESTAMPTZ,
  suspend_reason        VARCHAR(200),
  points                INTEGER      NOT NULL DEFAULT 0 CHECK (points >= 0),
  level                 SMALLINT     NOT NULL DEFAULT 1,
  title                 VARCHAR(32)  NOT NULL DEFAULT '新朋友',
  -- VIP：不存冗余布尔，有效性一律由表达式判断
  vip_until             TIMESTAMPTZ,                     -- NULL = 无时限
  vip_permanent         BOOLEAN      NOT NULL DEFAULT false,
  vip_plan_slug         VARCHAR(32),                    -- 最近一次授予所用套餐
  must_change_password  BOOLEAN      NOT NULL DEFAULT false,
  invite_code           VARCHAR(16)  NOT NULL UNIQUE,
  invited_by            UUID REFERENCES users(id),
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now()
);
-- VIP 有效判定（统一口径，全站复用）：
--   vip_permanent = true            → 永久有效
--   vip_until > now()               → 期限内有效
--   其余                            → 非 VIP（自动过期，无需定时任务）
CREATE INDEX idx_users_vip_until      ON users (vip_until) WHERE vip_until IS NOT NULL;
CREATE INDEX idx_users_username_trgm  ON users USING gin (username_lower gin_trgm_ops);
CREATE INDEX idx_users_nickname_trgm  ON users USING gin (nickname gin_trgm_ops);
CREATE INDEX idx_users_role_status    ON users (role, status);
CREATE INDEX idx_users_created        ON users (created_at DESC);

CREATE TABLE vip_grants (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id       UUID NOT NULL REFERENCES users(id),
  user_id        UUID NOT NULL REFERENCES users(id),
  action         vip_action NOT NULL,
  plan_slug      VARCHAR(32),
  days           INTEGER,
  before_until   TIMESTAMPTZ,
  after_until    TIMESTAMPTZ,
  before_perm    BOOLEAN,
  after_perm     BOOLEAN,
  reason         VARCHAR(200) NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_vip_grants_user   ON vip_grants (user_id, created_at DESC);
CREATE INDEX idx_vip_grants_admin  ON vip_grants (admin_id, created_at DESC);
-- append-only：应用角色（panyou_app_*）无 UPDATE/DELETE 权限

CREATE TABLE refresh_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  user_agent  VARCHAR(200),
  ip          VARCHAR(64),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_refresh_user ON refresh_tokens (user_id);
```

### 7.3 积分与签到

```sql
CREATE TABLE checkins (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  check_date  DATE NOT NULL,
  streak_day  SMALLINT NOT NULL CHECK (streak_day BETWEEN 1 AND 7),
  reward      INTEGER NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, check_date)              -- 按天幂等，并发安全
);

CREATE TABLE point_ledger (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta          INTEGER NOT NULL,          -- 正=获得，负=消耗
  reason         point_reason NOT NULL,
  balance_after  INTEGER NOT NULL,
  ref_type       VARCHAR(32),
  ref_id         UUID,
  memo           VARCHAR(128),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_ledger_user ON point_ledger (user_id, created_at DESC);
-- append-only，应用角色（panyou_app_*）无 UPDATE/DELETE 权限
```

### 7.4 分类、资源、提取码

```sql
CREATE TABLE categories (
  slug   VARCHAR(32) PRIMARY KEY,
  name   VARCHAR(32) NOT NULL,
  icon   VARCHAR(64) NOT NULL,
  color  VARCHAR(64),
  bg     VARCHAR(32),
  sort   SMALLINT NOT NULL DEFAULT 0
);

CREATE TABLE resources (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_slug VARCHAR(32) NOT NULL REFERENCES categories(slug),
  title         VARCHAR(200) NOT NULL,
  description   TEXT NOT NULL,
  cover         TEXT NOT NULL,
  tag           VARCHAR(32),
  badges        JSONB NOT NULL DEFAULT '[]'::jsonb,
  netdisk       VARCHAR(32) NOT NULL,
  size          VARCHAR(32) NOT NULL,
  quality       VARCHAR(32),
  episodes      VARCHAR(64),
  price         INTEGER NOT NULL DEFAULT 0,
  price_type    price_type NOT NULL DEFAULT 'COIN',
  status        res_status NOT NULL DEFAULT 'PENDING',
  author_id     UUID NOT NULL REFERENCES users(id),
  rating        NUMERIC(2,1) NOT NULL DEFAULT 0,
  reject_reason VARCHAR(200),
  deleted_at    TIMESTAMPTZ,                 -- 软删除，管理员可恢复
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at   TIMESTAMPTZ
);
CREATE INDEX idx_res_list      ON resources (status, category_slug, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_res_author    ON resources (author_id);
-- 注：v2.3 起「下载量」不复存在（下载在第三方网盘发生，本站无法观测），见 0016 迁移
CREATE INDEX idx_res_title_trgm ON resources USING gin (title gin_trgm_ops);

-- 提取码独立表：任何公开查询都不 JOIN 此表
CREATE TABLE resource_secrets (
  resource_id      UUID PRIMARY KEY REFERENCES resources(id) ON DELETE CASCADE,
  extract_code_enc TEXT NOT NULL,           -- v1:<ver>:<iv>:<tag>:<cipher> (base64url)
  share_url_enc    TEXT,
  key_version      SMALLINT NOT NULL DEFAULT 1
);

CREATE TABLE resource_images (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  url         TEXT NOT NULL,
  sort        SMALLINT NOT NULL DEFAULT 0
);
CREATE INDEX idx_resimg ON resource_images (resource_id, sort);

CREATE TABLE favorites (
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  resource_id UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, resource_id)
);

CREATE TABLE redemptions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  resource_id UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  cost        INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, resource_id)             -- 永久解锁 + 并发幂等
);
```

### 7.5 求资源、举报、邀请、审计、套餐

```sql
CREATE TABLE requests (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_slug    VARCHAR(32) NOT NULL REFERENCES categories(slug),
  author_id        UUID NOT NULL REFERENCES users(id),
  title            VARCHAR(200) NOT NULL,
  description      TEXT NOT NULL,
  reward           INTEGER NOT NULL DEFAULT 0,
  status           req_status NOT NULL DEFAULT 'OPEN',
  adopted_reply_id UUID,
  deleted_at       TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_req_list ON requests (status, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_req_title_trgm ON requests USING gin (title gin_trgm_ops);

CREATE TABLE request_replies (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id  UUID NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  author_id   UUID NOT NULL REFERENCES users(id),
  body        TEXT NOT NULL,
  is_adopted  BOOLEAN NOT NULL DEFAULT false,
  likes       INTEGER NOT NULL DEFAULT 0,
  deleted_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_reply_req ON request_replies (request_id, created_at);

CREATE TABLE vip_plans (
  slug        VARCHAR(32) PRIMARY KEY,
  name        VARCHAR(32) NOT NULL,
  description VARCHAR(64) NOT NULL,
  price       INTEGER NOT NULL,           -- 元，仅展示
  days        INTEGER NOT NULL,           -- 0 = 永久
  perks       JSONB NOT NULL DEFAULT '[]'::jsonb,
  badge       VARCHAR(32),
  featured    BOOLEAN NOT NULL DEFAULT false,
  active      BOOLEAN NOT NULL DEFAULT true,
  sort        SMALLINT NOT NULL DEFAULT 0
);

CREATE TABLE reports (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id),
  reason      VARCHAR(200) NOT NULL,
  status      VARCHAR(16) NOT NULL DEFAULT 'OPEN',   -- OPEN/RESOLVED/DISMISSED
  resolved_by UUID REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_reports_status ON reports (status, created_at DESC);

CREATE TABLE invitations (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inviter_id UUID NOT NULL REFERENCES users(id),
  invitee_id UUID NOT NULL UNIQUE REFERENCES users(id),
  reward     INTEGER NOT NULL DEFAULT 50,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id    UUID REFERENCES users(id),
  action      VARCHAR(48) NOT NULL,       -- REDEEM_CODE / GRANT_VIP / REVIEW_RESOURCE / UPDATE_USER / ...
  target_type VARCHAR(32),
  target_id   UUID,
  ip          VARCHAR(64),
  meta        JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_action ON audit_logs (action, created_at DESC);
CREATE INDEX idx_audit_actor  ON audit_logs (actor_id, created_at DESC);
CREATE INDEX idx_audit_meta   ON audit_logs USING gin (meta);
-- append-only，应用角色（panyou_app_*）无 UPDATE/DELETE 权限
```

### 7.5.1 互动通知与评论点赞（P11 增量）

站务公告（`notifications`，管理员发布、全员可见）与**个人互动消息**（`user_notifications`，谁对我做了什么）分表存放，互不干扰：前者靠 `notification_reads` 记已读，后者行内 `read_at` 记已读。

```sql
-- 迁移 0013
CREATE TABLE user_notifications (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  -- COMMENT 评论我的资源 / REPLY 回复我的评论 / WANT_REPLY 回复我的求资源帖
  -- ADOPT 我的回答被采纳 / LIKE 赞了我的评论（0015 补充）
  kind         VARCHAR(24) NOT NULL,
  resource_id  UUID REFERENCES resources(id) ON DELETE CASCADE,
  comment_id   UUID REFERENCES resource_comments(id) ON DELETE CASCADE,
  title        VARCHAR(200) NOT NULL,
  body         TEXT NOT NULL DEFAULT '',     -- 摘要（纯文本，前端再 strip 标签）
  link         TEXT NOT NULL DEFAULT '',     -- 站内跳转，如 /resources/{legacyKey}
  read_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_user_notifications_inbox  ON user_notifications (recipient_id, created_at DESC);
CREATE INDEX idx_user_notifications_unread ON user_notifications (recipient_id) WHERE read_at IS NULL;

-- 迁移 0014：评论点赞（复合主键即去重，重复点赞不会产生第二行）
CREATE TABLE resource_comment_likes (
  comment_id UUID NOT NULL REFERENCES resource_comments(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, user_id)
);
CREATE INDEX idx_comment_likes_user ON resource_comment_likes (user_id);

-- 迁移 0015：点赞通知去重（未读期间同人同评论只留一条；已读后可再提醒）
CREATE UNIQUE INDEX uq_user_notifications_like_unread
  ON user_notifications (recipient_id, actor_id, comment_id)
  WHERE kind = 'LIKE' AND read_at IS NULL;
```

- 点赞数是**实时聚合**（`SELECT count(*) FROM resource_comment_likes`），不在 `resource_comments` 上冗余计数字段，避免并发写与回滚不一致。
- 通知里的 `body` 为 200 字纯文本摘要，富文本评论在通知中只保留文字（防止把 base64 图片塞进通知表）。

### 7.5.2 网站分享（P14 增量）

```sql
CREATE TABLE site_links (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title         VARCHAR(80) NOT NULL,
  url           TEXT,                            -- P16 起可空：没有外链的图文分享存 NULL
  category_slug VARCHAR(32) NOT NULL,        -- 8 类白名单，代码内常量，不建表
  description   TEXT NOT NULL DEFAULT '',         -- P15 起存清洗后的富文本 HTML；0018 前为 VARCHAR(300)
  tags          JSONB NOT NULL DEFAULT '[]'::jsonb,  -- 最多 5 个，每个 ≤12 字
  icon          VARCHAR(48) NOT NULL DEFAULT 'ph:globe-hemisphere-west-fill',
  color         VARCHAR(16) NOT NULL DEFAULT '#e2dbff',
  author_id     UUID NOT NULL REFERENCES users(id),
  clicks        INTEGER NOT NULL DEFAULT 0,  -- 打开外链时前端上报
  deleted_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_site_links_url
  ON site_links (url) WHERE deleted_at IS NULL;       -- 在看条目不重复；软删后可重新分享
                                                      -- NULL 互不相等，多条无网址分享可共存
CREATE INDEX idx_site_links_list
  ON site_links (category_slug, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_site_links_author
  ON site_links (author_id, created_at DESC) WHERE deleted_at IS NULL;
```

设计取舍：与 `resources` 不同，网站分享**不涉及提取码、积分与审核**——它只是外部链接的收藏夹；点击数只记「从站内点出去」的次数，不代表网站本身的访问量（见 9.4.6）。

### 7.5.3 同片合并与链接归属（P17 增量）

```sql
ALTER TABLE resources ADD COLUMN match_key VARCHAR(160);
CREATE UNIQUE INDEX uq_resources_match_key ON resources (match_key)
  WHERE deleted_at IS NULL AND match_key IS NOT NULL AND status IN ('APPROVED','PENDING');

ALTER TABLE resource_links ADD COLUMN uploader_id UUID REFERENCES users(id);
-- 旧链接回填为资源作者，之后所有链接必须显式带上传者
ALTER TABLE resource_links ALTER COLUMN uploader_id SET NOT NULL;
CREATE INDEX idx_resource_links_uploader ON resource_links (uploader_id, created_at DESC);
```

匹配键由 `routes/resources.rs::merge_key()` 计算：仅 `movie/series/variety/anime` 参与；若前端传了元数据 `sourceId`（豆瓣条目 ID），取其中连续数字生成 `db:{cat}:{id}`，避免同名不同片误并；否则把标题去括号、去清晰度/版本词、去标点空白后生成 `tt:{cat}:{规范化标题}`。发布时用事务级 `pg_advisory_xact_lock(hashtext(match_key))` 串行化同一部片的并发发布，命中在看资源则走合并分支。

设计取舍：合并只追加链接，不覆盖原资源标题/封面/作者；贡献者拿到同样的 +30 发布奖励并写 `MERGE_RESOURCE` 审计；贡献者能编辑自己那几条链接，不能改资源元数据、不能删除整个资源；管理员/版主可整理全部链接。历史数据里已存在的重复资源不自动合并（避免误合并与破坏既有兑换关系），只对新发布生效。

### 7.6 约束与索引汇总

| 表 | 约束 / 索引 | 作用 |
|---|---|---|
| `checkins` | `UNIQUE(user_id, check_date)` | 一天只能签到一次 |
| `redemptions` | `UNIQUE(user_id, resource_id)` | 永久解锁、并发只扣一次 |
| `point_ledger` / `vip_grants` / `audit_logs` | 无 UPDATE/DELETE 权限 | 账目与审计不可篡改 |
| `users` | `UNIQUE(username_lower)` | 大小写不敏感唯一 |
| `users` | `CHECK(points >= 0)` | 余额永不为负（最后防线） |
| `users` | `idx_users_vip_until` 部分索引 | 到期查询 / 即将到期筛选 |
| `resources` / `requests` | `deleted_at` + 部分索引 | 软删除，公开查询自动排除 |
| `resource_comment_likes` | `PRIMARY KEY (comment_id, user_id)` | 同一用户对同一条评论只能赞一次，天然幂等 |
| `user_notifications` | `(recipient_id, created_at DESC)` / 部分索引 `WHERE read_at IS NULL` | 收件箱列表与未读数 |
| `user_notifications` | `uq_user_notifications_like_unread`：`(recipient_id, actor_id, comment_id) WHERE kind='LIKE' AND read_at IS NULL` | 同一人反复点赞同一条评论，未读期间只保留一条 |
| `site_links` | `uq_site_links_url`：`(url) WHERE deleted_at IS NULL` | 同一网址只保留一条在看分享，数据库层兜底去重 |
| `site_links` | `deleted_at` + 部分索引 `(category_slug, created_at DESC)` / `(author_id, created_at DESC)` | 软删除自动排除，分类列表与「我的分享」走索引 |
| `resources` | `uq_resources_match_key`：`(match_key) WHERE deleted_at IS NULL AND match_key IS NOT NULL AND status IN ('APPROVED','PENDING')` | 同一部影视在看的只保留一条，驳回/软删后可重发 |
| `resource_links` | `uploader_id` + `(uploader_id, created_at DESC)` | 逐条追溯上传者；「我的贡献」走索引 |
| 各 `_trgm` GIN 索引 | `pg_trgm` | 管理界面 `ILIKE` 检索加速 |

### 7.7 提取码加密

- AES-256-GCM，`SECRET_ENC_KEY`（32 字节 base64）；`aes-gcm` + `rand` 生成 12 字节随机 IV，禁止复用。
- 存储格式 `v1:<key_version>:<iv_b64url>:<tag_b64url>:<cipher_b64url>`，预留密钥轮换。
- 解密只在 `lib/crypto.rs`，且**仅允许在兑换事务成功提交后调用**。
- 列表 / 详情 SQL 不 `SELECT`、不 `JOIN` `resource_secrets`；日志禁止打印明文。

### 7.8 迁移与种子

- 开发：`sqlx migrate run` + `cargo sqlx prepare`（生成 `.sqlx/`，纳入版本库）
- 生产：`SQLX_OFFLINE=true cargo build --release`，镜像内执行 `sqlx migrate run`（用 `MIGRATE_DATABASE_URL`）
- 种子（`0002_seed_reference.up.sql` + `server/src/bin/seed.rs`）：7 分类、8 资源（提取码加密写入）、剧照、3 求助、4 套餐、3–5 个非默认名演示用户、**首个 `keeper_<随机>` ADMIN 账号**（随机密码打印一次）
- 全部种子用 `ON CONFLICT DO NOTHING` 保证幂等；**不导入** `store.jsx` 的 1,260 演示积分

**当前迁移清单（`server/migrations/`，编号即顺序，已应用的不再改动）**

| 迁移 | 内容 |
|---|---|
| `0001_init.sql` | 枚举、用户、分类、资源、提取码、积分、签到、兑换、收藏、求助、举报、邀请、审计、套餐等基础表 |
| `0002_seed_reference.sql` | 分类 / 套餐等参考数据 |
| `0003_email_captcha.sql` | `verification_codes` + `captcha_challenges`，`users` 增邮箱列 |
| `0004_resource_links.sql` | 资源多网盘链接（`resource_links.netdisk`） |
| `0005_interactions.sql` | 评论、收藏、浏览、搜索词等互动表 |
| `0006_site_settings.sql` | 站点设置 |
| `0007_vip_price.sql` / `0008_fixed_pricing.sql` | VIP 与兑换定价 |
| `0009_series_status.sql` | 剧集连载状态 |
| `0010_notifications.sql` | 站务公告 `notifications` + `notification_reads` |
| `0011_user_permissions.sql` | 分项权限（`can_comment` 等） |
| `0012_account_deletion.sql` | 注销账号相关字段与清理 |
| `0013_interaction_notifications.sql` | 互动消息 `user_notifications`（COMMENT / REPLY / WANT_REPLY / ADOPT） |
| `0014_comment_likes.sql` | 评论点赞 `resource_comment_likes`（复合主键去重） |
| `0015_like_notifications.sql` | 互动消息新增 `LIKE` 类型 + 未读去重部分唯一索引 |
| `0016_drop_resource_downloads.sql` | 删除 `resources.downloads` 列与 `idx_res_downloads`（下载在第三方网盘发生，口径不可观测） |
| `0017_site_links.sql` | 网站分享 `site_links` 表 + URL 唯一索引 + 分类/作者部分索引 |
| `0018_site_links_rich_desc.sql` | `site_links.description` 从 `VARCHAR(300)` 放宽为 `TEXT`，承载富文本 HTML |
| `0019_site_links_url_optional.sql` | `site_links.url` 去掉 `NOT NULL`（P16 网址选填），列注释说明可空语义 |
| `0020_resource_merge.sql` | `resources.match_key` 同片合并键 + 在看部分唯一索引；`resource_links.uploader_id` 链接上传者（旧数据回填后 NOT NULL） |

---

## 8. 业务规则

### 8.1 积分规则（以现有 React 原型为准）

| 事件 | 变动 | 说明 |
|---|---|---|
| 每日签到 | +5/8/10/15/20/25/30 | 连续第 1–7 天，7 天一轮；断签从第 1 天重算 |
| 发布资源审核通过 | +30 | 提交时 PENDING，不即时加分 |
| 回答被采纳 | +40 | 悬赏转账本期简化，见 15 章 |
| 邀请好友注册 | +50 | `invitations.invitee_id` 唯一 |
| 兑换提取码 | −`resources.price` | 见 8.3 |
| 报失效核实 | 全额返还 + 首个举报者 +10 | 管理员手动触发 |
| 管理员调整 | ±N | `ADMIN_ADJUST` + 审计 |

### 8.2 VIP 到期模型（重点）

**有效性统一判定表达式**（全站只允许这一处口径）：

```sql
(vip_permanent = true OR vip_until > now()) AS vip_active
```

- 不存 `is_vip` 布尔冗余，避免与到期时间不一致；`GET /me` 返回派生的 `vipActive`、`vipUntil`、`vipPermanent`、`daysRemaining`。
- **到期自动生效**：过期瞬间表达式即为 false，无需定时任务、无需跑批刷新。
- 管理员授予的五种模式：

| mode | 语义 | `vip_until` 计算 | `vip_permanent` |
|---|---|---|---|
| `grant` | 从现在起 N 天 | `now() + N days` | false |
| `extend` | 在当前到期基础上续 N 天 | `GREATEST(now(), COALESCE(vip_until, now())) + N days` | false |
| `set_until` | 指定绝对到期时间 | 传入的 ISO 时间戳（必须 > now()） | false |
| `permanent` | 永久 | `NULL` | true |
| `revoke` | 立即撤销 | `NULL` | false |

- 每次操作写 `vip_grants`（before/after 快照 + 操作人 + 原因）+ `audit_logs`，两表 append-only。
- 前端 `VipBadge` 展示四态：`永久` / `有效（剩余 N 天）` / `即将到期（≤7 天）` / `已过期` / `无`。
- 定价联动：兑换时 `vip_active = true` → `COIN` 资源成本 0、`VIP` 资源可兑换；否则按 8.3 表。

### 8.3 兑换定价（三种 price_type）

| price_type | 条件 | 成本 |
|---|---|---|
| `COIN` | 非 VIP | `resources.price`（10/20/25/30/50） |
| `COIN` | VIP | 0 |
| `FREE` | 所有人 | 0 |
| `VIP` | 非 VIP | 不可兑换 → `422 VIP_REQUIRED` |
| `VIP` | VIP | 0 |

已兑换过（`redemptions` 有记录）→ 直接返回提取码，`cost = 0`，不再扣分。

### 8.4 兑换事务（Rust 伪代码）

```rust
pub async fn redeem(
    State(st): State<AppState>, current: CurrentUser, Path(rid): Path<Uuid>,
) -> Result<Json<RedeemResp>, AppError> {
    let mut tx = st.pool.begin().await?;                       // BEGIN

    // 1) 资源状态校验
    let res = repo::resources::find_approved_for_update(&mut tx, rid).await?
        .ok_or(AppError::ResourceNotApproved)?;

    // 2) 已解锁则直接取码，不扣分
    if let Some(prev) = repo::resources::find_redemption(&mut tx, current.id, rid).await? {
        let code = crypto::decrypt(&secret(&mut tx, rid).await?)?;
        return Ok(Json(RedeemResp { extract_code: code, cost: 0, ..prev.into() }));
    }

    // 3) 行锁用户 + 读 VIP 状态
    let u = sqlx::query_as::<_, UserLockRow>(
        "SELECT points, vip_permanent, vip_until, status FROM users WHERE id = $1 FOR UPDATE"
    ).bind(current.id).fetch_one(&mut *tx).await?;
    if u.status != UserStatus::Active { return Err(AppError::Forbidden); }
    let vip_active = u.vip_permanent || u.vip_until.is_some_and(|t| t > Utc::now());

    // 4) 定价
    let cost = match res.price_type {
        PriceType::Free => 0,
        PriceType::Coin if vip_active => 0,
        PriceType::Coin => res.price,
        PriceType::Vip if vip_active => 0,
        PriceType::Vip => return Err(AppError::VipRequired),
    };
    if u.points < cost {
        return Err(AppError::InsufficientPoints { shortfall: cost - u.points });
    }

    // 5) 唯一约束兜底：并发时后到者在此冲突 → 回滚 → 上层重试并按「已解锁」返回
    repo::resources::insert_redemption(&mut tx, current.id, rid, cost).await?;

    // 6) 唯一加分入口：改余额 + 写流水 + 重算等级（同一事务）
    domain::points::change_points(&mut tx, current.id, -cost,
                                  PointReason::Redeem, Some(("resource", rid))).await?;

    // 7) 审计
    repo::audit::record(&mut tx, current.id, "REDEEM_CODE", "resource", rid, None).await?;

    tx.commit().await?;                                       // COMMIT

    // 8) 事务提交成功之后才解密；失败绝不返回提取码
    let code = crypto::decrypt(&secret(&st.pool, rid).await?)?;
    Ok(Json(RedeemResp { extract_code: code, cost, balance: u.points - cost, .. }))
}
```

要点：`FOR UPDATE` 行锁 + `UNIQUE(user_id, resource_id)` 双保险；`change_points()` 是**唯一**改 `users.points` 的入口；解密在 commit 之后；事务超时 8s。

### 8.5 签到 / 审核 / 采纳

- **签到**：应用层按 `Asia/Shanghai` 算当天 `DATE`；事务内查上次签到，`streak = (last_date == today-1) ? min(last+1,7) : 1`，满 7 天后新一轮从 1 开始；`reward = [5,8,10,15,20,25,30][streak-1]`；`UNIQUE` 冲突 → `409 ALREADY_CHECKED_IN`。
- **审核状态机**：`PENDING → APPROVED / REJECTED`；通过后设 `approved_at` 并对作者 `+30 PUBLISH`；公开列表仅 `APPROVED AND deleted_at IS NULL`。
- **采纳**：仅发帖人可操作，事务内 `status=SOLVED` + `is_adopted=true` + 回答者 `+40 ADOPT`。

---

## 9. API 契约

### 9.1 通用约定

- Base path `/api/v1`；认证 `Authorization: Bearer <access>`；refresh 走 `POST /auth/refresh`（body 携带 refresh token）
- 成功直接返回资源对象或 `{ items, total, page, pageSize }`
- 失败 `{ "error": { "code": "...", "message": "...", "details": {} } }`
- 时间 ISO 8601 UTC；`page` 默认 1，`pageSize` 默认 20 上限 50
- 所有写接口 serde + validator 校验；排序字段走白名单枚举，用户输入只经 `push_bind` 传值
- OpenAPI 3.0 由 `utoipa` 生成，路径 `/api-docs` + Swagger UI（仅非生产暴露）

### 9.2 统一检索规范（管理界面核心）

所有 admin 列表接口共享 `SearchParams`：

```
q          string?   关键词，ILIKE '%q%'（各表字段见下表）
filters    各模块专属枚举（role / status / vip / category / action ...）
sort       enum      白名单排序字段，如 created_desc / points_desc / vip_until_asc
page       u32       默认 1
pageSize   u32       默认 20，最大 50
```

| 列表 | `q` 匹配字段 | 主要筛选 |
|---|---|---|
| 用户 | username_lower, nickname | role, status, `vip=active/expiring/expired/permanent/none`, level |
| VIP 授予流水 | reason, 目标用户名 | action, adminId, 日期区间 |
| 资源 | title, description | category, status, priceType, authorId, 含已删除 |
| 帖子 | title, description | category, status, authorId, 含已删除 |
| 举报 | reason | status, resourceId |
| 审计日志 | meta 内文本 | action, actorId, targetType, 日期区间 |

`sort` 用枚举映射到固定 SQL 片段，**绝不拼接用户字符串**：

```rust
enum UserSort { CreatedDesc, CreatedAsc, PointsDesc, VipUntilAsc, UsernameAsc }
impl UserSort { fn sql(&self) -> &'static str { match self {
    Self::CreatedDesc => "created_at DESC", /* ... */
} } }
```

### 9.3 错误码

| HTTP | code | 场景 |
|---|---|---|
| 400 | `VALIDATION_FAILED` | serde/validator 失败 |
| 401 | `UNAUTHORIZED` / `TOKEN_EXPIRED` | 未登录 / 过期 |
| 403 | `FORBIDDEN` / `RESERVED_USERNAME` / `ACCOUNT_SUSPENDED` | 权限/黑名单/封禁 |
| 404 | `NOT_FOUND` | 资源不存在 |
| 409 | `DUPLICATE_USERNAME` / `ALREADY_CHECKED_IN` / `ALREADY_REDEEMED` | 唯一约束 |
| 402 | `INSUFFICIENT_POINTS` | 积分不足（含 shortfall） |
| 422 | `RESOURCE_NOT_APPROVED` / `VIP_REQUIRED` / `INVALID_VIP_UNTIL` | 状态或参数不允许 |
| 429 | `RATE_LIMITED` | 限流 |
| 500 | `INTERNAL` | 未预期（日志留痕，不回传堆栈） |

### 9.4 公开接口

| Method | Path | 权限 | 说明 |
|---|---|---|---|
| GET | `/auth/captcha` | 公开 | 返回点阵 SVG 图形验证码 `{ id, svg, ttl, devAnswer? }`；答案哈希入库，2 分钟过期、一次性 |
| POST | `/auth/email/send-code` | 公开 | **先过人机验证**，再发 6 位邮箱验证码；`{ email, purpose, captchaId, captchaAnswer }`；同邮箱 60s 冷却 |
| POST | `/auth/register` | 公开 | 黑名单校验 + **邮箱验证码校验**（同事务消费）+ inviteCode 可选；建号后 `email_verified=true` |
| POST | `/auth/login` / `/auth/refresh` / `/auth/logout` | 公开/登录 | JWT 双令牌；登录标识支持**用户名或注册邮箱** |
| POST | `/auth/change-password` | 登录 | 首次强制改密 |
| GET/PATCH | `/me` | 登录 | 资料 + 派生 VIP 状态 |
| POST/DELETE | `/me/avatar` | 登录 | **本地上传头像**（body 为压缩后的 data URL，落盘后返回新的 `/me`）/ 恢复默认头像 |
| GET | `/uploads/avatars/{file}` | 公开 | 头像文件读取（长缓存 `immutable`，文件名唯一） |
| GET | `/me/points/ledger` `/me/favorites` `/me/resources` `/me/requests` `/me/redemptions` `/me/invite` | 登录 | 个人数据 |
| GET | `/categories` `/vip/plans` `/tasks` `/leaderboard` `/stats` | 公开 | 配置与榜单 |
| GET | `/resources?cat&q&netdisk&quality&priceMax&sort&page` | 公开 | **响应绝不含提取码** |
| GET | `/resources/:id` | 公开 | 详情 + images + badges，**不含提取码** |
| POST | `/resources` `/resources/:id/favorite` `/resources/:id/report` | 登录 | 发布 / 收藏 / 举报 |
| DELETE | `/resources/:id/favorite` | 登录 | 取消收藏 |
| **POST** | **`/resources/:id/redeem`** | **登录** | **事务兑换，唯一返回提取码的接口** |
| GET/POST | `/requests` | 公开/登录 | 求助列表 / 发布 |
| GET | `/requests/:id` | 公开 | 含 replies |
| POST | `/requests/:id/replies` `/requests/:id/adopt` `/replies/:id/like` | 登录 | 回答 / 采纳 / 点赞 |
| GET/POST | `/checkins/calendar` `/checkins` | 登录 | 签到日历 / 签到 |
| GET | `/metadata/config` | 公开 | 返回**支持元数据填充的分类白名单**、当前数据源与提示文案 |
| GET | `/metadata/search?q&cat&limit` | 公开 | 影视条目检索；非影视分类返回 400；外部源失败自动回退内置库 |
| GET | `/metadata/{id}?cat` | 公开 | 条目详情（含 `intro` 剧情简介，用于填充资源简介） |
| GET | `/metadata/image?url` | 公开 | 豆瓣图片代理（图片有防盗链，需带 Referer 转发）；域名白名单防 SSRF |
| GET | `/notifications/public` `/notifications/{id}` | 公开 | 站务公告列表（最多 5 条，置顶优先）/ 单条详情；游客也可读 |
| GET | `/notifications` `/notifications/unread` | 登录 | 公告全量 + 本人已读状态 / **铃铛未读数 = 公告未读 + 互动未读** |
| POST | `/notifications/{id}/read` `/notifications/read-all` | 登录 | 标记单条 / 全部公告已读 |
| GET | `/me/notifications` `/me/notifications/unread` | 登录 | 我的互动消息（最新 50 条，含 kind / actor / link）/ 互动未读数 |
| POST | `/me/notifications/{id}/read` `/me/notifications/read-all` | 登录 | 标记互动消息已读 |
| GET/POST | `/resources/{id}/comments` | 公开/登录 | 评论列表（含 `likes` / `liked`，平铺按时间正序）/ 发表评论或回复（1–1000 字，受 `can_comment` 权限约束） |
| POST | `/comments/{id}/like` | 登录 | 点赞 / 取消点赞（再点即取消），返回 `{ liked, likes }` |
| DELETE | `/comments/{id}` | 登录 | 本人或 ADMIN / MODERATOR 软删除，递归 CTE 连带子回复 |
| GET | `/links/categories` | 公开 | 8 个分类 + 12 个图标 + 7 个配色的白名单配置 |
| GET/POST | `/links?cat&q&sort&page` | 公开/登录 | 网站分享列表（分页、分类、关键词、最新/访问最多/名称排序）/ 发布网站 |
| GET/PATCH/DELETE | `/links/{id}` | 公开/登录 | 详情 / 编辑 / 软删除（本人或 ADMIN / MODERATOR） |
| POST | `/links/{id}/click` | 公开 | 访问计数 +1，返回最新 `{ clicks }` |
| GET | `/me/links` | 登录 | 我分享的网站（最多 100 条） |

### 9.4.1 影视元数据填充（P10）

**需求**：发布资源时可通过豆瓣信息一键填充；**仅剧集 / 电影 / 综艺 / 动漫四类可用**，音乐 / 电子书 / 软件等分类不显示该面板。

**数据源现实**：豆瓣官方 API `api.douban.com/v2` 已关闭（返回 `invalid_apikey` / `apikey_required`，个人申请不到 key），且法律声明禁止爬虫采集与二次分发。参考 [wulintang/douban-api](https://github.com/wulintang/douban-api) 的思路，改用**豆瓣移动端内部接口** `m.douban.com/rexxar/api/v2/`，实测可用且无需 apikey。因此实现为**三级可插拔数据源**，统一输出 `MetadataSubject`，前后端契约与具体来源无关：

| Provider | 配置 | 行为 |
|---|---|---|
| `builtin`（容器默认） | `DOUBAN_PROVIDER=builtin` | 内置 10 条演示条目，纯本地、零网络依赖、离线可跑通完整体验 |
| `mobile`（本机开发默认） | `DOUBAN_PROVIDER=mobile` | 直连 `/search/movie?q=&count=` + `/subject/{id}`，真实评分/海报/剧情简介；**失败自动回退 builtin** |
| `custom`（生产推荐） | `DOUBAN_PROVIDER=custom` + `DOUBAN_API_BASE` + 可选 `DOUBAN_API_KEY` | 自建服务；兼容豆瓣 v2 `{subjects:[...]}` 与 `{success,data:{items:[...]}}` 响应 |

- **分类白名单单点定义**：后端 `METADATA_CATS = ["series","movie","variety","anime"]`，`GET /metadata/config` 下发给前端；前端 `FALLBACK_META_CATS` 仅作后端未启动时的兜底。`POST /metadata/search` 对非影视分类直接返回 `VALIDATION_FAILED`。
- **`MetadataSubject` 统一字段**：`id / source / cat / title / originalTitle / year / rating / ratingCount / genres / regions / directors / actors / intro / cover / doubanUrl / episodes`。
- **图片代理**：豆瓣图片无 Referer 返回 **418**、带 Referer 返回 200，故外部源封面统一走 `/metadata/image?url=`，仅允许 `*.doubanio.com` / `*.douban.com` 的 HTTPS 地址（防 SSRF），响应限 5 MiB 并缓存 24h。
- **限流**：`METADATA_RATE_MAX`（默认 30/分钟/IP），按 `X-Forwarded-For` 分桶；空关键词不请求外部源，直接返回内置热门条目。
- **合规约束**：`APP_ENV=production` + `DOUBAN_PROVIDER=mobile` **拒绝启动**；生产应使用自建服务或取得豆瓣商务授权。移动端接口仅建议个人学习 / 本地演示。
- **前端**：`Publish.jsx` 按白名单条件渲染「豆瓣信息填充」面板；切换分类到非影视类时清空面板状态并撤掉由元数据写入且未被用户修改的值（`lastFillRef`）；填充覆盖 `title / desc / tags / cover / episodes / quality / badges`，之后仍可手动编辑。
- **字段映射修正**：发布表单原字段名（`disk / link / code / tags / 中文分类名`）与 `CreateResourceReq` 不一致，已统一为 `netdisk / shareUrl / extractCode / tag / cat(slug) / badges / quality / episodes / priceType`。

### 9.4.2 互动通知与评论点赞（P11）

**两类消息，分开存放**

| 类型 | 表 | 产生方式 | 已读记录 |
|---|---|---|---|
| 站务公告 | `notifications` | 管理员在 `/admin/notifications` 发布（富文本，≤1.5 MB） | `notification_reads(user_id, notification_id)` |
| 互动消息 | `user_notifications` | 用户行为自动触发，定向到个人 | 行内 `read_at` |

**触发矩阵**

| 行为 | 接收人 | kind | 标题模板 | 不发送的情形 |
|---|---|---|---|---|
| 在资源下发表评论 | 资源作者 | `COMMENT` | `{actor} 评论了你的资源《{title}》` | 评论者就是作者 |
| 回复某条评论 | 被回复评论的作者 | `REPLY` | `{actor} 回复了你在《{title}》下的评论` | 回复自己；被回复人=资源作者时只发 `REPLY`，不重复发 `COMMENT` |
| 回复求资源帖 | 帖作者 | `WANT_REPLY` | `{actor} 回复了你的求资源帖《{title}》` | 自己回自己的帖 |
| 回答被采纳 | 回答者 | `ADOPT` | `你的回答被采纳，+40 积分已到账` | — |
| **赞了我的评论** | **被赞评论的作者** | **`LIKE`** | `{actor} 赞了你在《{title}》下的评论` | **取消点赞不发；自己赞自己不发；点赞不会通知资源作者**（只有评论作者收到） |

**点赞通知的边界（容易误解的三点）**

1. **只发给「被赞评论的作者」**。资源作者不因别人点赞其资源下的评论而收到通知；这不是「资源被赞」，页面也没有资源级点赞。
2. 通知写入在点赞成功后进行，且失败不影响点赞本身（`let _ = ...`），不做事务回滚——点赞是主操作，通知是附带效果。
3. 同一个人对同一条评论在**未读期间**反复点赞（赞 → 取消 → 再赞）只保留一条通知；用户读掉之后再被赞会重新提醒一次。实现靠迁移 `0015` 的部分唯一索引 + `ON CONFLICT DO NOTHING`，而非应用层查询。

**评论点赞的事务与幂等**

```sql
DELETE FROM resource_comment_likes WHERE comment_id = $1 AND user_id = $2;  -- 命中 1 行 = 取消
-- 命中 0 行 = 本来没赞过 → INSERT ... ON CONFLICT DO NOTHING → liked = true
SELECT count(*) FROM resource_comment_likes WHERE comment_id = $1;           -- 回传实时点赞数
```

`PRIMARY KEY (comment_id, user_id)` 兜底并发重复点击；不用计数器字段，`likes` / `liked` 在列表 SQL 里用子查询实时算（`EXISTS(...)` 判定当前用户是否已赞），保证多标签页同步。

**评论删除**：本人或 ADMIN / MODERATOR 可删，`WITH RECURSIVE` 递归软删整棵子回复；已发出的通知保留（软删不触发 FK 级联），点进去落在资源页，评论已不可见。

**前端落点**

- 铃铛未读数 = 公告未读 + 互动未读（`GET /notifications/unread`）；任何已读操作后 `window.dispatchEvent(new Event('panyou:notifications-read'))`，铃铛即时刷新，无需刷新页面。
- `/notifications` 双 tab（互动消息 / 站务公告）+ 未读/全部切换；有未读互动时默认落互动 tab；置顶公告最多平铺 2 条，其余折叠为「还有 N 条」。
- 首页公告区只列**未读**并给状态条与入口，读完即消失，不会越积越多把首页撑满。
- 互动消息点击先 `read` 再 `navigate(link)`；公告进 `/notifications/{id}` 详情页，进页即标记已读。
- 评论区：点赞乐观更新（先改 UI，失败回滚）+ 计数；删除按钮仅本人或管理角色可见，`confirm` 二次确认。

**验证记录（2026-12-01，`docker compose` 环境）**

- 临时账号 A 评论 → 管理员点赞 → A 收到 1 条 `LIKE`，标题/摘要/跳转链接正确。
- 同人重复点赞（取消后重赞）不新增通知；A 读掉后再被赞新增 1 条未读。
- A 自己赞自己 → 0 条通知。
- 铃铛未读数随互动消息增减正确联动（4 = 3 条公告未读 + 1 条点赞）。
- 测试账号及其评论 / 点赞 / 通知 / 审计 / 会话数据已全部清理，线上仅保留 `keeper_dev2026` 与 `yangjp`。

### 9.4.3 网盘与清晰度筛选（P11）

- **单一数据源** `react-app/src/netdisk.js`：`NETDISK_OPTIONS` 共 11 家（123云盘 / 夸克网盘 / 阿里云盘 / 百度网盘 / 115网盘 / 光鸭云盘 / 迅雷云盘 / 移动云盘 / 天翼云盘 / UC网盘 / 蓝奏云盘），网盘名称即入库值 `resource_links.netdisk`；`PAN_ICON` 映射图标，未收录项回退通用云图标。发布页、资源库筛选、详情页图标三处共用，杜绝清单不一致。
- 筛选参数：`?netdisk=夸克网盘,百度网盘`、`?quality=4K,1080P`，逗号分隔多值；服务端 `resource_links.netdisk = ANY(string_to_array($n, ','))`、`quality`/`badges::text` 模糊匹配，全部走 `push_bind`，不拼接 SQL。
- 列表 `fill_disks()` 一次性批量填充每个资源的网盘集合，避免逐条查询的 N+1。
- 已删除原「获取方式」筛选项（与网盘筛选语义重复，且数据模型无对应字段）。
- 前端把 `disks` / `formats` 拆成两个独立 state 并纳入请求依赖，修复此前「点筛选无反应」（画质与网盘共用同一组 chips、且请求未带参数）的问题。

### 9.4.4 本地上传头像（P12）

**为什么改成上传**：原来「账号设置」里只有一个**头像地址输入框**，要用户自己去找图床粘贴 URL，普通用户根本走不通；而且外链随时会失效（图床防盗链 / 删图），头像变裂图。

**为什么落盘而不把 base64 塞进 `users.avatar`**：`/me`、`/admin/users` 列表都会返回 avatar，若存 data URL，每次用户列表响应都要带上几十 KB × N 条文本；落盘后只回一个稳定 URL，浏览器可长期缓存。

**前端（`react-app/src/image.js` → `avatarFileToDataUrl()`）**

1. `<input type="file" accept="image/*">` 选本地图片（JPG / PNG / WebP / GIF，原图 ≤8 MB）；
2. `createImageBitmap` 解码 → 按**中心正方形**裁切 → 缩放到 256×256 画布（透明 PNG 先铺白底，避免转 JPEG 发黑）；
3. JPEG 质量从 0.86 逐级降到 0.4，仍超 120 KB 再降到 160×160；
4. `POST /me/avatar { dataUrl }` → 用返回的 `/me` 直接更新预览与全局 `state.user.avatar`（全站 Header / 个人页立即生效）。

**后端（`server/src/routes/uploads.rs`）**

| 校验 | 规则 |
|---|---|
| 格式 | 必须 `data:image/…;base64,`，MIME 白名单 jpeg/png/webp |
| 大小 | 解码后 ≤ 512 KB（前端已压到 ~60 KB，这里是兜底） |
| 真实类型 | **读文件头**判定（JPEG `FF D8 FF` / PNG `89 50 4E 47` / WebP `RIFF….WEBP`），不信任客户端声明 |
| 文件名 | 服务端生成 `{user_id}-{毫秒时间戳}.{ext}`；读取时只放行 `[0-9a-zA-Z._-]` 且禁止 `..`，杜绝路径穿越 |
| 目录 | `UPLOAD_DIR`（容器 `/app/uploads`，本机默认 `./uploads`）+ `/avatars`，启动/上传时 `create_dir_all` |
| 旧文件 | 换头像后删除上一张（仅当它在本托管目录内），恢复默认时一并删除 |

**读取**：`GET /api/v1/uploads/avatars/{file}` 公开访问（`auth_mw` 是可选中件，无 token 也放行），按扩展名回 `Content-Type`，并带 `Cache-Control: public, max-age=31536000, immutable`——文件名含用户 id 与时间戳，换头像即换 URL，不会读到旧缓存。

**兼容**：`users.avatar` 仍可能存历史值（seed 的 `/assets/img/...` 静态路径或外链），前端一律直接当 `src` 用；`PATCH /me` 的 `avatar` 字段保留（管理员/脚本可用），普通用户走上传接口。

**验证记录（2026-12-01）**

- 上传 1×1 PNG / 25 KB JPEG → 均返回 `/api/v1/uploads/avatars/{id}-{ts}.{ext}`，直连 `:3002` 与经 nginx `:8080` 都是 `200` + 正确 `Content-Type`，带 `immutable` 缓存头；
- 连续上传两次：目录里只剩新文件（旧文件已被删除）；`DELETE /me/avatar` 后 `avatar=null` 且文件被删除，再访问该 URL 返回 404；
- 负向：`data:text/plain` → 400「请选择 JPG / PNG / WebP 图片」；把文本伪装成 `image/png` → 400「仅支持…」（文件头不匹配）；未登录 → 401；`/uploads/avatars/..%2F..%2Fetc%2Fpasswd` → 404（文件名白名单拦截）。

### 9.4.5 下载量口径下线（P13）

**问题**：`resources.downloads` 从原型阶段就存在，值是种子数据里编的（5,842 / 9,436…）。但本站只负责**发放网盘链接**，真正的下载发生在百度网盘 / 阿里云盘 / 夸克等第三方客户端里，服务端既拿不到下载请求，也拿不到完成回调——这个数字永远只能是假的。

**影响面**（假数据会出现在 5 个地方，全部已清除）：

| 位置 | 原展示 | 现在 |
|---|---|---|
| 资源详情页「相关推荐」卡片 | `⬇ 5,842 · 阿里云盘` | `点击 128 · 阿里云盘` |
| 个人中心「我的收藏」卡片 | `★ 4.9 · ⬇ 5,842` | `★ 4.9 · 阿里云盘` |
| 后台「资源管理」表格 | 独立「下载」列 + 「下载最多」排序 | 列与排序项一并移除（后台列表不统计点击，补列只会全是 0） |
| 首页「今日上新」推荐标签 | 「下载最多」 | 「点击最多」（该标签本来就是按 `views` 排序，文案与实现对齐） |
| `/stats` 聚合 | `downloads` 总量 | 移除；保留 `views` / `redeems` 两个真实口径 |

**替代口径**：`views`（`resource_views` 表，详情页每次访问记一行）与 `redeems`（`redemptions` 表，提取码兑换成功记一行）都是本站真正能观测到的行为，详情页统计块、资源库列表、后台表格统一使用这两个。

**数据库**：迁移 `0016_drop_resource_downloads.sql` 直接 `DROP COLUMN`（连同 `idx_res_downloads`），而不是保留空列——留着只会让后来者以为它还有口径。`seed.rs` 的演示数据同步去掉 downloads 字段，`ResourceRow` / `ResourceDto` / `RES_COLUMNS` 全套删列，`resource_sort()` 删掉 `downloads_desc` 分支（未知排序一律回落 `created_at DESC`）。前端 `ResourceDetail.jsx` 的相关推荐改请求 `sort: 'created_desc'`（原来传的 `downloads_desc` 已无意义）。

**文案连带修正**：原「资源过审 +30 积分，**每被下载 10 次再 +5 积分**」在后端从未实现（`point_reason` 里的 `DOWNLOAD_MILESTONE` 只有枚举、没有任何发放代码），且口径不可观测，属于空头承诺。现统一改为可兑现的「回答被采纳 +40 积分」（`requests.rs` 采纳时真实发放 40 分）；个人中心「积分小贴士」里写错的「最高 +50 分」也一并对齐成 +40。

**验证记录（2026-12-01）**

- 迁移执行：`_sqlx_migrations` 最新为 16；`information_schema` 查 `resources.downloads` 计数 0，`pg_indexes` 查 `%download%` 为 0 行；
- 接口：`GET /resources` 单条不再含 `downloads` 键（仍有 `views` / `redeems`），`GET /stats` 返回 `{users, resources, views, redeems, online, checkedToday}`，`GET /me/resources` 返回 `{id,title,cat,status,date}`，`GET /admin/resources` 列表正常（`views`/`redeems` 为 0，故后台不加这两列）；
- 页面：无头 Chrome 带登录态截图核对详情页（统计块只剩 评分 / 点击量 / 兑换数，相关推荐显示 `点击 N · 网盘`）、我的收藏（`★ 评分 · 网盘`）、后台资源表（无「下载」列）、首页（标签「点击最多」、优势卡文案）、发布页（奖励卡改为「回答被采纳 +40 积分」）。

### 9.4.6 网站分享模块（P14）

**需求**：站长/网友把日常发现的好网站（工具、文档、社区、资讯…）分享给站内其他人，做成一个轻量「好站收藏夹」。

**分类与外观**：8 个固定分类（`tools` / `learn` / `video` / `read` / `dev` / `community` / `news` / `other`）、12 个图标、7 种配色，全部在 `routes/links.rs` 里以常量白名单定义，由 `GET /links/categories` 下发给前端。前端不提交任意 iconify 名或任意十六进制色值，避免渲染异常与样式注入。

**发布与编辑**（`POST /links`、`PATCH /links/{id}`）：

| 字段 | 校验 |
|---|---|
| `title` | 1–80 字，必填 |
| `url` | **选填**（P16）：留空或空串存 `NULL`；填了必须 `http://` 或 `https://`，长度 ≤500，禁止 userinfo（`user@host`）、空白 host、无点的 host |
| `cat` | 必须在 8 类白名单内 |
| `desc` | 富文本 HTML（P15）：原始 ≤20 MB（P22 从 800 KB 放宽，仅为极端请求体保护），**正文字数不设上限**；服务端 `sanitize_html` 白名单清洗后入库 |
| `tags` | 逗号分隔，最多 5 个，单个 ≤12 字 |
| `icon` / `color` | 必须落在各自白名单内 |
| 组合校验 | `url` 为空时 `desc` 必须有正文，否则 400「网址和详细介绍至少填一项」，避免只剩标题的空壳条目 |

**URL 规范化**：去掉尾部 `/`、host 转小写，因此 `https://GitHub.com/` 与 `https://github.com` 视为同一网址；重复发布由部分唯一索引拦截，返回 `409 CONFLICT`「这个网址已经分享过了」。软删除后同一网址可以重新分享。

**权限**：发布受 `can_publish` 分项权限约束（限制发布资源时同样限制发网站）；编辑/删除只允许作者本人或 ADMIN / MODERATOR，普通用户操作他人条目返回 403；列表与详情公开，游客请求时 `canEdit=false`。

**点击数**：`POST /links/{id}/click` 用 `UPDATE ... SET clicks = clicks + 1 RETURNING clicks` 原子递增，游客可调用（与资源浏览上报一致）。它只代表「从站内点出去」的次数，不代表目标网站真实流量。排序 `sort=clicks_desc` 据此生成「访问最多」榜。

**首页**：`/links` 前 6 条（按点击降序）渲染成「网友收藏的好网站」六宫格；库空时显示引导卡。桌面导航加「网站分享」，手机底部栏加「网站」入口，均为 390/768/1440 三断点适配。

**验证记录（2026-12-02）**

- 迁移到 17，`site_links` 建表并含 3 个索引；`GET /links/categories` 返回 8 类 / 12 图标 / 7 配色；
- 发布 GitHub / MDN：自动去掉 URL 尾部斜杠，`canEdit=true`；游客列表 `canEdit=false`；分类筛选 `cat=dev` 只返回 GitHub，搜索「前端」只返回 MDN；
- 点击两次后 `clicks=2`，`sort=clicks_desc` 把 GitHub 排到第一；`GET /links/{id}` 详情正确；编辑标题/简介/配色后字段全部更新；
- 负向：重复 URL → 409；`ftp://` → 400「网址需以 http:// 或 https:// 开头」；不存在分类 → 400；非法图标 → 400；未登录发布 → 401；普通用户编辑/删除他人条目 → 403；
- 临时用户 `link_test` 发布自己的网站并由 `/me/links` 正确返回；测试后 3 条网站、审计记录与测试用户均已清理，库中只剩 `keeper_dev2026` 与 `yangjp`，`/links` 回到空列表；
- 无头 Chrome 截图核对 1440 与 390 两档：导航入口、分类胶囊、搜索框、卡片操作区、首页六宫格均正常；DOM 探针测得 390 宽下 `scrollWidth=375` 无横向溢出，「访问」按钮完整落在卡片内。

**P15 富文本升级（2026-12-02）**：用户希望网站分享像知乎回答那样能写图文，因此把简介从单行纯文本改成富文本：

- **存储**：`0018` 迁移把 `site_links.description` 由 `VARCHAR(300)` 改为 `TEXT`；存的是**清洗后的 HTML**，不是 data URL 单独字段。
- **清洗**：复用 `html_util::sanitize_html()`（与通知、软件资源简介同一套白名单），移除 `<script>` / `on*` 事件属性 / `javascript:` 与 `vbscript:` 链接，保留 `http(s)` 链接与 `data:image/...` 插图；`plain_text()` 用于非空判断与摘要。
- **长度**：**正文纯文本字数与体积均不设常规上限**（P21 移除 5000 字限制、P22 把体积保护放宽到 20 MB）。P22 起四层限制统一对齐：前端导入文件 ≤20 MB → nginx `client_max_body_size 25m` → Axum `RequestBodyLimitLayer 24 MB` → 后端 `desc` 原文 ≤20 MB，保证大 md 文件可完整导入发布；前端 `RichTextEditor` 仍先把插图压到 ≤300 KB。
- **列表性能**：DTO 同时返回完整 `desc`（详情/编辑回填用）与 `excerpt`（纯文本前 120 字，列表卡片用），并带 `richDesc` 标记；卡片渲染纯文本，不会把 `<p>` 之类标签显示出来。
- **详情**：新增路由 `/links/:id`，用 `notice-rich` 样式渲染完整 HTML；页面提供「编辑」（跳 `/links?edit={id}`，列表页读取参数自动回填并展开表单）、「下架」与「访问网站」。卡片标题与「查看全文 →」都指向详情页。
- **验证**：带 `<script>` / `onclick` / `javascript:` 的 HTML 提交后，危险标签与属性全部被剔除，`<strong>` / `<ul>` / `<img>` 保留；`excerpt` 为纯文本；`richDesc=true`；超过 20 MB 的请求体返回 400（P21 起纯文字不受字数限制、P22 起体积上限放宽到 20 MB）；编辑后详情与列表同步；无头 Chrome 截图核对详情页富文本渲染、编辑回填与 390/1440 两档布局均正常；测试数据已清理。

**P16 网址改为选填（2026-12-02）**：实际使用中有些分享是「一个值得一看的站群说明」或「暂时不方便公开链接」，强制填网址会逼用户乱填。改为可选后仍保留质量底线：

- **存储**：`0019` 迁移 `ALTER TABLE site_links ALTER COLUMN url DROP NOT NULL`；`LinkReq.url` 为 `Option<String>`，前端传空串或干脆不传都落到 `NULL`。
- **校验**：`optional_url()` 先 trim，空则返回 `None`；非空仍调用 `normalize_url()`，所以 `ftp://`、无点 host、带 userinfo 等负向用例行为不变。
- **兜底**：`url.is_none() && plain_text(desc).is_empty()` → 400「网址和详细介绍至少填一项，方便别人知道这个站是干什么的」。
- **去重**：`uq_site_links_url` 是普通唯一索引，PostgreSQL 视多个 `NULL` 互不相等，多条无网址分享不会互相冲突；有网址的条目仍照旧去重。
- **前端**：标签改为「网址（选填）」，占位提示「不方便公开可以留空」，去掉 `required` 与「请填写网址」拦截；`payload.url` 传空串由后端归一为 `NULL`。列表卡片对空网址显示「图文介绍」+「看介绍 →」，详情页显示「本条只有图文介绍，没有外链」且隐藏「访问网站」，首页六宫格同样降级为「图文介绍」。编辑回填用 `x.url || ''`，避免受控组件拿到 `null`。
- **顺手修**：详情页分类徽标原样显示 `tools` 这类 slug，改为本地 `CAT_NAMES` 映射成「实用工具」。
- **验证（2026-12-02）**：`url:""` + 富文本正文发布成功，DTO `url: null`，`clicks` / `canEdit` 正常；关键词搜索（`s.url ILIKE` 遇 NULL 只返回 NULL，不影响 OR 链）仍能命中；只填标题的空壳请求返回 400；无头 Chrome 核对列表卡片显示「图文介绍 / 看介绍」、详情页隐藏访问按钮、编辑表单显示「网址（选填）」且输入框为空；测试条目与审计记录已清理，库中 `site_links` 归零。

### 9.4.7 同一部影视多人上传合并（P17）

**需求**：同一部电影/剧集被多位网友上传时收敛为一个资源；每条网盘链接标明是谁提供的；花一次积分后该资源下**所有**链接（含别人贡献的）都能访问，而不是只看其中一条。

**发布链路** `POST /resources`：

1. `CreateResourceReq` 新增 `sourceId`（Publish 页元数据填充时写入豆瓣条目 ID）。`merge_key()` 只对 `movie/series/variety/anime` 生成键：`db:{cat}:{豆瓣数字ID}` 优先，`tt:{cat}:{规范化标题}` 兜底（去括号与 4K/1080P/蓝光/收藏版/中字等版本词，只留中英文数字）。
2. 事务内先 `pg_advisory_xact_lock(hashtext(match_key))`，再查 `status IN ('APPROVED','PENDING') AND deleted_at IS NULL` 的同键资源；命中则走**合并**：不新建资源，把本次全部链接 `INSERT resource_links(... uploader_id = 当前用户)`，`sort` 从 100 起排在原作者链接之后。
3. 合并成功若目标资源已上架，给贡献者发放与发布相同的 +30 积分（`PointReason::Publish`，memo「贡献网盘链接（同片合并）」）并写 `MERGE_RESOURCE` 审计；响应 DTO 带 `merged: true`，前端提示「已合并到《…》，你的链接已加入，所有链接一次解锁」。
4. 未命中则按原流程新建资源，`match_key` 落库；所有链接（含旧单链接字段）都写 `uploader_id`。

**链接归属与下发**：

- `ResourceDto.contributors`：列表/详情批量填充贡献者昵称（去重、按 `sort` 顺序），无链接的旧数据回退到资源作者；详情页未解锁时显示「已合并 N 位网友上传的链接」与贡献者名单。
- `RedeemLink` 新增 `uploader`（`@昵称`）与 `uploaderId`；`redeem_links()` JOIN `users` 逐条解密并回填上传者，`resource_links` 为空时回退 `resource_secrets` 并署资源作者名。
- `redeem()` 的 `resource_secrets` 从「必须存在」改为可选：合并资源即使没有旧兜底行也能兑换；顶层 `extract_code/share_url` 优先取旧兜底，缺失时退回第一条链接。事务与行锁、唯一索引、`change_points` 唯一扣分入口全部保持原样；已解锁重复调用不再扣分。
- `/me/redemptions` 的 `RedemptionItem` 也带 `links`，`refreshMe()` 映射进 `state.redeemed`——修复此前**刷新页面后只显示旧单链接、多网盘链接丢失**的问题。合并后新链接加入时，再次进入详情页即可看到完整列表。

**编辑与权限**：

- `PUT /resources/{id}`：作者可改元数据，但和贡献者一样只允许替换自己上传的那几条链接；普通贡献者的元数据字段全部忽略（编辑页回传的旧值不会覆盖原资源），也不会把资源打回 PENDING；管理员/版主可整理全部链接。
- `GET /me/resources`：`author_id = me OR EXISTS(resource_links.uploader_id = me)`，条目带 `role=我发布的/我贡献的`；`Profile.jsx` 对「我贡献的」隐藏删除按钮。
- `GET /me/resources/{id}`：非管理员（包括资源原作者）都只拿到自己链接的解密明文，避免借编辑接口看到别人的提取码或把别人的链接改成自己的；无 `resource_links` 的旧数据仅作者/管理员可走 `resource_secrets` 兜底。

**验证（2026-12-11）**：迁移到 20；两位普通用户用同一豆瓣 ID 发布同一部片 → 资源总数只 +1（DTO `merged=true`），第二条链接的 `uploader_id` 为贡献者，两位用户都能在「我的资源」看到条目（`role` 分别为「我发布的」「我贡献的」）；第三位用户花 5 积分解锁 → 返回全部 2 条链接且每条带上传者，重复兑换 `cost=0`；`/me/redemptions` 刷新后 2 条链接仍在，无头 Chrome 截图核对未解锁/已解锁两态；贡献者 PUT 只改自己的提取码、提交的新标题与简介被忽略；**普通作者** GET 编辑页只拿到自己那条链接、PUT 也不会删掉贡献者的链接（ADMIN/MODERATOR 按设计可整理全部链接，用管理员账号验证时确实看到并管理两条）；不同 `sourceId` 不合并，标题去掉「4K/收藏版」后兜底合并成功。测试资源、3 个临时账号、审计/积分流水均已清理，账号积分与资源数恢复原状。

### 9.5 管理接口（全部 `require_role(Admin)`）

| Method | Path | 说明 |
|---|---|---|
| GET | `/admin/stats` | 仪表盘：用户数、资源数、VIP 有效数、7 天内到期数、待审数、待处理举报数 |
| **GET** | **`/admin/users?q&role&status&vip&sort&page`** | **用户检索**（含 VIP 状态派生列） |
| GET | `/admin/users/:id` | 详情：资料 + 积分流水 + VIP 授予记录 + 发布/求助汇总 |
| PATCH | `/admin/users/:id` | 改资料 / 调整积分 / 封禁解封（写审计） |
| PATCH | `/admin/users/:id/role` | 提升/降级角色（禁止改自己，见 12.4） |
| **POST** | **`/admin/users/:id/vip`** | **VIP 授予 / 续期 / 指定到期 / 永久 / 撤销** |
| GET | `/admin/vip/grants?q&action&adminId&userId&from&to&page` | 授予流水检索 |
| **GET** | **`/admin/resources?q&category&status&priceType&authorId&includeDeleted&sort&page`** | **资源检索** |
| PATCH | `/admin/resources/:id` | 编辑任意资源（含提取码重设，写审计） |
| POST | `/admin/resources/:id/review` | 审核通过 / 驳回 |
| DELETE | `/admin/resources/:id` | 软删除 |
| POST | `/admin/resources/:id/restore` | 恢复 |
| **GET** | **`/admin/requests?q&category&status&authorId&includeDeleted&sort&page`** | **帖子检索** |
| PATCH / DELETE / POST | `/admin/requests/:id` / `/:id/close` / `/:id/restore` | 编辑 / 软删 / 关闭 / 恢复 |
| DELETE | `/admin/replies/:id` | 删除回答 |
| GET / POST | `/admin/reports` `/admin/reports/:id/resolve` | 举报检索 / 处理（可触发返还） |
| **GET** | **`/admin/audit-logs?q&action&actorId&targetType&from&to&page`** | **审计日志检索** |
| POST | `/admin/bulk/vip` | 批量授予（复用单用户规则，逐条写流水） |

**VIP 授予请求 / 响应示例**

```json
// POST /api/v1/admin/users/{id}/vip
{
  "mode": "extend",
  "days": 90,
  "planSlug": "quarter",
  "reason": "活动补偿"
}
// mode 可选: grant | extend | set_until | permanent | revoke
// set_until 时改传 "until": "2027-06-30T00:00:00Z"
```

```json
// 200
{
  "userId": "…",
  "vipActive": true,
  "vipPermanent": false,
  "vipUntil": "2027-02-26T11:20:00Z",
  "daysRemaining": 90,
  "action": "EXTEND",
  "grantId": "…"
}
```

---

## 10. 管理界面设计（React）

### 10.1 路由与权限守卫

- 新增 `/admin/*`，`AdminLayout` 用 `<RequireAdmin>` 包裹：读取 `GET /me` 的 `role`，非 `ADMIN` 渲染 403 页；后端每个接口仍有 `require_role` 兜底。
- 桌面端左侧栏（仪表盘 / 用户 / VIP 授予 / 资源 / 帖子 / 举报 / 审计）；**手机端沿用现有底部 tab 栏风格**，侧栏收为横向可滚动 chips，不遮挡内容。
- 视觉沿用新粗野主义（黑粗边框 + 硬阴影 + 荧光绿），与现有 8 个页面一致。

### 10.2 通用 `AdminTable`

统一封装，所有列表页复用：

| 区域 | 能力 |
|---|---|
| 检索栏 | 关键词输入（防抖 300ms）、筛选下拉组、重置按钮 |
| 表格 | 列头点击排序（映射 `sort` 枚举）、行内状态徽章、批量勾选 |
| 分页 | 页码 + 每页条数 + 总数显示 |
| 状态 | 加载骨架 / 空态 / 错误重试 |
| 手机端 | 表格转卡片列表，检索栏置顶，筛选折叠为「展开筛选」 |

检索参数与 URL query 同步（如 `/admin/users?q=abc&vip=active&page=2`），刷新可还原、可分享。

### 10.3 用户管理与 VIP 弹窗

- 用户表格列：头像/昵称、用户名、角色徽章、积分/等级、**VIP 徽章 + 到期时间**、状态、注册时间、操作。
- VIP 徽章四态：`永久` / `有效 · 剩 N 天` / `即将到期` / `已过期` / `无`。
- `VipGrantDialog`：
  - 模式选择：按时长授予 / 续期（显示当前到期） / 指定到期日（日期时间选择器，校验必须晚于现在） / 永久 / 撤销
  - 快捷套餐按钮：月(30) / 季(90) / 年(365) / 永久，来自 `vip_plans`
  - 实时预览「操作后到期时间」
  - 必填 `reason`，提交后刷新行内 VIP 徽章并 toast
- 行内其他操作：编辑资料、调整积分（带原因）、封禁/解封、提升为 MODERATOR/ADMIN、查看该用户 VIP 授予流水。

### 10.4 其他管理页

| 页面 | 检索 | 主要操作 |
|---|---|---|
| 仪表盘 | — | 统计卡片 + 待办（待审资源、待处理举报、7 天内到期 VIP） |
| 资源 | 关键词 / 分类 / 状态 / 定价类型 / 作者 | 审核、编辑、改提取码、下架/恢复、跳转前台详情 |
| 帖子 | 关键词 / 分类 / 状态 / 作者 | 关闭、软删/恢复、查看回答、删回答 |
| 举报 | 关键词 / 状态 | 处理（可选全额返还积分）、忽略 |
| VIP 授予流水 | 关键词 / 操作类型 / 管理员 / 日期区间 | 只读，导出 CSV |
| 审计日志 | 关键词 / 操作类型 / 操作人 / 日期区间 | 只读，展开 `meta` JSON |

---

## 11. 运行环境与编排

| 服务 | 镜像 | 端口 | 说明 |
|---|---|---|---|
| `db` | postgres:16-alpine | 容器 5432；宿主仅 `127.0.0.1:5433` 可选 | 命名卷 `pgdata`；不对公网暴露 |
| `api` | 自建（rust:1.100-slim-bookworm 构建 → debian:bookworm-slim 运行） | 容器 3001；宿主 `127.0.0.1:3002` 调试 | 依赖 db healthcheck；非 root（UID 10001）运行；不与宿主机 `cargo run` 的 3001 冲突；命名卷 `uploads` 挂到 `/app/uploads` 存头像 |
| `web` | 自建（node:20-alpine 构建 → nginx:alpine 运行，P18） | 宿主 8080 → 容器 80 | 构建阶段在容器内 `npm ci && npm run build`，运行镜像只含 `dist` + nginx 配置；宿主机不再挂载 `dist`，`/api` 反代 api:3001 |

- 同一内部网络，`db` 不对外；`TZ=Asia/Shanghai`，DB `timezone=UTC`，日期字段由应用层按站点时区计算。
- **compose 中所有变量均为 `${VAR:-默认值}`**：不带 `.env` 执行 `docker compose up -d` 即可启动，数据库默认密码 `<本地数据库口令>`；需要覆盖时放 `.env` 或导出环境变量。详见 6.5.1。
- `Dockerfile` 两阶段构建，`SQLX_OFFLINE=true` 无需构建期连库；迁移由 `sqlx::migrate!` 编译进二进制。运行态**不执行 `apt-get`**：容器内仅连内网 PostgreSQL，无需 CA 证书或出站 HTTPS，因此镜像构建不依赖 `deb.debian.org`（规避宿主静态代理在容器内不可达的问题）；非 root 直接用数值 UID `10001:10001`，无需 `useradd`。
- 启动顺序：`db` 初始化角色 → `api` 跑 `sqlx migrate run` → 首次执行 seed → `web`。
- 全部使用命名卷 / 相对路径，规避 Windows 宿主机挂载问题。
- **上传目录用命名卷而不是 bind mount**：bind 挂载时目录属主是宿主机用户，容器内 UID 10001 无法写入；命名卷首次创建会继承镜像里 `/app/uploads` 的属主（Dockerfile 已 `chown 10001:10001`），因此可直接写入，且 `docker compose up -d` 重建容器不丢头像。备份头像时用 `docker run --rm -v panyou_uploads:/data ...` 导出即可。
- **容器内的上传路径用独立变量 `UPLOAD_DIR_CONTAINER`**（默认 `/app/uploads`）：根目录 `.env` 里的 `UPLOAD_DIR=./uploads` 是给本机 `cargo run` 用的，共用同名变量会被 Compose 插值污染（同 `DOUBAN_PROVIDER_CONTAINER` 的处理）。

---

## 12. 安全设计清单

| # | 措施 | 落点 |
|---|---|---|
| 1 | 提取码加密存储 + 事务成功后才下发 | `resource_secrets` + `crypto.rs` |
| 2 | 提取码不出现在前端源码、列表/详情响应、日志 | 清理 `data.js` + SELECT 白名单 + 日志脱敏 |
| 3 | 密码 argon2id | `password.rs` |
| 4 | 双令牌 access 15m / refresh 7d，refresh 可撤销 | `refresh_tokens` |
| 5 | 默认账号名禁用 + 大小写/变体黑名单 | `reserved.rs` + 6.1 |
| 6 | 最小权限：app 账号无 DDL，流水/授予/审计只读追加 | 6.2 |
| 7 | 全量入参校验 + 排序白名单 + `push_bind` 参数化 | serde/validator + `SearchParams` |
| 8 | 软删除：公开查询恒带 `deleted_at IS NULL` | 部分索引 + 仓储层统一封装 |
| 9 | 越权：所有 `:id` 校验归属；admin 路由统一 `require_role` | middleware |
| 10 | 封禁用户即时失效：JWT 校验时查 `status` | `CurrentUser` extractor |
| 11 | 限流：登录/注册/签到/兑换/管理接口分级 | `governor` |
| 12 | CORS 白名单 + 请求体大小限制 + 超时 | tower-http |
| 13 | 密钥仅环境变量，`.env` 不入库，启动 fail-fast | `env.rs` + `.gitignore` |
| 14 | 审计：兑换、审核、VIP 授予、用户变更、角色变更、删除全部留痕 | `audit_logs`（append-only） |
| 15 | 日志脱敏：不打印密码、token、提取码 | tracing 拦截层 |
| 16 | 请求体上限分层：前端预检（图片压缩）→ Axum `RequestBodyLimitLayer` 4 MB → nginx `client_max_body_size 6m` | 公告富文本与评论的 base64 图片链路 |
| 17 | 富文本入库前白名单清洗（`sanitize_html`） | 公告 / 资源简介，防存储型 XSS |
| 18 | 互动通知只发本人：收件人来自数据库归属（评论作者 / 资源作者），不接受前端传 recipient | `engagement.rs` / `requests.rs` |
| 19 | 头像上传：MIME 白名单 + 文件头嗅探 + 解码体积上限（512 KB）+ 服务端生成文件名 | `routes/uploads.rs` |
| 20 | 上传文件读取只放行 `[0-9a-zA-Z._-]` 文件名、拒绝 `..`，防路径穿越；不执行任何上传内容 | `serve_avatar` |
| 21 | 网站分享的 URL 只接受 http(s)，禁 userinfo、空白/无点 host，服务端规范化后入库 | `routes/links.rs::normalize_url` |
| 22 | 分类 / 图标 / 配色全部白名单，重复网址靠数据库部分唯一索引去重，编辑删除校验作者归属 | `routes/links.rs` |

### 12.4 管理员自我保护规则（防权限逃逸）

- ADMIN **不能修改自己的 `role`**（避免误操作导致系统无管理员）
- ADMIN **不能封禁 / 软删除自己**
- 系统保证至少存在 1 个 `status=ACTIVE AND role=ADMIN` 账号；降级/封禁最后一个管理员时返回 `422 LAST_ADMIN_PROTECTED`
- 角色变更、VIP 授予、积分调整强制填写 `reason` 并写审计
- 首个管理员账号密码随机生成、打印一次、首次登录强制修改

---

## 13. 前端改造

`store.jsx` **对外方法名不变**（页面组件零改动），内部改调 API：

| 现有方法 | 改为 | 备注 |
|---|---|---|
| `state.user/points/isVip` | `GET /me`（派生 VIP 状态） | 移除 localStorage |
| `addPoints(delta,title)` | **移除** | 前端不得自行加分 |
| `checkin()` | `POST /checkins` | 返回 reward / streak / 新余额 |
| `toggleFavorite(id)` | `POST/DELETE /resources/:id/favorite` | 乐观更新 + 失败回滚 |
| `redeem(resource)` | `POST /resources/:id/redeem` | 成功后才有提取码；不足展示 shortfall |
| `setVip(v)` | **移除演示开关** | VIP 只能由管理员授予 |
| `updateName` / `addRequest` / `addResource` | `PATCH /me` / `POST /requests` / `POST /resources` | 发布后审核中，不即时加分 |
| `state.history/redeemed/myResources/myRequests/checkinDays` | 对应 `GET /me/*` 与 `/checkins/calendar` | |

其他：

- `data.js` 仅保留 `CATEGORIES` 图标/配色；删除全部 `code` 字段与 `RESOURCES/REQUESTS/...` 静态数据。
- 新增登录 / 注册页与路由；`api/types.ts` 由 OpenAPI 生成，CI 校验无 diff。
- `api/client.js` 统一 token 注入、401 自动 refresh、错误 toast、loading。
- `api/public.js` 新增 `metadataApi.config/search/detail`；`Publish.jsx` 按分类白名单条件渲染影视元数据面板。
- 全站补加载态 / 空态 / 错误态；保持现有 390/768/1440 三断点响应式与手机底部栏、毛玻璃导航。

### 13.1 布局与消息页改造（P11 增量）

| 项 | 做法 | 说明 |
|---|---|---|
| 页脚贴底 | `index.css` 给 `#root { display:flex; flex-direction:column; min-height:100vh }`；`Layout` 根 `min-h-screen flex flex-col`，`main` 加 `flex-1` | 内容多时页脚自然在底部，内容少时也不会浮到屏幕中间（此前只在 `min-h-screen` 上做，剩余高度没分配，页脚被挤到中间） |
| 新增路由 | `/notifications`（列表，双 tab）、`/notifications/:id`（公告详情，进页标记已读） | 公告支持富文本正文与长图 |
| 铃铛未读 | `GET /notifications/unread` 拉总数；监听 `panyou:notifications-read` 事件即时刷新 | 读一条/全部已读后不刷新页面就能消红点 |
| 首页公告 | 只渲染未读公告，默认平铺 2 条 + 「还有 N 条通知，展开查看」 | 避免公告占掉首页半屏或越读越满 |
| 富文本图片 | `image.js` 的 `imageFileToDataUrl()`：canvas 等比压缩（最长边 1280，JPEG 逐级降质 ≤300 KB），GIF 原样限 1 MB | 粘贴截图是请求体超限的主要来源 |
| 评论区 | 点赞按钮组件（乐观更新 + 失败回滚）、删除按钮（本人或 ADMIN / MODERATOR） | 与后端 `likes` / `liked` / `DELETE` 接口对应 |
| 头像上传 | 「账号设置」去掉头像 URL 输入框，改为本地选图：`avatarFileToDataUrl()` 居中裁方 + 压到 256×256/≤120 KB → `POST /me/avatar`；附「更换头像」「恢复默认头像」 | 用户不用再找图床；上传成功用返回的 `/me` 直接刷新预览与全局头像 |
| 下载量下线 | 详情页统计块 / 相关推荐 / 我的收藏 / 后台表格 / 首页标签统一改展示**点击量**与**兑换数**；「下载最多」标签改名「点击最多」，后台「下载」列与排序项删除 | 下载发生在第三方网盘，站内数字只能是假的（见 9.4.5） |
| 网站分享 | 新页 `/links`：分类胶囊 + 搜索 + 三种排序 + 卡片网格 + 发布/编辑表单；导航与手机底栏加入口，首页加六宫格预览 | 分享好站无需图床或第三方服务，点「访问」直达外链 |
| 网站富文本 | 发布/编辑表单复用 `RichTextEditor`（加粗/斜体/下划线/列表/清格式/插图，图片前端压至 300 KB）；新增 `/links/:id` 详情页用 `notice-rich` 渲染完整图文，列表卡片只显示纯文本摘要 | 知乎式图文介绍，能贴图说明网站怎么用；卡片不会被大段 HTML 撑破 |
| 静态缓存 | nginx `location /` 加 `expires -1`，`client_max_body_size 6m` | 防止改版后浏览器仍用旧 bundle，导致「改了看不到效果」 |


---

## 14. 实施阶段与验收标准

| 阶段 | 任务 | 主要产出 | 验收标准 |
|---|---|---|---|
| P1 | 骨架与编排 | `server/` Cargo 工程、Axum Router、Dockerfile、compose、`.env.example`、`init-roles.sh`、nginx | `docker compose up -d` 三服务健康；PG 中只有带随机后缀的 `panyou_*` 账号，无 postgres/admin/root；应用角色无法 `CREATE TABLE`；`GET /health` 200 |
| P2 | 迁移与种子 | 全部 DDL、`sqlx migrate`、`.sqlx/`、seed（含首个 ADMIN） | `migrate run` 成功；17 张表 + 约束索引齐全；提取码库中为密文；`keeper_*` 可登录且强制改密 |
| P3 | 认证与角色 | 注册/登录/刷新/改密、JWT、argon2、黑名单、封禁、三级角色中间件 | `admin`/`root`/`AdMiN` 注册均被拒；非 ADMIN 访问 `/admin/*` 一律 403；封禁用户 token 立即失效 |
| P4 | 积分与兑换事务 | 签到、流水、兑换、审核加分、采纳、邀请 | 并发 10 次兑换只扣一次；积分不足 402 且无流水；同日二次签到 409；`point_ledger` 无法 UPDATE |
| P5 | 业务查询 + 管理 API | 公开接口 + 全部 `/admin/*`（含 9.2 检索规范） | 列表/详情响应均不含 `extractCode`；六类管理列表的 q/筛选/排序/分页均生效；越权返回 403 |
| P6 | **VIP 管理** | 授予/续期/指定到期/永久/撤销 + 流水 + 到期判定 | 设为过去时间返回 422；到期后 `vip_active` 自动 false 且 `COIN` 恢复扣费；`extend` 基于旧到期叠加；每次操作有 `vip_grants` + 审计记录 |
| P7 | **管理界面（React）** | `/admin/*` 七个页面 + `AdminTable` + `VipGrantDialog` | 每个列表可检索、筛选、排序、分页；检索参数同步 URL；VIP 弹窗预览到期时间正确；非管理员看到 403；手机端不遮挡、无横向溢出 |
| P8 | 前端接入与联调 | `api/`、`store.jsx` 改造、登录注册页、全站联调 | 前端源码全局搜索无 `a8k2` 等明文码；登录→签到→兑换→查看提取码全链路打通；VIP 用户免积分；三断点无溢出 |
| P9 | **零配置编排 + 邮箱注册 + 人机验证** | compose 全量默认值（DB 默认密码 `<本地数据库口令>`）、`0003_email_captcha.sql`、`captcha.rs`、`mailer.rs`、注册接口与前端注册页改造 | 无 `.env` 时 `docker compose config` 可解析且默认密码为 `<本地数据库口令>`；图形验证码 SVG 无 `<text>`、答案不落库、一次性；邮箱验证码明文不落库、同事务消费、不可复用；生产缺 SMTP 拒绝启动；API 20/20 + 浏览器 18/18 通过 |
| P10 | **影视元数据填充（按分类条件启用）** | `metadata.rs` 三级数据源 + `/metadata/*` 接口 + 图片代理；`Publish.jsx` 条件面板；发布字段映射修正 | 白名单仅 4 个影视分类；音乐/电子书/软件无面板且接口返回 400；`mobile` 实测返回真实评分与剧情简介；外部源失败自动回退内置库；图片代理解决 418 防盗链；生产禁止 `mobile`；发布可真实落库 |
| P11 | **站务公告详情 + 互动通知 + 评论点赞 + 网盘筛选** | `0013` 互动通知表、`0014` 评论点赞表、`0015` 点赞通知去重索引；`notifications.rs` 详情/已读/互动消息；`engagement.rs` 点赞与软删除；`netdisk.js` 11 家网盘；`/notifications` 页 | 公告可由游客查看且能进详情；评论/回复/求贴回复/采纳/点赞五类通知各自命中正确收件人；**点赞只通知评论作者**，取消与自赞不发，重复点赞不刷屏；铃铛未读数 = 公告未读 + 互动未读；网盘多值筛选生效；页脚在所有页面贴底 |
| P12 | **本地上传头像** | `routes/uploads.rs`（上传 / 删除 / 读取三个接口）、`UPLOAD_DIR` + 命名卷 `uploads`、`image.js` 的 `avatarFileToDataUrl()`、`Profile.jsx` 选图 UI | 选本地图片即可换头像，无需填写 URL；服务端按文件头校验格式、限 512 KB、文件名服务端生成；换头像旧文件自动删除、恢复默认后文件与字段都清空；URL 带 `immutable` 缓存；路径穿越与伪装格式请求均被拒 |
| P13 | **下线下载量口径** | 迁移 `0016_drop_resource_downloads.sql`；`models.rs` 删 `downloads` 列与 DTO 字段；`me.rs` / `catalog.rs` / `search.rs` / `seed.rs` 同步清理；前端改展示点击量与兑换数 | 库中不再有 `resources.downloads`；`/resources`、`/me/resources`、`/stats`、`/admin/resources` 均不返回该字段；按下载排序不再可用；页面任意位置不出现下载量；采纳奖励文案与实际发放（+40）一致 |
| P14 | **网站分享模块** | 迁移 `0017_site_links.sql`；`routes/links.rs` 八接口；`Links.jsx` 页面 + 发布/编辑表单；导航与首页入口 | 登录用户可发布、编辑与下架自己的网站；游客只读且 `canEdit=false`；分类/图标/配色白名单、URL 规范化去重、重复发布返回 409；点击计数原子递增并支持「访问最多」排序；跨用户编辑删除返回 403 |
| P15 | **网站分享富文本与详情页** | 迁移 `0018_site_links.sql`；`links.rs` 接入 `sanitize_html` / `plain_text`，DTO 增 `excerpt` / `richDesc`；`RichTextEditor` 接入发布表单；新增 `/links/:id` 详情页与 `?edit=` 回填 | 支持加粗/列表/插图的图文简介，XSS 标签与危险属性被剔除；列表只显示纯文本摘要；详情页全文渲染；超长正文返回 400，编辑回填与跨页跳转正常 |
| P16 | **网站分享网址改为选填** | 迁移 `0019_site_links_url_optional.sql`；`LinkReq.url` → `Option<String>` + `optional_url()` 归一；`validate()` 增「网址与正文至少一项」组合校验；`Links.jsx` `/LinksDetail.jsx` / `Home.jsx` 兼容空网址 | 留空可发布且 `url` 返回 `null`；有网址时仍严格校验并去重；空网址卡片显示「图文介绍 / 看介绍」、详情页隐藏访问按钮；仅标题的空壳请求返回 400 |
| P17 | **同片多人上传合并 + 链接上传者** | 迁移 `0020_resource_merge.sql`（`resources.match_key`、`resource_links.uploader_id`）；`merge_key()` + 咨询锁合并分支；`RedeemLink.uploader/uploaderId`、`ResourceDto.contributors`、`/me/redemptions.links`；`update()` / `me` 只动自己链接；详情页逐条展示上传者 | 同一部片两人上传只产生一个资源且含两条链接；每条链接显示上传者；花一次积解开全部链接、重复兑换不扣分；刷新页面链接仍在；贡献者只能编辑自己的链接、看不到他人明文；不同片不误合并 |
| P19 | **网站分享写作页（知乎风格）** | 新增 `react-app/src/pages/LinkWrite.jsx` 与 `/links/write` 路由；`Links.jsx` / `LinksDetail.jsx` 入口改为跳转写作页；`RichTextEditor` 加 `writing` 模式；`index.css` 加 `.write-*` 样式 | 顶部 sticky 发布栏、大标题输入、白纸正文区、右侧文章设置与卡片预览全部正常；发布/编辑走同一接口，编辑模式标题/网址/标签/图标/配色/正文完整回填；390/1440 两档无横向溢出；⌘/Ctrl+Enter 可发布 |
| P20 | **编辑器工具栏全套扩展** | `RichTextEditor.jsx` 加撤销/重做/清除格式/标题/加粗/斜体/列表/链接/图片/表情快捷栏；「更多」两列菜单含目录、引用、分割线、代码块、注释、表格、公式、附件、导入、MD 语法输入、草稿备份/恢复、帮助；`mdToHtml()` 轻量转换；`index.css` 加 `.write-tool-menu` / `.write-dialog` 与块级样式 | 更多菜单 16 项一屏可见（600px 两列）；MD 输入转成 `h1/strong/em/ul` 等标签；草稿写入 localStorage 并可恢复；图片仍压到 300 KB；**不提供视频功能**（用户服务器存储有限，且不做外部直链插入）；后端清洗规则不变 |
| P21 | **网站分享正文取消字数上限** | `routes/links.rs` 移除清洗后纯文本 ≤5000 字校验；`LinkWrite.jsx` 删除 `wordLimit` 与「正文最多 5000 字」提示，保留实时字数显示 | 提交超过 5000 字的纯文字正文发布成功、详情完整保存；XSS 白名单清洗不变 |
| P22 | **导入 md 大文件不再被截断** | 前端 `RichTextEditor` 导入上限 2 MB → 20 MB；Axum 显式 `DefaultBodyLimit::max(24MB)` 覆盖 `Json` extractor 默认 2 MB（`RequestBodyLimitLayer` → 25 MB）；nginx `client_max_body_size` 6m → 25m；后端 `desc` 原文 800 KB → 20 MB | 导入超过原 2 MB 的 md/html/txt 可完整进入正文并发布成功；四层限制层层对齐无短板；20 MB 以上极端请求仍被拦截；XSS 白名单清洗不变 |

**跨阶段验收**：`cargo test` 覆盖兑换并发、签到幂等、积分不足、VIP 到期、越权访问、黑名单、最后一个管理员保护、验证码摘要与图形无明文、元数据白名单/图片域名白名单/卡片解析；`docker compose up -d` 从零启动即可完整运行；CI 校验 `types.ts` 无过期 diff（`.sqlx/` 因改用动态查询不产出，见 0.5 偏离说明）。

---

## 15. 风险与待确认项

| # | 事项 | 建议 | 状态 |
|---|---|---|---|
| R1 | 分类数量：原型 7 类 vs 早期 9 类方案 | 以现有 React 原型为准，保持 7 类 | 待确认 |
| R2 | VIP 模块保留（原型有，早期方案无） | 保留，且按本版做完整到期模型 | **已按用户要求扩展** |
| R3 | 积分规则（原型 5–30 签到、按 price 兑换）vs 早期定稿（+15、固定 −5） | 以原型为准，见 8.1 | 待确认 |
| R4 | 悬赏积分是否从发帖人扣除转给回答者 | 本期简化为平台固定 +40，不做转账 | 待确认 |
| R5 | refresh token 存储 | 服务端 `refresh_tokens` 表 + 前端 sessionStorage | 待确认 |
| R6 | 提取码密钥轮换 | 已预留 `key_version`，本期不做自动轮换 | 已知限制 |
| R7 | 中文检索 | `pg_trgm` 对中文效果一般；后续可接 zhparser / pgroonga | 已知限制 |
| R8 | 前端演示 1,260 积分 | 不迁移，新用户从 0 开始 | 待确认 |
| R9 | 等级称号阈值 | 沿用原型 Lv.4「分享达人」，阈值表可后补 | 待确认 |
| R10 | 真实支付 | 本期不接，VIP 仅管理员授予 | 已知限制 |
| R11 | Rust 编译期 SQL 校验与迁移联动 | 每次迁移后必须 `cargo sqlx prepare` 并入库，纳入 CI | 流程约束 |

---

## 16. 评审通过后的第一步

按 P1 执行：用 `cargo init` 建 `server/`，装配最小 Axum Router（`/health`）+ `AppState(PgPool)`，写 `docker-compose.yml` 与 `init-roles.sh`，用占位密码起一次 PG，验证 6.1 的账号分层与 6.2 的最小权限授权确实生效，再进入 P2 写迁移。
