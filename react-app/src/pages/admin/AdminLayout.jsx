import React from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { useStore } from '../../store'
import I from '../../components/Icon'
import { RequireAdmin } from '../../components/admin/ui'

const NAV = [
  { to: '/admin', label: '仪表盘', icon: 'ph:squares-four-fill', end: true },
  { to: '/admin/users', label: '用户管理', icon: 'ph:users-three-fill' },
  { to: '/admin/vip', label: 'VIP 授予', icon: 'ph:crown-simple-fill' },
  { to: '/admin/resources', label: '资源管理', icon: 'ph:folder-open-fill' },
  { to: '/admin/requests', label: '帖子管理', icon: 'ph:chat-centered-text-fill' },
  { to: '/admin/reports', label: '举报处理', icon: 'ph:flag-fill' },
  { to: '/admin/notifications', label: '消息通知', icon: 'ph:bell-fill' },
  { to: '/admin/audit', label: '审计日志', icon: 'ph:scroll-fill' },
]

export default function AdminLayout() {
  const { me, logout } = useStore()
  return (
    <RequireAdmin>
      <div className="mt-6">
        <div className="hard-card p-4 sm:p-5 bg-[#14121c] text-white flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10.5px] tracking-[0.18em] text-white/50 font-bold">PANYOU ADMIN CONSOLE</div>
            <h1 className="display text-[22px] sm:text-[26px] truncate">站点管理后台</h1>
          </div>
          <div className="flex items-center gap-2 flex-wrap text-[12px]">
            <span className="px-3 py-1.5 rounded-full bg-[#d6ff3f] text-[#14121c] border-2 border-white font-bold truncate max-w-[160px]">
              <I name="ph:shield-check-fill" className="mr-1" />{me?.nickname}
            </span>
            <Link to="/" className="px-3 py-1.5 rounded-full border-2 border-white font-bold hover:bg-white/10">返回前台</Link>
            <button onClick={logout} className="px-3 py-1.5 rounded-full border-2 border-white/40 font-bold hover:bg-white/10">退出</button>
          </div>
        </div>

        <div className="mt-4 lg:hidden flex flex-wrap gap-2">
          {NAV.map(n => (
            <NavLink key={n.to} to={n.to} end={n.end}
              className={({ isActive }) => `px-3 py-2 rounded-xl border-2 border-[#14121c] text-[11.5px] font-bold flex items-center gap-1 ${isActive ? 'bg-[#d6ff3f]' : 'bg-white'}`}>
              <I name={n.icon} />{n.label}
            </NavLink>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-5 items-start">
          <aside className="hidden lg:block hard-card p-3 sticky top-4">
            <div className="text-[10.5px] tracking-[0.16em] font-bold text-[#14121c]/40 px-3 py-2">MANAGEMENT</div>
            <nav className="space-y-1">
              {NAV.map(n => (
                <NavLink key={n.to} to={n.to} end={n.end}
                  className={({ isActive }) => `flex items-center gap-2 px-3 py-2.5 rounded-xl text-[13px] font-bold border-2 ${isActive ? 'bg-[#d6ff3f] border-[#14121c]' : 'border-transparent hover:bg-[#f1f0ec]'}`}>
                  <I name={n.icon} className="text-base" />{n.label}
                </NavLink>
              ))}
            </nav>
            <div className="mt-4 px-3 py-3 rounded-xl bg-[#fff9e6] border-2 border-[#14121c] text-[11px] leading-relaxed text-[#14121c]/60">
              所有变更均写入审计日志；VIP 授予支持到期时间、续期与撤销。
            </div>
          </aside>
          <div className="min-w-0 pb-10"><Outlet /></div>
        </div>
      </div>
    </RequireAdmin>
  )
}
