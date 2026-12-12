import { api, setTokens, clearTokens, getRefresh } from './client'

export const publicApi = {
  health: () => api.get('/health'),
  categories: () => api.get('/categories'),
  plans: () => api.get('/vip/plans'),
  tasks: () => api.get('/tasks'),
  leaderboard: () => api.get('/leaderboard'),
  stats: () => api.get('/stats'),
  resources: (params) => api.get('/resources', params),
  resource: (id) => api.get(`/resources/${encodeURIComponent(id)}`),
  requests: (params) => api.get('/requests', params),
  request: (id) => api.get(`/requests/${encodeURIComponent(id)}`),
  // 浏览上报（点击榜数据源；游客也可上报）
  view: (id) => api.post(`/resources/${encodeURIComponent(id)}/view`, {}),
  // 资源评论区（评论需登录，浏览评论无需）
  comments: (id) => api.get(`/resources/${encodeURIComponent(id)}/comments`),
  createComment: (id, body, parentId) =>
    api.post(`/resources/${encodeURIComponent(id)}/comments`, { body, parentId: parentId || undefined }),
  // 评论点赞（再点即取消）、删除自己的评论（管理员/版主可删任意评论）
  likeComment: (commentId) => api.post(`/comments/${encodeURIComponent(commentId)}/like`, {}),
  deleteComment: (commentId) => api.del(`/comments/${encodeURIComponent(commentId)}`),
  // 排行榜：period = day | month
  trending: (period = 'day', limit = 10) => api.get('/search/trending', { period, limit }),
  viewRank: (period = 'day', limit = 10) => api.get('/rank/views', { period, limit }),
  // 消息通知（首页公开 5 条 / 登录后完整列表）
  publicNotifications: () => api.get('/notifications/public'),
  notification: (id) => api.get(`/notifications/${encodeURIComponent(id)}`),
  notifications: () => api.get('/notifications'),
  unreadCount: () => api.get('/notifications/unread'),
  markNotificationRead: (id) => api.post(`/notifications/${encodeURIComponent(id)}/read`, {}),
  markAllNotificationsRead: () => api.post('/notifications/read-all', {}),
  // 互动消息（评论/回复我）：登录后可用
  myNotifications: () => api.get('/me/notifications'),
  markMyNotificationRead: (id) => api.post(`/me/notifications/${encodeURIComponent(id)}/read`, {}),
  markAllMyNotificationsRead: () => api.post('/me/notifications/read-all', {}),
  // 网站分享：分类/图标/配色白名单、列表、详情、点击计数
  linkOptions: () => api.get('/links/categories'),
  links: (params) => api.get('/links', params),
  link: (id) => api.get(`/links/${encodeURIComponent(id)}`),
  clickLink: (id) => api.post(`/links/${encodeURIComponent(id)}/click`, {}),
  // 作者删除自己的资源 / 求助帖（管理员也可删他人的）
  deleteResource: (id) => api.del(`/resources/${encodeURIComponent(id)}`),
  deleteRequest: (id) => api.del(`/requests/${encodeURIComponent(id)}`),
}

// 影视元数据填充（仅剧集/电影/综艺/动漫四类可用，白名单由后端下发）
export const metadataApi = {
  config: () => api.get('/metadata/config'),
  search: (q, cat, limit = 8) => api.get('/metadata/search', { q, cat, limit }),
  detail: (id, cat) => api.get(`/metadata/${encodeURIComponent(id)}`, { cat }),
}

export const authApi = {
  captcha: () => api.get('/auth/captcha'),
  sendEmailCode: (data) => api.post('/auth/email/send-code', data),
  async login(username, password) {
    const d = await api.post('/auth/login', { username, password })
    setTokens(d.accessToken, d.refreshToken)
    return d
  },
  async register(payload) {
    const d = await api.post('/auth/register', payload)
    setTokens(d.accessToken, d.refreshToken)
    return d
  },
  changePassword: (oldPassword, newPassword) =>
    api.post('/auth/change-password', { oldPassword, newPassword }),
  // 自助注销：先向已绑定邮箱发确认码，再携带验证码提交注销
  deleteAccountSendCode: () => api.post('/auth/delete-account/send-code', {}),
  deleteAccount: (code) => api.post('/auth/delete-account', { code }),
  async logout() {
    const rt = getRefresh()
    try {
      if (rt) await api.post('/auth/logout', { refreshToken: rt })
    } catch { /* 忽略 */ }
    clearTokens()
  },
}

export const meApi = {
  get: () => api.get('/me'),
  update: (data) => api.patch('/me', data),
  // 本地头像上传：前端已压成 256×256 JPEG 的 data URL，后端落盘后返回新的 /me
  uploadAvatar: (dataUrl) => api.post('/me/avatar', { dataUrl }),
  removeAvatar: () => api.del('/me/avatar'),
  ledger: () => api.get('/me/points/ledger'),
  stats: () => api.get('/me/stats'),
  favorites: () => api.get('/me/favorites'),
  myResources: () => api.get('/me/resources'),
  // 编辑页数据：返回解密后的网盘链接，仅作者本人/管理员可取
  myResource: (id) => api.get(`/me/resources/${encodeURIComponent(id)}`),
  updateResource: (id, data) => api.put(`/resources/${encodeURIComponent(id)}`, data),
  myRequests: () => api.get('/me/requests'),
  // 网站分享：我的分享与增删改（发布/编辑/删除也可由公开 links 接口调用）
  myLinks: () => api.get('/me/links'),
  createLink: (data) => api.post('/links', data),
  updateLink: (id, data) => api.patch(`/links/${encodeURIComponent(id)}`, data),
  deleteLink: (id) => api.del(`/links/${encodeURIComponent(id)}`),
  redemptions: () => api.get('/me/redemptions'),
  invite: () => api.get('/me/invite'),
  calendar: () => api.get('/checkins/calendar'),
  checkin: () => api.post('/checkins', {}),
  createResource: (data) => api.post('/resources', data),
  createRequest: (data) => api.post('/requests', data),
  reply: (id, body) => api.post(`/requests/${encodeURIComponent(id)}/replies`, { body }),
  adopt: (id, replyId) => api.post(`/requests/${encodeURIComponent(id)}/adopt`, { replyId }),
  likeReply: (id) => api.post(`/replies/${encodeURIComponent(id)}/like`, {}),
  favorite: (id) => api.post(`/resources/${encodeURIComponent(id)}/favorite`, {}),
  unfavorite: (id) => api.del(`/resources/${encodeURIComponent(id)}/favorite`),
  redeem: (id) => api.post(`/resources/${encodeURIComponent(id)}/redeem`, {}),
  report: (id, reason) => api.post(`/resources/${encodeURIComponent(id)}/report`, { reason }),
}
