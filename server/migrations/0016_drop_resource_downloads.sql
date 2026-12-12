-- 下载发生在第三方网盘（百度/阿里/夸克…），本站只能看到跳转，拿不到真实下载次数，
-- 站点上任何「下载量」都是空想数字，容易误导用户与作者。此处彻底移除该口径，
-- 改用可观测的 点击量（resource_views）与 兑换数（redemptions）。
DROP INDEX IF EXISTS idx_res_downloads;
ALTER TABLE resources DROP COLUMN IF EXISTS downloads;
