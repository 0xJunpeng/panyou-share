-- 0006: 站点设置表（键值对，管理员可在线调整站点行为）
-- 当前用途：resource_review_required = true/false，控制发布资源是否需要人工审核
CREATE TABLE IF NOT EXISTS site_settings (
    key         TEXT PRIMARY KEY,
    value       TEXT NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO site_settings (key, value) VALUES
    ('resource_review_required', 'true')
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------- 授权（按前缀动态匹配）
DO $grants$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles
           WHERE rolname LIKE 'panyou_app%' AND rolcanlogin AND NOT rolsuper
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON site_settings TO %I', r.rolname);
  END LOOP;
END
$grants$;
