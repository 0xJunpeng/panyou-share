-- 用户自助注销：软删除标记 + 索引
-- 注销采用「匿名化 + 软删除」：保留 id 以满足历史资源/评论/审计的外键引用，
-- 但清空可识别信息、随机化凭据、撤销会话，并在认证层拒绝其再次登录。
ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_users_deleted_at ON users (deleted_at) WHERE deleted_at IS NOT NULL;
