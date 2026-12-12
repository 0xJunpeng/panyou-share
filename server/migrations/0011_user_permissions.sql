-- 用户细粒度权限：管理员可按用户单独关闭某些功能；缺省允许（无记录即全部允许）
CREATE TABLE IF NOT EXISTS user_permissions (
  user_id       UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  can_publish   BOOLEAN NOT NULL DEFAULT true,  -- 发布资源
  can_request   BOOLEAN NOT NULL DEFAULT true,  -- 发布求助帖
  can_comment   BOOLEAN NOT NULL DEFAULT true,  -- 评论/回复
  can_redeem    BOOLEAN NOT NULL DEFAULT true,  -- 兑换提取码
  can_favorite  BOOLEAN NOT NULL DEFAULT true,  -- 收藏
  can_message   BOOLEAN NOT NULL DEFAULT true,  -- 站内私信（预留）
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by    UUID REFERENCES users(id) ON DELETE SET NULL
);

DO $grants$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles
           WHERE rolname LIKE 'panyou_app%' AND rolcanlogin AND NOT rolsuper
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON user_permissions TO %I', r.rolname);
  END LOOP;
END
$grants$;
