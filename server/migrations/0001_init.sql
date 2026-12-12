-- 0001_init.sql — 盘友圈全量 schema
-- 由迁移账号（PG_MIGRATOR_USER，带随机后缀）执行；超级用户（POSTGRES_USER）
-- 在 docker/postgres/init-roles.sh 中预建扩展与最小权限角色。

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE user_role    AS ENUM ('USER','MODERATOR','ADMIN');
CREATE TYPE user_status  AS ENUM ('ACTIVE','SUSPENDED');
CREATE TYPE res_status   AS ENUM ('PENDING','APPROVED','REJECTED');
CREATE TYPE price_type   AS ENUM ('COIN','VIP','FREE');
CREATE TYPE req_status   AS ENUM ('OPEN','SOLVED','CLOSED');
CREATE TYPE point_reason AS ENUM ('CHECKIN','PUBLISH','ADOPT','INVITE','COMMENT','BROWSE',
                                  'DOWNLOAD_MILESTONE','REDEEM','REFUND','ADMIN_ADJUST','VIP_GRANT');
CREATE TYPE vip_action   AS ENUM ('GRANT','EXTEND','SET_UNTIL','PERMANENT','REVOKE','EXPIRE');

-- ---------------------------------------------------------------- 用户 / VIP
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
  vip_until             TIMESTAMPTZ,
  vip_permanent         BOOLEAN      NOT NULL DEFAULT false,
  vip_plan_slug         VARCHAR(32),
  must_change_password  BOOLEAN      NOT NULL DEFAULT false,
  invite_code           VARCHAR(16)  NOT NULL UNIQUE,
  invited_by            UUID REFERENCES users(id),
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_users_vip_until     ON users (vip_until) WHERE vip_until IS NOT NULL;
CREATE INDEX idx_users_username_trgm ON users USING gin (username_lower gin_trgm_ops);
CREATE INDEX idx_users_nickname_trgm ON users USING gin (nickname gin_trgm_ops);
CREATE INDEX idx_users_role_status   ON users (role, status);
CREATE INDEX idx_users_created       ON users (created_at DESC);

CREATE TABLE vip_grants (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id     UUID NOT NULL REFERENCES users(id),
  user_id      UUID NOT NULL REFERENCES users(id),
  action       vip_action NOT NULL,
  plan_slug    VARCHAR(32),
  days         INTEGER,
  before_until TIMESTAMPTZ,
  after_until  TIMESTAMPTZ,
  before_perm  BOOLEAN,
  after_perm   BOOLEAN,
  reason       VARCHAR(200) NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_vip_grants_user  ON vip_grants (user_id, created_at DESC);
CREATE INDEX idx_vip_grants_admin ON vip_grants (admin_id, created_at DESC);

CREATE TABLE refresh_tokens (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  user_agent VARCHAR(200),
  ip         VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_refresh_user ON refresh_tokens (user_id);

-- ---------------------------------------------------------------- 积分 / 签到
CREATE TABLE checkins (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  check_date DATE NOT NULL,
  streak_day SMALLINT NOT NULL CHECK (streak_day BETWEEN 1 AND 7),
  reward     INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, check_date)
);
CREATE INDEX idx_checkins_user ON checkins (user_id, check_date DESC);

CREATE TABLE point_ledger (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta         INTEGER NOT NULL,
  reason        point_reason NOT NULL,
  balance_after INTEGER NOT NULL,
  ref_type      VARCHAR(32),
  ref_id        UUID,
  memo          VARCHAR(128),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_ledger_user ON point_ledger (user_id, created_at DESC);

-- ---------------------------------------------------------------- 分类 / 资源
CREATE TABLE categories (
  slug  VARCHAR(32) PRIMARY KEY,
  name  VARCHAR(32) NOT NULL,
  icon  VARCHAR(64) NOT NULL,
  color VARCHAR(64),
  bg    VARCHAR(32),
  sort  SMALLINT NOT NULL DEFAULT 0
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
  downloads     INTEGER NOT NULL DEFAULT 0,
  rating        REAL NOT NULL DEFAULT 0,
  reject_reason VARCHAR(200),
  deleted_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at   TIMESTAMPTZ,
  legacy_key    VARCHAR(16) UNIQUE        -- 对应前端 r1..r8，便于平滑接入
);
CREATE INDEX idx_res_list       ON resources (status, category_slug, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_res_downloads  ON resources (status, downloads DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_res_author     ON resources (author_id);
CREATE INDEX idx_res_title_trgm ON resources USING gin (title gin_trgm_ops);

CREATE TABLE resource_secrets (
  resource_id      UUID PRIMARY KEY REFERENCES resources(id) ON DELETE CASCADE,
  extract_code_enc TEXT NOT NULL,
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
  UNIQUE (user_id, resource_id)
);

-- ---------------------------------------------------------------- 求助 / 举报 / 套餐 / 审计
CREATE TABLE requests (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_slug VARCHAR(32) NOT NULL REFERENCES categories(slug),
  author_id     UUID NOT NULL REFERENCES users(id),
  title         VARCHAR(200) NOT NULL,
  description   TEXT NOT NULL,
  reward        INTEGER NOT NULL DEFAULT 0,
  status        req_status NOT NULL DEFAULT 'OPEN',
  adopted_reply_id UUID,
  deleted_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  legacy_key    VARCHAR(16) UNIQUE
);
CREATE INDEX idx_req_list       ON requests (status, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_req_title_trgm ON requests USING gin (title gin_trgm_ops);

CREATE TABLE request_replies (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  author_id  UUID NOT NULL REFERENCES users(id),
  body       TEXT NOT NULL,
  is_adopted BOOLEAN NOT NULL DEFAULT false,
  likes      INTEGER NOT NULL DEFAULT 0,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_reply_req ON request_replies (request_id, created_at);

CREATE TABLE vip_plans (
  slug        VARCHAR(32) PRIMARY KEY,
  name        VARCHAR(32) NOT NULL,
  description VARCHAR(64) NOT NULL,
  price       INTEGER NOT NULL,
  days        INTEGER NOT NULL,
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
  status      VARCHAR(16) NOT NULL DEFAULT 'OPEN',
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
  action      VARCHAR(48) NOT NULL,
  target_type VARCHAR(32),
  target_id   UUID,
  ip          VARCHAR(64),
  meta        JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_action ON audit_logs (action, created_at DESC);
CREATE INDEX idx_audit_actor  ON audit_logs (actor_id, created_at DESC);
CREATE INDEX idx_audit_meta   ON audit_logs USING gin (meta);

-- ---------------------------------------------------------------- 最小权限授权
-- 应用角色名带随机后缀（如 panyou_app_aa7101f423），不能硬编码。
-- 按前缀动态匹配可登录的非超级用户角色，逐个授权；无匹配时静默跳过，
-- 保证本地开发/纯净 PG 环境下迁移也能执行。
DO $grants$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT rolname FROM pg_roles
    WHERE rolname LIKE 'panyou_app%' AND rolcanlogin AND NOT rolsuper
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', r.rolname);
    EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', r.rolname);
    EXECUTE format('REVOKE UPDATE, DELETE ON point_ledger, vip_grants, audit_logs FROM %I', r.rolname);
  END LOOP;
END
$grants$;
