-- 消息通知：管理员发布，全员可见；可按用户记录已读；置顶优先展示
CREATE TABLE IF NOT EXISTS notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id   UUID NOT NULL REFERENCES users(id),
  title       VARCHAR(100) NOT NULL,
  body        TEXT NOT NULL,
  pinned      BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_notifications_list
  ON notifications (deleted_at, pinned DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS notification_reads (
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  notification_id UUID NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  read_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, notification_id)
);

-- 在线用户：认证请求时更新心跳，5 分钟内有心跳视为在线
CREATE TABLE IF NOT EXISTS active_sessions (
  user_id    UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_seen  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 验证码表过期数据清理用索引
CREATE INDEX IF NOT EXISTS idx_verification_codes_expires
  ON verification_codes (expires_at);

DO $grants$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles
           WHERE rolname LIKE 'panyou_app%' AND rolcanlogin AND NOT rolsuper
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON notifications, notification_reads, active_sessions TO %I', r.rolname);
  END LOOP;
END
$grants$;
