// 全站统一的网盘 / 清晰度选项：发布页、资源库筛选、详情页图标共用，避免各处清单不一致
// 网盘名称即入库值（resource_links.netdisk），改动需同时兼容历史数据
export const NETDISK_OPTIONS = [
  '123云盘',
  '夸克网盘',
  '阿里云盘',
  '百度网盘',
  '115网盘',
  '光鸭云盘',
  '迅雷云盘',
  '移动云盘',
  '天翼云盘',
  'UC网盘',
  '蓝奏云盘',
]

// 123 云盘支持秒传链接，无需提取码即可转存
export const QUICK_LINK_DISKS = ['123云盘']

// 清晰度预设（发布时多选，按「 / 」拼接入库）
export const QUALITY_PRESETS = ['4K', '2160P', '杜比视界', 'HDR', '1080P', '蓝光原盘', '720P', '高清']

// 资源库筛选用清晰度（只放常见可筛项，避免筛选栏过长）
export const FILTER_QUALITIES = ['4K', '2160P', '1080P', 'HDR', '蓝光原盘', '720P']

// 网盘图标（Phosphor 图标名）；未收录的网盘回退通用云图标
export const PAN_ICON = {
  '123云盘': 'ph:lightning-fill',
  '夸克网盘': 'ph:compass-fill',
  '阿里云盘': 'ph:cloud-fill',
  '百度网盘': 'ph:globe-hemisphere-west-fill',
  '115网盘': 'ph:archive-fill',
  '光鸭云盘': 'ph:bird-fill',
  '迅雷云盘': 'ph:lightning-slash-fill',
  '移动云盘': 'ph:device-mobile-fill',
  '天翼云盘': 'ph:cloud-sun-fill',
  'UC网盘': 'ph:browser-fill',
  '蓝奏云盘': 'ph:file-cloud-fill',
}
