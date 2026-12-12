import React, { useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store'
import { publicApi } from '../api/public'
import I from './Icon'

const NAV = [
  { to: '/', label: '首页', end: true },
  { to: '/resources', label: '资源库' },
  { to: '/wanted', label: '求资源' },
  { to: '/links', label: '网站分享' },
  { to: '/tasks', label: '签到积分' },
  { to: '/vip', label: 'VIP' },
]

const TAB_BAR = [
  { to: '/', label: '首页', icon: 'ph:house-fill', end: true },
  { to: '/resources', label: '资源库', icon: 'ph:compass-fill' },
  { to: '/wanted', label: '求资源', icon: 'ph:magnifying-glass-fill' },
  { to: '/links', label: '网站', icon: 'ph:link-fill' },
  { to: '/tasks', label: '签到', icon: 'ph:calendar-check-fill' },
  { to: '/profile', label: '我的', icon: 'ph:user-circle-fill' },
]

export function Announcement() {
  const [stats, setStats] = useState(null)
  const location = useLocation()
  useEffect(() => {
    let alive = true
    publicApi.stats().then(d => { if (alive) setStats(d) }).catch(() => {})
    return () => { alive = false }
  }, [location.pathname])
  return (
    <div className="bg-[#14121c] text-[#fffaf0] text-[12.5px]">
      <div className="max-w-[1240px] mx-auto px-3 sm:px-6 h-9 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <I name="ph:megaphone-fill" className="text-[#d6ff3f] text-base shrink-0" />
          <span className="truncate">全站资源均来自网友自发分享，仅用于学习交流，请于 24 小时内删除</span>
        </div>
        <div className="hidden sm:flex items-center gap-4 shrink-0">
          {stats && (
            <>
              <span className="flex items-center gap-1 whitespace-nowrap text-white/70"><I name="ph:users-three-fill" className="text-[#d6ff3f]" /> 在线 {Number(stats.online || 0)}</span>
              <Link to="/tasks" className="flex items-center gap-1 whitespace-nowrap text-white/70 hover:text-[#d6ff3f]"><I name="ph:calendar-check-fill" className="text-[#d6ff3f]" /> 今日签到 {Number(stats.checkedToday || 0)}</Link>
              <span className="text-white/30">|</span>
            </>
          )}
          <Link className="hover:text-[#d6ff3f] whitespace-nowrap" to="/tasks">每日签到得 5-30 积分</Link>
          <span className="text-white/30">|</span>
          <Link className="hover:text-[#d6ff3f] whitespace-nowrap" to="/vip">VIP 全站免积分</Link>
        </div>
      </div>
    </div>
  )
}

export function Header() {
  const { state, me, authed, logout, showToast } = useStore()
  const navigate = useNavigate()
  const [unread, setUnread] = useState(0)
  const location = useLocation()

  // 未读通知数（铃铛红点），登录时拉取；切换页面后刷新
  useEffect(() => {
    if (!authed) { setUnread(0); return }
    let alive = true
    const load = () => publicApi.unreadCount()
      .then(d => { if (alive) setUnread(Number(d?.count) || 0) })
      .catch(() => {})
    load()
    // 在通知详情页标记已读后立即刷新红点，无需等下次跳转
    const onChange = () => load()
    window.addEventListener('panyou:notifications-read', onChange)
    return () => { alive = false; window.removeEventListener('panyou:notifications-read', onChange) }
  }, [authed, location.pathname])

  const doLogout = async () => {
    await logout()
    showToast('已退出登录')
    navigate('/')
  }

  return (
    <header className="sticky top-0 z-40 bg-[#fffaf0] border-b-2 border-[#14121c] glass-nav">
      <div className="max-w-[1240px] mx-auto px-3 sm:px-6">
        <div className="h-[64px] sm:h-[72px] flex items-center gap-3 sm:gap-7">
          <Link className="flex items-center gap-2.5 shrink-0" to="/">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-[13px] bg-[#d6ff3f] border-2 border-[#14121c] shadow-[3px_3px_0_0_#14121c] grid place-items-center">
              <I name="ph:cloud-arrow-up-fill" className="text-xl" />
            </div>
            <div>
              <div className="display text-[17px] sm:text-[19px] leading-none">盘友圈</div>
              <div className="text-[10px] tracking-[0.18em] text-[#14121c]/50 mt-1 hidden sm:block">PANYOU SHARE</div>
            </div>
          </Link>
          <nav className="hidden lg:flex items-center gap-1 text-[14px] font-medium">
            {NAV.map(n => (
              <NavLink key={n.to} to={n.to} end={n.end}
                className={({ isActive }) => `px-3.5 py-2 rounded-full whitespace-nowrap ${isActive ? 'bg-[#14121c] text-white' : 'hover:bg-[#14121c]/8'}`}>
                {n.label}
                {n.label === 'VIP' && <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded-full bg-[#ff5a5f] text-white font-bold align-middle">特惠</span>}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-2.5">
            {me?.role === 'ADMIN' && (
              <Link to="/admin" className="hidden sm:grid w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 border-[#14121c] bg-[#d6ff3f] place-items-center shrink-0" title="管理后台">
                <I name="ph:shield-check-fill" className="text-lg" />
              </Link>
            )}
            {!authed && (
              <Link to="/login" className="hidden sm:block px-3 py-2 rounded-full border-2 border-[#14121c] bg-white text-[12px] font-bold whitespace-nowrap shrink-0">登录 / 注册</Link>
            )}
            <div className="flex items-center gap-1.5 h-9 sm:h-10 pl-2.5 sm:pl-3.5 pr-1.5 sm:pr-2 rounded-full border-2 border-[#14121c] bg-white text-[12px] sm:text-[13px] font-semibold shrink-0">
              <I name="ph:coin-fill" className="text-[#ffb020] text-lg" />
              <span>{state.points.toLocaleString()}</span>
              <Link className="ml-0.5 px-2 py-1 rounded-full bg-[#d6ff3f] border-2 border-[#14121c] text-[11px] whitespace-nowrap" to="/tasks">签到</Link>
            </div>
            <Link className="relative hidden sm:grid w-10 h-10 rounded-full border-2 border-[#14121c] bg-white place-items-center hover:bg-[#d6ff3f] shrink-0" to="/notifications" title="消息通知">
              <I name="ph:bell-fill" className="text-lg" />
              {unread > 0 && <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#ff5a5f] border-2 border-[#fffaf0] text-white text-[10px] font-bold grid place-items-center">{unread > 99 ? '99+' : unread}</span>}
            </Link>
            {authed ? (
              <div className="flex items-center gap-2 shrink-0 group relative">
                <Link to="/profile" className="flex items-center gap-2" title="个人中心">
                  <img alt="用户头像" className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 border-[#14121c] object-cover bg-[#c9b8ff]" src={state.user.avatar} />
                  <div className="leading-tight hidden xl:block">
                    <div className="text-[13px] font-bold">{state.user.name}</div>
                    <div className="text-[11px] text-[#14121c]/50">Lv.{state.user.level} {state.user.title}</div>
                  </div>
                </Link>
                <button onClick={doLogout} title="退出登录"
                  className="hidden sm:grid w-8 h-8 rounded-full border-2 border-[#14121c]/25 bg-white place-items-center hover:bg-[#ffd9da] hover:border-[#ff5a5f] text-[#14121c]/55 hover:text-[#c93136]">
                  <I name="ph:sign-out-fill" className="text-sm" />
                </button>
              </div>
            ) : (
              <Link to="/profile" className="flex items-center gap-2 shrink-0" title="个人中心">
                <img alt="用户头像" className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 border-[#14121c] object-cover bg-[#c9b8ff]" src={state.user.avatar} />
              </Link>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}

export function TabBar() {
  const { state } = useStore()
  return (
    <nav className="glass-nav lg:hidden fixed bottom-0 left-0 right-0 z-50 border-t-2 border-[#14121c] pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(20,18,28,0.08)]">
      <div className="max-w-[520px] mx-auto flex">
        {TAB_BAR.map(t => (
          <NavLink key={t.to} to={t.to} end={t.end}
            className={({ isActive }) => `relative flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 py-2 transition-colors ${isActive ? 'text-[#5b3df5]' : 'text-[#14121c]/50'}`}>
            {({ isActive }) => (
              <>
                {isActive && <span className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[3px] rounded-b-full bg-[#5b3df5]" />}
                <span className={`relative grid place-items-center w-7 h-7 rounded-lg ${isActive ? 'bg-[#e2dbff]' : ''}`}>
                  <I name={t.icon} className="text-lg" />
                  {t.label === '签到' && !state.checkedToday && (
                    <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#ff5a5f] border-2 border-[#fffaf0]" />
                  )}
                </span>
                <span className={`text-[10.5px] leading-none ${isActive ? 'font-bold' : 'font-semibold'}`}>{t.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

export function Footer() {
  return (
    // pb-16：移动端底部固定 TabBar 的占位（原先是页脚后的独立 spacer，改 flex 布局后并入页脚内边距）
    <footer className="border-t-2 border-[#14121c] bg-white pb-16 lg:pb-0">
      <div className="max-w-[1240px] mx-auto px-3 sm:px-6 py-7 sm:py-9 flex flex-col sm:flex-row items-start justify-between gap-6 text-[12.5px] text-[#14121c]/55">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <div className="w-7 h-7 rounded-lg bg-[#d6ff3f] border-2 border-[#14121c] grid place-items-center">
              <I name="ph:cloud-arrow-up-fill" />
            </div>
            <span className="display text-[15px] text-[#14121c]">盘友圈</span>
          </div>
          <p>网友共建的网盘资源分享社区 · 请支持正版，资源仅用于学习交流</p>
        </div>
        <div className="flex gap-10">
          <div className="space-y-1.5">
            <div className="font-bold text-[#14121c] mb-2">逛逛</div>
            <Link className="block hover:text-[#5b3df5]" to="/resources">全部资源</Link>
            <Link className="block hover:text-[#5b3df5]" to="/wanted">求资源广场</Link>
            <Link className="block hover:text-[#5b3df5]" to="/tasks">签到积分</Link>
          </div>
          <div className="space-y-1.5">
            <div className="font-bold text-[#14121c] mb-2">我的</div>
            <Link className="block hover:text-[#5b3df5]" to="/profile">个人中心</Link>
            <Link className="block hover:text-[#5b3df5]" to="/vip">开通 VIP</Link>
            <Link className="block hover:text-[#5b3df5]" to="/tasks">邀请好友</Link>
          </div>
        </div>
      </div>
    </footer>
  )
}

export function Toast() {
  const { toast } = useStore()
  if (!toast) return null
  return (
    <div className="fixed bottom-24 lg:bottom-8 left-1/2 -translate-x-1/2 z-[60] px-5 py-3 rounded-full bg-[#14121c] text-white text-[13px] font-semibold border-2 border-[#d6ff3f] toast-show max-w-[calc(100vw-32px)] text-center">
      {toast}
    </div>
  )
}

export default function Layout({ children }) {
  const location = useLocation()
  return (
    <div className="min-h-screen flex-1 w-full flex flex-col">
      <Announcement />
      <Header />
      {/* main 占满剩余高度：内容少时把页脚顶到屏幕底部，内容多时正常跟随滚动 */}
      <main key={location.pathname} className="flex-1 w-full max-w-[1240px] mx-auto px-6 pb-28 lg:pb-10 page-enter">{children}</main>
      <Footer />
      <TabBar />
      <Toast />
    </div>
  )
}
