-- P14 网站分享：站长/网友把日常发现的好网站分享给站内其他人。
-- 与 resources 不同，这里只存外部网址，不涉及提取码、积分与审核。
CREATE TABLE IF NOT EXISTS site_links (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title         VARCHAR(80) NOT NULL,
  url           TEXT NOT NULL,
  category_slug VARCHAR(32) NOT NULL,
  description   VARCHAR(300) NOT NULL DEFAULT '',
  tags          JSONB NOT NULL DEFAULT '[]'::jsonb,
  icon          VARCHAR(48) NOT NULL DEFAULT 'ph:globe-hemisphere-west-fill',
  color         VARCHAR(16) NOT NULL DEFAULT '#e2dbff',
  author_id     UUID NOT NULL REFERENCES users(id),
  clicks        INTEGER NOT NULL DEFAULT 0,
  deleted_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 同一网址只保留一条在看条目；软删除后可以重新分享
CREATE UNIQUE INDEX IF NOT EXISTS uq_site_links_url
  ON site_links (url) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_site_links_list
  ON site_links (category_slug, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_site_links_author
  ON site_links (author_id, created_at DESC) WHERE deleted_at IS NULL;

DO $grants$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles
           WHERE rolname LIKE 'panyou_app%' AND rolcanlogin AND NOT rolsuper
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON site_links TO %I', r.rolname);
  END LOOP;
END
$grants$;
