-- P16 网址改为非必需：有些分享是「值得一看的站群/合集说明」，或者链接暂时不方便公开，
-- 只填名称 + 图文介绍也能发布，因此去掉 url 的 NOT NULL 约束。
ALTER TABLE site_links ALTER COLUMN url DROP NOT NULL;

-- 部分唯一索引允许 NULL（NULL 互不重复），无需重建；
-- 这里补一条注释说明语义，避免后来者误以为「一条空网址的分享只能有一条」。
COMMENT ON COLUMN site_links.url IS '外部网址，可空；为空时该条分享只有图文介绍，前端不显示「访问」按钮';
