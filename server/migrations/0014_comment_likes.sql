-- 评论点赞：一条评论同一个用户只能赞一次（主键天然去重）
CREATE TABLE IF NOT EXISTS resource_comment_likes (
  comment_id UUID NOT NULL REFERENCES resource_comments(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_comment_likes_comment ON resource_comment_likes (comment_id);
CREATE INDEX IF NOT EXISTS idx_comment_likes_user ON resource_comment_likes (user_id);

DO $grants$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles
           WHERE rolname LIKE 'panyou_app%' AND rolcanlogin AND NOT rolsuper
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON resource_comment_likes TO %I', r.rolname);
  END LOOP;
END
$grants$;
