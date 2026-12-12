// 富文本插图统一走这里：浏览器端先缩放压缩，再转 base64。
// 原因：base64 会让体积膨胀约 33%，直接塞原图极易超过后端正文上限（通知 1.5MB / 资源说明 800KB）。
export async function imageFileToDataUrl(file, opts = {}) {
  const {
    maxSide = 1280,        // 最长边像素，超过则等比缩放
    quality = 0.82,        // JPEG 初始质量
    maxBytes = 320 * 1024, // 压缩目标（base64 前的二进制体积）
  } = opts

  if (!file.type.startsWith('image/')) throw new Error('请选择图片文件')
  // GIF 动画转 canvas 会掉帧，原样返回；但为保证请求体不超限，限制在 1 MB 内
  if (file.type === 'image/gif') {
    if (file.size > 1024 * 1024) throw new Error('GIF 请控制在 1 MB 以内')
    return readAsDataUrl(file)
  }

  const bitmap = await loadBitmap(file)
  const { width, height } = bitmap
  const scale = Math.min(1, maxSide / Math.max(width, height))
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  // 透明 PNG 转 JPEG 会变黑，先铺白底
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(bitmap, 0, 0, w, h)
  if (bitmap.close) bitmap.close()

  // 质量逐级下降，尽量压到目标体积；仍超标则继续缩边一次
  let dataUrl = canvas.toDataURL('image/jpeg', quality)
  for (let q = quality; approximateBytes(dataUrl) > maxBytes && q > 0.4; q -= 0.12) {
    dataUrl = canvas.toDataURL('image/jpeg', q)
  }
  if (approximateBytes(dataUrl) > maxBytes && Math.max(w, h) > 800) {
    return imageFileToDataUrl(file, { maxSide: 800, quality: 0.75, maxBytes })
  }
  return dataUrl
}

// 头像专用：先按中心裁成正方形，再缩到 size×size 的 JPEG（后端上限 512 KB，这里压到 ~120 KB）
export async function avatarFileToDataUrl(file, opts = {}) {
  const { size = 256, quality = 0.86, maxBytes = 120 * 1024 } = opts
  if (!file.type.startsWith('image/')) throw new Error('请选择图片文件')
  if (file.size > 8 * 1024 * 1024) throw new Error('原图请控制在 8 MB 以内')

  const bitmap = await loadBitmap(file)
  const { width, height } = bitmap
  const side = Math.min(width, height)          // 中心正方形裁切边长
  const sx = Math.round((width - side) / 2)
  const sy = Math.round((height - side) / 2)

  const render = (px, q) => {
    const canvas = document.createElement('canvas')
    canvas.width = px
    canvas.height = px
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    // 透明 PNG 转 JPEG 会发黑，先铺白底
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, px, px)
    ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, px, px)
    return canvas.toDataURL('image/jpeg', q)
  }

  let dataUrl = render(size, quality)
  for (let q = quality; approximateBytes(dataUrl) > maxBytes && q > 0.4; q -= 0.1) {
    dataUrl = render(size, q)
  }
  if (approximateBytes(dataUrl) > maxBytes) {
    dataUrl = render(160, 0.78)
  }
  if (bitmap.close) bitmap.close()
  if (approximateBytes(dataUrl) > maxBytes) throw new Error('图片压缩后仍然过大，请换一张')
  return dataUrl
}

function approximateBytes(dataUrl) {
  const i = dataUrl.indexOf(',')
  const b64 = i >= 0 ? dataUrl.slice(i + 1) : dataUrl
  return Math.floor((b64.length * 3) / 4)
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('图片读取失败'))
    reader.readAsDataURL(file)
  })
}

async function loadBitmap(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file) } catch { /* 回退 Image */ }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('图片解析失败'))
      el.src = url
    })
    return img
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
