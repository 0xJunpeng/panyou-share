import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { getAccess, clearTokens, ApiError, errorMessage } from './api/client'
import { authApi, meApi, publicApi } from './api/public'

const guestState = {
  user: { name: '游客', level: 1, title: '未登录', avatar: '/assets/img/32b235986aec4be58b4c7f26ee63c9d4.jpg' },
  points: 0,
  isVip: false,
  vipUntil: null,
  checkinDays: [false, false, false, false, false, false, false],
  checkedToday: false,
  streak: 0,
  history: [],
  favorites: [],
  myResources: [],
  myRequests: [],
  redeemed: [],
  invite: { code: '', url: '', count: 0, rewardPer: 50, records: [] },
  myStats: { monthPoints: 0, lastMonthPoints: 0, totalRedeems: 0, monthRedeems: 0, freeResources: 0 },
}

const StoreContext = createContext(null)

function fmtDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function StoreProvider({ children }) {
  const [state, setState] = useState(guestState)
  const [toast, setToast] = useState(null)
  const [authed, setAuthed] = useState(!!getAccess())
  const [loading, setLoading] = useState(false)
  const [me, setMe] = useState(null)

  const showToast = useCallback((msg) => {
    setToast(msg)
    clearTimeout(window._toastTimer)
    window._toastTimer = setTimeout(() => setToast(null), 2600)
  }, [])

  const fail = useCallback((err, fallback) => {
    const msg = errorMessage(err)
    showToast(msg || fallback)
    return false
  }, [showToast])

  const refreshMe = useCallback(async () => {
    if (!getAccess()) {
      setAuthed(false)
      setMe(null)
      setState(guestState)
      return null
    }
    setLoading(true)
    try {
      const [profile, ledger, favorites, myResources, myRequests, redemptions, calendar, invite, myStats] =
        await Promise.all([
          meApi.get(),
          meApi.ledger().catch(() => []),
          meApi.favorites().catch(() => []),
          meApi.myResources().catch(() => []),
          meApi.myRequests().catch(() => []),
          meApi.redemptions().catch(() => []),
          meApi.calendar().catch(() => null),
          meApi.invite().catch(() => null),
          meApi.stats().catch(() => null),
        ])
      setMe(profile)
      setAuthed(true)
      setState({
        user: {
          name: profile.nickname,
          level: profile.level,
          title: profile.title,
          avatar: profile.avatar || guestState.user.avatar,
        },
        points: profile.points,
        isVip: profile.vipActive,
        vipUntil: profile.vipUntil,
        checkinDays: calendar?.days || guestState.checkinDays,
        checkedToday: calendar?.checkedToday || false,
        streak: calendar?.streak || 0,
        history: (ledger || []).map((x) => ({
          id: x.id,
          date: fmtDate(x.createdAt),
          title: x.memo || reasonLabel(x.reason),
          points: x.delta,
        })),
        favorites: favorites || [],
        myResources: myResources || [],
        myRequests: myRequests || [],
        redeemed: (redemptions || []).map((x) => ({
          id: x.id,
          title: x.title,
          code: x.code,
          disk: x.disk,
          cost: x.cost,
          date: x.date,
          shareUrl: x.shareUrl,
          // 已解锁的全部网盘链接（含同片合并后进来的其他网友链接）
          links: x.links || [],
        })),
        invite: invite || guestState.invite,
        myStats: myStats || {
          monthPoints: 0, lastMonthPoints: 0, totalRedeems: 0, monthRedeems: 0, freeResources: 0,
        },
      })
      return profile
    } catch (err) {
      clearTokens()
      setAuthed(false)
      setMe(null)
      setState(guestState)
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (getAccess()) refreshMe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const needLogin = useCallback(() => {
    showToast('请先登录后再操作')
    return false
  }, [showToast])

  const login = async (username, password) => {
    try {
      const d = await authApi.login(username, password)
      await refreshMe()
      showToast(`欢迎回来，${d.user.nickname}`)
      return { ok: true, mustChangePassword: d.user.mustChangePassword }
    } catch (err) { return { ok: false, error: errorMessage(err) } }
  }

  const register = async (payload) => {
    try {
      const d = await authApi.register(payload)
      await refreshMe()
      showToast('注册成功，欢迎加入盘友圈')
      return { ok: true, user: d.user }
    } catch (err) { return { ok: false, error: errorMessage(err) } }
  }

  const changePassword = async (oldPassword, newPassword) => {
    try {
      await authApi.changePassword(oldPassword, newPassword)
      await refreshMe()
      showToast('密码已更新，请重新登录')
      await logout()
      return { ok: true }
    } catch (err) { return { ok: false, error: errorMessage(err) } }
  }

  const logout = async () => {
    await authApi.logout()
    clearTokens()
    setAuthed(false)
    setMe(null)
    setState(guestState)
    showToast('已退出登录')
  }

  // 前端不再自行加分：仅提示，积分一律由后端事务决定
  const addPoints = (_delta, title) => {
    showToast(`${title || '该操作'}：积分已由服务端结算`)
    return false
  }

  const checkin = async () => {
    if (!authed) return needLogin()
    try {
      const d = await meApi.checkin()
      setState((s) => ({
        ...s,
        points: d.balance,
        checkinDays: d.days,
        checkedToday: true,
        streak: d.streak,
        history: [
          { id: 'c' + Date.now(), date: fmtDate(new Date().toISOString()), title: `每日签到 · 连续第 ${d.streak} 天`, points: d.reward },
          ...s.history,
        ],
      }))
      showToast(`签到成功，积分 +${d.reward}，连续 ${d.streak} 天`)
      return true
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ALREADY_CHECKED_IN') {
        showToast('今天已经签过啦，明天再来')
      } else fail(err)
      return false
    }
  }

  const toggleFavorite = async (id) => {
    if (!authed) return needLogin()
    const has = state.favorites.includes(id)
    setState((s) => ({ ...s, favorites: has ? s.favorites.filter((x) => x !== id) : [...s.favorites, id] }))
    try {
      if (has) await meApi.unfavorite(id)
      else await meApi.favorite(id)
      showToast(has ? '已取消收藏' : '已收藏到「我的片单」')
      return true
    } catch (err) {
      setState((s) => ({ ...s, favorites: has ? [...s.favorites, id] : s.favorites.filter((x) => x !== id) }))
      return fail(err)
    }
  }

  const redeem = async (resource) => {
    if (!authed) return needLogin()
    const id = resource.id
    if (state.redeemed.find((r) => r.id === id)) {
      showToast('这个资源已经解锁过啦')
      return true
    }
    try {
      const d = await meApi.redeem(id)
      setState((s) => ({
        ...s,
        points: d.balance,
        redeemed: [
          {
            id: d.resourceId,
            title: resource.title,
            code: d.extractCode,
            disk: resource.disk,
            cost: d.cost,
            date: fmtDate(new Date().toISOString()),
            shareUrl: d.shareUrl,
            links: d.links || [],
          },
          ...s.redeemed,
        ],
        history: [
          { id: 'r' + Date.now(), date: fmtDate(new Date().toISOString()), title: `兑换提取码 · ${resource.title}`, points: -d.cost },
          ...s.history,
        ],
      }))
      showToast(d.cost > 0 ? `兑换成功，扣除 ${d.cost} 积分` : '已解锁提取码（VIP 免积分）')
      return true
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_POINTS') {
        showToast(`积分不足，还差 ${err.details?.shortfall || 0} 分，去签到赚积分吧`)
      } else if (err instanceof ApiError && err.code === 'VIP_REQUIRED') {
        showToast('该资源为 VIP 专享，请联系管理员开通 VIP')
      } else fail(err)
      return false
    }
  }

  // VIP 不再由前端开关模拟，只能由管理员在后台授予
  const setVip = () => {
    showToast('VIP 由站点管理员在管理后台授予，可设置到期时间')
    return false
  }

  const updateName = async (name) => {
    if (!authed) return needLogin()
    try {
      const p = await meApi.update({ nickname: name })
      setState((s) => ({ ...s, user: { ...s.user, name: p.nickname, level: p.level, title: p.title } }))
      setMe(p)
      showToast('昵称已更新')
      return true
    } catch (err) { return fail(err) }
  }

  const addRequest = async (form) => {
    if (!authed) return needLogin()
    try {
      await meApi.createRequest(form)
      await refreshMe()
      showToast('求资源帖发布成功')
      return true
    } catch (err) { return fail(err) }
  }

  const addResource = async (form) => {
    if (!authed) return needLogin()
    try {
      const d = await meApi.createResource(form)
      await refreshMe()
      showToast(d?.merged
        ? `已合并到「${d.title}」，你的链接已加入，所有链接一次解锁`
        : '资源发布成功，审核通过后可赚 30 积分')
      return d || true
    } catch (err) { return fail(err) }
  }

  const adoptReply = async (requestId, replyId) => {
    if (!authed) return needLogin()
    try {
      await meApi.adopt(requestId, replyId)
      await refreshMe()
      showToast('已采纳，答主获得 40 积分')
      return true
    } catch (err) { return fail(err) }
  }

  const value = {
    state, showToast, toast, authed, me, loading,
    refreshMe, login, register, logout, changePassword,
    checkin, toggleFavorite, redeem, addPoints, setVip,
    updateName, addRequest, addResource, adoptReply,
    publicApi,
  }

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore() {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used within StoreProvider')
  return ctx
}

function reasonLabel(reason) {
  const map = {
    CHECKIN: '每日签到', PUBLISH: '发布资源审核通过', ADOPT: '回答被采纳',
    INVITE: '邀请好友注册', REDEEM: '兑换提取码', REFUND: '积分返还',
    ADMIN_ADJUST: '管理员调整', VIP_GRANT: 'VIP 授予', COMMENT: '评论奖励',
    BROWSE: '浏览奖励', DOWNLOAD_MILESTONE: '下载里程碑',
  }
  return map[reason] || reason
}
