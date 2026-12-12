-- 互动消息新增 kind = 'LIKE'：有人赞了我发布的评论
-- （0013 的 kind 注释只列了 COMMENT / REPLY，实际为 VARCHAR(24) 无 CHECK，故无需改表结构）
COMMENT ON TABLE user_notifications IS
  '互动消息：COMMENT=评论我的资源；REPLY=回复我的评论；WANT_REPLY=回复我的求资源帖；ADOPT=我的回答被采纳；LIKE=赞了我的评论';

-- 同一个人对同一条评论的重复点赞（取消后再赞）只在「未读」状态下保留一条，
-- 避免反复点赞刷屏；已读后再次点赞可以重新提醒。
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_notifications_like_unread
  ON user_notifications (recipient_id, actor_id, comment_id)
  WHERE kind = 'LIKE' AND read_at IS NULL;
