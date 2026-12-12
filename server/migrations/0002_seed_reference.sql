-- 0002_seed_reference.sql — 静态参考数据（幂等）
-- 用户 / 资源 / 提取码等需要加密或密码哈希的数据由 server/src/bin/seed.rs 写入。

INSERT INTO categories (slug, name, icon, color, bg, sort) VALUES
  ('series',   '剧集',   'ph:television-simple-fill', 'text-[#ff5a5f]', '#ffd9da', 1),
  ('movie',    '电影',   'ph:film-strip-fill',        'text-[#5b3df5]', '#e2dbff', 2),
  ('variety',  '综艺',   'ph:microphone-stage-fill',  'text-[#e08a00]', '#ffeec2', 3),
  ('anime',    '动漫',   'ph:cat-fill',               '',               '#d6ff3f', 4),
  ('music',    '音乐',   'ph:music-notes-fill',       'text-[#0a84b0]', '#c9f0ff', 5),
  ('book',     '电子书', 'ph:book-open-text-fill',    'text-[#d2601a]', '#ffe3c9', 6),
  ('software', '软件',   'ph:app-window-fill',        '',               '#e6e2d8', 7)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO vip_plans (slug, name, description, price, days, perks, badge, featured, active, sort) VALUES
  ('month',   '月卡',   '轻量体验',   19,  30,  '["全站免积分","每日 20 次高速下载","求片优先展示"]'::jsonb,   '',           false, true, 1),
  ('quarter', '季卡',   '划算之选',   45,  90,  '["全站免积分","每日 50 次高速下载","每月 1 张补签卡"]'::jsonb, '省12元',      false, true, 2),
  ('year',    '年卡',   '最受欢迎',  192, 365, '["全站全部权益","无限次高速下载","额外赠送 60 天"]'::jsonb,   '最受欢迎',   true,  true, 3),
  ('life',    '永久卡', '长期持有',  399, 0,   '["年卡全部权益","永久免积分解锁","专属 1v1 找片"]'::jsonb,     '一次买断',   false, true, 4)
ON CONFLICT (slug) DO NOTHING;
