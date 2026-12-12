-- P15 网站分享支持富文本简介（知乎式图文）：原 VARCHAR(300) 装不下带图片的 HTML，
-- 放宽为 TEXT。清洗与长度限制仍在应用层做（见 routes/links.rs）。
ALTER TABLE site_links ALTER COLUMN description TYPE TEXT;
ALTER TABLE site_links ALTER COLUMN description SET DEFAULT '';
