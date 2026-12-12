-- 剧集类资源（电视剧/综艺/动漫）播放状态：ONGOING = 连载中，COMPLETED = 已完结
-- 电影/音乐/电子书/软件不使用该字段（NULL），详情页也不展示集数与状态
ALTER TABLE resources ADD COLUMN series_status VARCHAR(16);
