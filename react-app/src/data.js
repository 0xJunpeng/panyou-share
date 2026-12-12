// 静态展示配置（图标 / 配色 / 榜单 / 任务 / 套餐）
// 安全说明：提取码已全部移至服务端加密存储（resource_secrets），
// 前端源码与公开 API 响应中均不包含任何明文提取码；兑换成功后才由后端下发。
const img = (name) => `/assets/img/${name}.jpg`

export const CATEGORIES = [
  { id: 'all', name: '全部', icon: 'ph:squares-four-fill', color: '', bg: '#f1f0ec', count: '10,853' },
  { id: 'series', name: '剧集', icon: 'ph:television-simple-fill', color: 'text-[#ff5a5f]', bg: '#ffd9da', count: '1,284' },
  { id: 'movie', name: '电影', icon: 'ph:film-strip-fill', color: 'text-[#5b3df5]', bg: '#e2dbff', count: '2,106' },
  { id: 'variety', name: '综艺', icon: 'ph:microphone-stage-fill', color: 'text-[#e08a00]', bg: '#ffeec2', count: '863' },
  { id: 'anime', name: '动漫', icon: 'ph:cat-fill', color: '', bg: '#d6ff3f', count: '1,477' },
  { id: 'music', name: '音乐', icon: 'ph:music-notes-fill', color: 'text-[#0a84b0]', bg: '#c9f0ff', count: '942' },
  { id: 'book', name: '电子书', icon: 'ph:book-open-text-fill', color: 'text-[#d2601a]', bg: '#ffe3c9', count: '3,510' },
  { id: 'software', name: '软件', icon: 'ph:app-window-fill', color: '', bg: '#e6e2d8', count: '671' },
]

export const CAT_NAMES = Object.fromEntries(CATEGORIES.map(c => [c.id, c.name]))

export const RESOURCES = [
  {
    id: 'r1', cat: 'series', title: '漫长的季节 · 全12集 4K HDR 收藏版',
    desc: '2023 年度国产悬疑剧，辛爽执导。4K HDR 内封中字，含导演解说花絮与未删减片段，单集约 2.3G。',
    cover: img('7d2f4faf91784b9da07769d32fa62519'), tag: '4K', price: 30, priceType: 'coin',
    badges: ['内封中字', '2023', '23.2 GB', '阿里云盘', 'VIP 免费'],
    user: '@4K修复所', downloads: '5,842', rating: '4.9', time: '2 小时前',
    detailCovers: [img('9f6c07c2ab0146f1abd91855d41d099e'), img('90e500ecd0424c239fda8b3068c22278'), img('3aaaa77be9dd460b83901ae658d40064'), img('1893a15fa04d4c3c8928068a9f66f8e1')],
    disk: '阿里云盘', size: '23.2 GB', quality: '4K HDR', episodes: '全 12 集',
  },
  {
    id: 'r2', cat: 'movie', title: '银河写手 · 高清中英双字',
    desc: '2024 科幻喜剧黑马，杜比视界 HDR10 版本，含国配和原声两条音轨，附赠幕后特辑。',
    cover: img('43d6001bfc9c4d91994a6dc925d34cdd'), tag: '杜比视界', price: 0, priceType: 'vip',
    badges: ['中英双字', '2024', '2.4 GB', '夸克网盘'],
    user: '@胶片收藏家', downloads: '4,109', rating: '4.7', time: '4 小时前',
    detailCovers: [img('98ff3e170cf045efae5498bafa5dd44b')],
    disk: '夸克网盘', size: '2.4 GB', quality: '杜比视界', episodes: '高清',
  },
  {
    id: 'r3', cat: 'anime', title: '风起的夏天 · 1080P 合集（更新至 EP18）',
    desc: '2024 年夏季新番，青春热血向。简繁内嵌字幕，每周五晚同步更新，已整理好按集编号。',
    cover: img('5110a1e0335c48c9b32ce3c059e77d01'), tag: '连载中', price: 20, priceType: 'coin',
    badges: ['简繁字幕', '2024', '8.6 GB', '百度网盘'],
    user: '@追番不打烊', downloads: '3,266', rating: '4.8', time: '5 小时前',
    detailCovers: [img('9e76e64f668c4f3bb0220b4d8c872033')],
    disk: '百度网盘', size: '8.6 GB', quality: '1080P', episodes: '更新至 EP18',
  },
  {
    id: 'r4', cat: 'variety', title: '海岸线乐队 · 第二季 全12期合集',
    desc: '音乐竞演类综艺第二季完整版，含加更版与纯享舞台，共 24 个视频文件，按节目期数归档。',
    cover: img('e5ce49e5fc234e3c89e08948aceacf64'), tag: '1080P', price: 25, priceType: 'coin',
    badges: ['国语无字', '2024', '31.5 GB', '阿里云盘'],
    user: '@综艺仓库', downloads: '2,871', rating: '4.6', time: '昨天',
    detailCovers: [],
    disk: '阿里云盘', size: '31.5 GB', quality: '1080P', episodes: '全 12 期',
  },
  {
    id: 'r5', cat: 'music', title: '周杰伦 全14张专辑 · 无损整轨 FLAC',
    desc: '从《Jay》到《最伟大的作品》全套整轨无损，附 CUE 分轨与封面扫描图，已按年份整理文件夹。',
    cover: img('a576e3cfdda9433da9ed58102cf0df86'), tag: 'FLAC', price: 0, priceType: 'free',
    badges: ['无损整轨', '14 张专辑', '9.7 GB', '夸克网盘'],
    user: '@flac君', downloads: '9,436', rating: '4.9', time: '昨天',
    detailCovers: [],
    disk: '夸克网盘', size: '9.7 GB', quality: 'FLAC 无损', episodes: '14 张专辑',
  },
  {
    id: 'r6', cat: 'book', title: '设计心理学 4 部套装 · 精校版',
    desc: '唐纳德·诺曼经典四部曲，中信中文全译本精校，EPUB + PDF 双格式，支持 Kindle 直传。',
    cover: img('98648a832fde48e683afc05a844d5c59'), tag: 'EPUB+PDF', price: 0, priceType: 'free',
    badges: ['EPUB + PDF', '4 册', '86 MB', '夸克网盘'],
    user: '@kindle不孤单', downloads: '6,204', rating: '4.8', time: '2 天前',
    detailCovers: [],
    disk: '夸克网盘', size: '86 MB', quality: 'EPUB+PDF', episodes: '4 册',
  },
  {
    id: 'r7', cat: 'software', title: 'Final Cut 剪辑工作流工具包 · 2024 版',
    desc: '含 320 个转场预设、LUT 调色包与音效素材，Mac / Win 双版本，附安装说明与激活指引。',
    cover: img('11f6bcd2bd8c45e38a061c6af900e56e'), tag: '破解版', price: 50, priceType: 'coin',
    badges: ['Mac / Win', '2024 版', '12.8 GB', '百度网盘'],
    user: '@剪辑不熬夜', downloads: '1,598', rating: '4.5', time: '3 天前',
    detailCovers: [],
    disk: '百度网盘', size: '12.8 GB', quality: '2024 版', episodes: '工具包',
  },
  {
    id: 'r8', cat: 'movie', title: '深蓝之下 · BBC 自然纪录片 全 6 集',
    desc: '4K 超清海洋纪录片，含国语配音与英文字幕，适合陪孩子一起看，共 6 集已整轨打包。',
    cover: img('4a5761ec7f2d4d2ba9d47eb20cf79512'), tag: '纪录片', price: 10, priceType: 'coin',
    badges: ['国语中字', '2023', '14.2 GB', '115 网盘'],
    user: '@纪录片小站', downloads: '2,048', rating: '4.7', time: '3 天前',
    detailCovers: [],
    disk: '115 网盘', size: '14.2 GB', quality: '4K', episodes: '全 6 集',
  },
]

export const REQUESTS = [
  {
    id: 'q1', cat: 'movie', title: '求《沙丘2》IMAX 版 4K 原盘，找了好久',
    desc: '需要带中英字幕的版本，能接受 MKV 格式，谢谢各位大佬',
    user: '@胶片收藏家', time: '2 小时前', replies: 12, status: '求片中', reward: 40,
  },
  {
    id: 'q2', cat: 'music', title: '周杰伦《最伟大的作品》无损整轨 FLAC',
    desc: '要原版整轨，不要单曲拼接，谢谢！',
    user: '@耳机不洗', time: '昨天 21:40', replies: 0, status: '已解决', reward: 30, adopted: '已采纳 @flac君 · +40 积分',
  },
  {
    id: 'q3', cat: 'software', title: 'Affinity Designer 2 教育版序列号',
    desc: 'Win 版即可，学生党预算有限，求个激活方式',
    user: '@画到凌晨三点', time: '3 小时前', replies: 4, status: '求片中', reward: 20,
  },
]

export const LEADERBOARD = [
  { name: '@资源搬运工阿伟', points: '+2,480' },
  { name: '@4K修复所', points: '+1,920' },
  { name: '@kindle不孤单', points: '+1,305' },
  { name: '@flac君', points: '+980' },
]

export const CHECKIN_REWARDS = [5, 8, 10, 15, 20, 25, 30]

export const TASKS = [
  { id: 't1', icon: 'ph:calendar-check-fill', title: '每日签到', desc: '+5 ~ +30 积分', points: '签到', action: '去签到', done: false },
  { id: 't2', icon: 'ph:question-fill', title: '在求资源区解答 1 次', desc: '+40 积分（被采纳后）', points: '+40', action: '去解答', done: false },
  { id: 't3', icon: 'ph:cloud-arrow-up-fill', title: '分享 1 个资源并通过审核', desc: '+30 积分', points: '+30', action: '去分享', done: false },
  { id: 't4', icon: 'ph:user-plus-fill', title: '邀请 1 位好友注册', desc: '+50 积分', points: '+50', action: '已完成', done: true },
  { id: 't5', icon: 'ph:star-fill', title: '给资源写一条有效评论', desc: '+2 积分', points: '+2', action: '已完成', done: true },
  { id: 't6', icon: 'ph:eye-fill', title: '浏览 5 个资源详情页', desc: '+5 积分', points: '+5', action: '去浏览', done: false },
]

export const VIP_PLANS = [
  { id: 'month', name: '月卡', desc: '轻量体验', price: '19', unit: '/月', note: '', perks: ['全站免积分', '每日 20 次高速下载', '求片优先展示'], badge: '' },
  { id: 'quarter', name: '季卡', desc: '划算之选', price: '45', unit: '/3个月', note: '省 12 元', perks: ['全站免积分', '每日 50 次高速下载', '每月 1 张补签卡'], badge: '省12元' },
  { id: 'year', name: '年卡', desc: '最受欢迎', price: '192', unit: '/年', note: '折合 16 元/月', perks: ['全站全部权益', '无限次高速下载', '额外赠送 60 天'], badge: '最受欢迎', featured: true },
  { id: 'life', name: '永久卡', desc: '长期持有', price: '399', unit: '/永久', note: '一次买断', perks: ['年卡全部权益', '永久免积分解锁', '专属 1v1 找片'], badge: '一次买断' },
]
