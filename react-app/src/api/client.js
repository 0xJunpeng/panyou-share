const BASE = '/api/v1'
const ACCESS_KEY = 'panyou_access_v1'
const REFRESH_KEY = 'panyou_refresh_v1'

export const getAccess = () => localStorage.getItem(ACCESS_KEY)
export const getRefresh = () => sessionStorage.getItem(REFRESH_KEY)

export function setTokens(access, refresh) {
  if (access) localStorage.setItem(ACCESS_KEY, access)
  if (refresh) sessionStorage.setItem(REFRESH_KEY, refresh)
}

export function clearTokens() {
  localStorage.removeItem(ACCESS_KEY)
  sessionStorage.removeItem(REFRESH_KEY)
}

export class ApiError extends Error {
  constructor(code, message, status, details = {}) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.details = details
  }
}

function buildUrl(path, params) {
  if (!params) return path
  const q = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') q.set(k, String(v))
  })
  const s = q.toString()
  return s ? `${path}?${s}` : path
}

async function doRefresh() {
  const rt = getRefresh()
  if (!rt) return false
  try {
    const res = await fetch(`${BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: rt }),
    })
    if (!res.ok) {
      clearTokens()
      return false
    }
    const d = await res.json()
    setTokens(d.accessToken, d.refreshToken)
    return true
  } catch {
    return false
  }
}

async function raw(path, opts = {}, allowRefresh = true) {
  const headers = { ...(opts.headers || {}) }
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  const access = getAccess()
  if (access) headers.Authorization = `Bearer ${access}`

  const res = await fetch(`${BASE}${path}`, { ...opts, headers })
  let data = null
  try { data = await res.json() } catch { /* 空响应 */ }

  if (res.status === 401 && allowRefresh && getRefresh()) {
    const ok = await doRefresh()
    if (ok) return raw(path, opts, false)
  }
  if (!res.ok) {
    const e = data?.error || {}
    throw new ApiError(
      e.code || `HTTP_${res.status}`,
      e.message || '请求失败，请稍后再试',
      res.status,
      e.details || {},
    )
  }
  return data
}

function bodyOf(data) {
  return data === undefined ? undefined : JSON.stringify(data)
}

export const api = {
  get: (path, params) => raw(buildUrl(path, params), { method: 'GET' }),
  post: (path, data) => raw(path, { method: 'POST', body: bodyOf(data) }),
  put: (path, data) => raw(path, { method: 'PUT', body: bodyOf(data) }),
  patch: (path, data) => raw(path, { method: 'PATCH', body: bodyOf(data) }),
  del: (path, data) => raw(path, { method: 'DELETE', body: bodyOf(data) }),
}

export function errorMessage(err) {
  if (err instanceof ApiError) return err.message
  return err?.message || '网络异常，请检查后端是否已启动'
}
