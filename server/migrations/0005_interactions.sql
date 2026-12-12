-- 互动数据：搜索热搜榜、资源点击榜（每日/每月）、资源评论区
CREATE TABLE IF NOT EXISTS search_queries (
  id         BIGSERIAL PRIMARY KEY,
  keyword    VARCHAR(100) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_search_queries_time ON search_queries (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_search_queries_kw ON search_queries (keyword, created_at DESC);

-- 每次详情页访问记一行，点击榜按时间窗口聚合；未登录也计入
CREATE TABLE IF NOT EXISTS resource_views (
  id         BIGSERIAL PRIMARY KEY,
  resource_id UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  user_id    UUID REFERENCES users(id) ON DELETE SET NULL,
  viewed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_resource_views_time ON resource_views (viewed_at DESC);
CREATE INDEX IF NOT EXISTS idx_resource_views_res ON resource_views (resource_id, viewed_at DESC);

-- 资源评论区：两层结构（顶层评论 + 回复），软删除
CREATE TABLE IF NOT EXISTS resource_comments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id   UUID REFERENCES resource_comments(id) ON DELETE CASCADE,
  body        TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 1000),
  deleted_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_resource_comments_res
  ON resource_comments (resource_id, created_at);

-- ---------------------------------------------------------------- 授权（按前缀动态匹配）
DO $grants$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles
           WHERE rolname LIKE 'panyou_app%' AND rolcanlogin AND NOT rolsuper
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON search_queries, resource_views, resource_comments TO %I', r.rolname);
    EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', r.rolname);
  END LOOP;
END
$grants$;
