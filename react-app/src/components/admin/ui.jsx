import React from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../../store'
import I from '../Icon'

const chip = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full border-2 border-[#14121c] text-[10.5px] font-bold whitespace-nowrap'

export function RoleBadge({ role }) {
  const map = {
    ADMIN: ['站点管理员', 'bg-[#d6ff3f]'],
    MODERATOR: ['审核员', 'bg-[#c9f0ff]'],
    USER: ['普通用户', 'bg-[#f1f0ec]'],
  }
  const [text, bg] = map[role] || map.USER
  return <span className={`${chip} ${bg}`}>{text}</span>
}

export function StatusBadge({ status }) {
  const map = {
    ACTIVE: ['正常', 'bg-[#eef7d0]'],
    SUSPENDED: ['已封禁', 'bg-[#ffd9da]'],
    APPROVED: ['已通过', 'bg-[#eef7d0]'],
    PENDING: ['待审核', 'bg-[#fff3cd]'],
    REJECTED: ['已驳回', 'bg-[#ffd9da]'],
    OPEN: ['进行中', 'bg-[#fff3cd]'],
    SOLVED: ['已解决', 'bg-[#eef7d0]'],
    CLOSED: ['已关闭', 'bg-[#f1f0ec]'],
    RESOLVED: ['已处理', 'bg-[#eef7d0]'],
    DISMISSED: ['已忽略', 'bg-[#f1f0ec]'],
  }
  const [text, bg] = map[status] || ['—', 'bg-[#f1f0ec]']
  return <span className={`${chip} ${bg}`}>{text}</span>
}

export function VipBadge({ row }) {
  if (row.vipPermanent) return <span className={`${chip} bg-[#d6ff3f]`}><I name="ph:crown-simple-fill" /> 永久</span>
  const until = row.vipUntil ? new Date(row.vipUntil) : null
  if (!until) return <span className={`${chip} bg-[#f1f0ec]`}>无</span>
  const days = Math.ceil((until - new Date()) / 86400000)
  if (days <= 0) return <span className={`${chip} bg-[#f1f0ec]`}>已过期</span>
  if (days <= 7) return <span className={`${chip} bg-[#ffeec2]`}>即将到期 · {days} 天</span>
  return <span className={`${chip} bg-[#e2dbff]`}><I name="ph:crown-simple-fill" /> 有效 · {days} 天</span>
}

export function fmtTime(v) {
  if (!v) return '—'
  const d = new Date(v)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function RequireAdmin({ children }) {
  const { authed, me } = useStore()
  if (!authed) {
    return (
      <div className="mt-8 hard-card p-8 sm:p-12 text-center">
        <I name="ph:lock-key-fill" className="text-4xl text-[#5b3df5]" />
        <h1 className="display text-[28px] mt-4">需要登录</h1>
        <p className="text-[13px] text-[#14121c]/55 mt-2">管理后台仅对管理员开放，请先登录管理员账号。</p>
        <Link to="/login?next=/admin" className="btn-hard inline-flex mt-5 bg-[#d6ff3f] px-6 py-2.5 text-[13px] font-bold">前往登录</Link>
      </div>
    )
  }
  if (!me) {
    return <div className="mt-8 hard-card p-10 text-center text-[13px] text-[#14121c]/50">正在校验管理员权限…</div>
  }
  if (me.role !== 'ADMIN') {
    return (
      <div className="mt-8 hard-card p-8 sm:p-12 text-center bg-[#fff0f0]">
        <I name="ph:warning-octagon-fill" className="text-4xl text-[#ff5a5f]" />
        <h1 className="display text-[30px] mt-4">403 · 无权访问</h1>
        <p className="text-[13px] text-[#14121c]/55 mt-2">当前账号角色为 {me.role}，只有 ADMIN 可以进入管理后台。</p>
        <Link to="/" className="btn-hard inline-flex mt-5 bg-white px-6 py-2.5 text-[13px] font-bold">返回首页</Link>
      </div>
    )
  }
  return children
}

export function Modal({ title, onClose, children, wide }) {
  return (
    <div className="fixed inset-0 z-[80] bg-[#14121c]/45 grid place-items-center p-4" onClick={onClose}>
      <div className={`w-full ${wide ? 'max-w-[640px]' : 'max-w-[480px]'} max-h-[88vh] overflow-y-auto hard-card bg-white p-5 sm:p-6`}
        onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="display text-[21px]">{title}</h3>
          <button onClick={onClose} className="w-9 h-9 rounded-full border-2 border-[#14121c] grid place-items-center hover:bg-[#ffd9da]"><I name="ph:x-bold" /></button>
        </div>
        {children}
      </div>
    </div>
  )
}
