-- 互动消息：评论 / 回复等定向通知（区别于管理员全员公告 notifications）
CREATE TABLE IF NOT EXISTS user_notifications (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  -- COMMENT：有人评论了我的资源；REPLY：有人回复了我的评论
  kind         VARCHAR(24) NOT NULL,
  resource_id  UUID REFERENCES resources(id) ON DELETE CASCADE,
  comment_id   UUID REFERENCES resource_comments(id) ON DELETE CASCADE,
  title        VARCHAR(200) NOT NULL,
  body         TEXT NOT NULL DEFAULT '',
  link         TEXT NOT NULL DEFAULT '',
  read_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 收件箱查询：按收件人取未读/最新
CREATE INDEX IF NOT EXISTS idx_user_notifications_inbox
  ON user_notifications (recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_notifications_unread
  ON user_notifications (recipient_id) WHERE read_at IS NULL;

DO $grants$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles
           WHERE rolname LIKE 'panyou_app%' AND rolcanlogin AND NOT rolsuper
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON user_notifications TO %I', r.rolname);
  END LOOP;
END
$grants$;
