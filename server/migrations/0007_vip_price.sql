-- 0007: VIP 套餐调价
-- 月卡 8 元、季卡 21 元、年卡 60 元；永久卡保持 399 元不变
UPDATE vip_plans SET price = 8,  badge = ''        WHERE slug = 'month';
UPDATE vip_plans SET price = 21, badge = '省3元'   WHERE slug = 'quarter';
UPDATE vip_plans SET price = 60                    WHERE slug = 'year';
