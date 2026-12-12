-- 多网盘链接：一个资源可同时发布多个网盘的分享（123云盘 / 夸克 / 阿里 / 百度等），
-- 每条链接的分享地址、提取码、秒传链接仍走 AES-GCM 加密存储，
-- 只有兑换成功后才由 redeem 接口解密下发；网盘名称本身公开（详情页分组展示用）。
CREATE TABLE IF NOT EXISTS resource_links (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id      UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  netdisk          VARCHAR(32) NOT NULL,
  share_url_enc    TEXT,
  extract_code_enc TEXT,
  quick_link_enc   TEXT,
  sort             INT NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_resource_links_resource
  ON resource_links (resource_id, sort);

-- ---------------------------------------------------------------- 授权（按前缀动态匹配）
DO $grants$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles
           WHERE rolname LIKE 'panyou_app%' AND rolcanlogin AND NOT rolsuper
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON resource_links TO %I', r.rolname);
  END LOOP;
END
$grants$;
