import { api } from './client'

const enc = (id) => encodeURIComponent(id)

export const adminApi = {
  stats: () => api.get('/admin/stats'),
  onlineUsers: () => api.get('/admin/online-users'),
  notifications: () => api.get('/admin/notifications'),
  createNotification: (data) => api.post('/admin/notifications', data),
  updateNotification: (id, data) => api.patch(`/admin/notifications/${enc(id)}`, data),
  deleteNotification: (id) => api.del(`/admin/notifications/${enc(id)}`),
  getSettings: () => api.get('/admin/settings'),
  updateSettings: (data) => api.put('/admin/settings', data),

  users: (params) => api.get('/admin/users', params),
  user: (id) => api.get(`/admin/users/${enc(id)}`),
  getPermissions: (id) => api.get(`/admin/users/${enc(id)}/permissions`),
  setPermissions: (id, data) => api.put(`/admin/users/${enc(id)}/permissions`, data),
  updateUser: (id, data) => api.patch(`/admin/users/${enc(id)}`, data),
  setRole: (id, data) => api.patch(`/admin/users/${enc(id)}/role`, data),
  grantVip: (id, data) => api.post(`/admin/users/${enc(id)}/vip`, data),
  bulkVip: (data) => api.post('/admin/bulk/vip', data),

  grants: (params) => api.get('/admin/vip/grants', params),

  resources: (params) => api.get('/admin/resources', params),
  updateResource: (id, data) => api.patch(`/admin/resources/${enc(id)}`, data),
  deleteResource: (id) => api.del(`/admin/resources/${enc(id)}`),
  restoreResource: (id) => api.post(`/admin/resources/${enc(id)}/restore`, {}),
  reviewResource: (id, data) => api.post(`/admin/resources/${enc(id)}/review`, data),

  requests: (params) => api.get('/admin/requests', params),
  updateRequest: (id, data) => api.patch(`/admin/requests/${enc(id)}`, data),
  deleteRequest: (id) => api.del(`/admin/requests/${enc(id)}`),
  closeRequest: (id) => api.post(`/admin/requests/${enc(id)}/close`, {}),
  restoreRequest: (id) => api.post(`/admin/requests/${enc(id)}/restore`, {}),
  deleteReply: (id) => api.del(`/admin/replies/${enc(id)}`),

  reports: (params) => api.get('/admin/reports', params),
  resolveReport: (id, data) => api.post(`/admin/reports/${enc(id)}/resolve`, data),

  auditLogs: (params) => api.get('/admin/audit-logs', params),
}
