-- P17 同一部影视多人上传自动合并：
-- 1) resources.match_key 是「同一部片子」的匹配键，优先用豆瓣 ID，退回规范化标题；
--    只对在看（APPROVED/PENDING）条目唯一，驳回/软删后可重新发布。
-- 2) resource_links.uploader_id 记录这条网盘链接是谁提供的，合并后仍能逐条追溯。
ALTER TABLE resources ADD COLUMN IF NOT EXISTS match_key VARCHAR(160);

CREATE UNIQUE INDEX IF NOT EXISTS uq_resources_match_key
  ON resources (match_key)
  WHERE deleted_at IS NULL AND match_key IS NOT NULL AND status IN ('APPROVED', 'PENDING');

ALTER TABLE resource_links ADD COLUMN IF NOT EXISTS uploader_id UUID REFERENCES users(id);

-- 历史链接归于所属资源的发布者；新链接必须显式带上传者
UPDATE resource_links l
   SET uploader_id = r.author_id
  FROM resources r
 WHERE r.id = l.resource_id AND l.uploader_id IS NULL;

ALTER TABLE resource_links ALTER COLUMN uploader_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS idx_resource_links_uploader
  ON resource_links (uploader_id, created_at DESC);

COMMENT ON COLUMN resources.match_key IS '影视资源合并键：db:{分类}:{豆瓣ID} 优先，tt:{分类}:{规范化标题} 兜底；仅影视分类写入';
COMMENT ON COLUMN resource_links.uploader_id IS '提供该网盘链接的用户；合并后与原资源作者可以不同';
