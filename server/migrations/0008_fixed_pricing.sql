-- 0008: 分类固定定价 + 取消永久会员卡
-- 查看链接固定收费：影视/综艺/动漫/音乐/电子书 5 积分，软件 10 积分
-- VIP 免积分，但仍需点击兑换才能看到链接
UPDATE resources SET price_type = 'COIN',
  price = CASE WHEN category_slug = 'software' THEN 10 ELSE 5 END
WHERE deleted_at IS NULL;

-- 取消永久会员卡
DELETE FROM vip_plans WHERE slug = 'life';
