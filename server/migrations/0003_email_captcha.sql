-- 0003_email_captcha.sql — 邮箱注册 + 邮箱验证码 + 人机验证挑战
-- 由迁移账号执行；新表必须对应用角色（panyou_app_*）具备完整 CRUD（需消费/清理）。

-- ---------------------------------------------------------------- users 增加邮箱
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email          VARCHAR(254),
  ADD COLUMN IF NOT EXISTS email_lower    VARCHAR(254),
  ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT false;

-- 部分唯一索引：允许种子账号为 NULL，同时保证注册邮箱唯一
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
  ON users (email_lower) WHERE email_lower IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_email_trgm
  ON users USING gin (email_lower gin_trgm_ops);

-- ---------------------------------------------------------------- 邮箱验证码
-- 只存 code_hash（SHA-256 + 服务端 pepper），明文不落库；一次性、可过期、限尝试次数。
CREATE TABLE IF NOT EXISTS verification_codes (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email        VARCHAR(254) NOT NULL,
  purpose      VARCHAR(24)  NOT NULL DEFAULT 'REGISTER',
  code_hash    TEXT         NOT NULL,
  expires_at   TIMESTAMPTZ  NOT NULL,
  consumed_at  TIMESTAMPTZ,
  attempts     SMALLINT     NOT NULL DEFAULT 0,
  ip           TEXT,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_vcodes_lookup
  ON verification_codes (email, purpose, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vcodes_expiry
  ON verification_codes (expires_at);

-- ---------------------------------------------------------------- 人机验证挑战
-- 答案哈希存储；通过后立即作废，防止一次挑战批量调接口。
CREATE TABLE IF NOT EXISTS captcha_challenges (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  answer_hash  TEXT        NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  consumed_at  TIMESTAMPTZ,
  attempts     SMALLINT    NOT NULL DEFAULT 0,
  ip           TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_captcha_expiry
  ON captcha_challenges (expires_at);

-- ---------------------------------------------------------------- 授权（按前缀动态匹配）
DO $grants$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles
           WHERE rolname LIKE 'panyou_app%' AND rolcanlogin AND NOT rolsuper
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON verification_codes, captcha_challenges TO %I', r.rolname);
  END LOOP;
END
$grants$;
