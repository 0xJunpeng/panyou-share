import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { adminApi } from '../../api/admin'
import { errorMessage } from '../../api/client'
import I from '../../components/Icon'

export default function Dashboard() {
  const [s, setS] = useState(null)
  const [err, setErr] = useState('')
  const [online, setOnline] = useState([])
  useEffect(() => {
    adminApi.stats().then(setS).catch(e => setErr(errorMessage(e)))
    adminApi.onlineUsers().then(setOnline).catch(() => {})
  }, [])

  const cards = [
    ['用户总数', s?.totalUsers, 'ph:users-three-fill', 'bg-[#e2dbff]'],
    ['资源总数', s?.totalResources, 'ph:folder-open-fill', 'bg-[#ffd9da]'],
    ['有效 VIP', s?.activeVip, 'ph:crown-simple-fill', 'bg-[#d6ff3f]'],
    ['7 天内到期', s?.expiringVip, 'ph:hourglass-high-fill', 'bg-[#ffeec2]'],
    ['待审资源', s?.pendingResources, 'ph:clock-counter-clockwise-fill', 'bg-[#fff3cd]'],
    ['待处理举报', s?.openReports, 'ph:flag-fill', 'bg-[#c9f0ff]'],
    ['求助帖', s?.totalRequests, 'ph:chat-centered-text-fill', 'bg-[#ffe3c9]'],
    ['积分总量', s?.totalPoints, 'ph:coin-fill', 'bg-[#eef7d0]'],
  ]

  return (
    <>
      <h2 className="display text-[26px]">仪表盘</h2>
      <p className="text-[12.5px] text-[#14121c]/50 mt-1">站点实时概览，所有列表页均支持关键词检索、筛选、排序与分页。</p>
      {err && <div className="mt-3 rounded-xl bg-[#ffd9da] border-2 border-[#ff5a5f] px-4 py-3 text-[12.5px] font-semibold text-[#c93136]">{err}</div>}
      <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map(([label, value, icon, bg]) => (
          <div key={label} className={`hard-card-sm p-4 ${bg}`}>
            <I name={icon} className="text-xl" />
            <div className="display text-[28px] mt-2">{value ?? '—'}</div>
            <div className="text-[11.5px] font-bold text-[#14121c]/55">{label}</div>
          </div>
        ))}
      </div>
      <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="hard-card p-5">
          <h3 className="display text-[19px] flex items-center gap-2"><I name="ph:users-three-fill" className="text-[#5b3df5]" /> 当前在线（{online.length}）</h3>
          <p className="text-[11.5px] text-[#14121c]/45 mt-1">3 分钟内有请求的登录用户，用于核对首页在线人数</p>
          <div className="mt-3 space-y-2">
            {online.length === 0 ? <p className="text-[12.5px] text-[#14121c]/45 py-4 text-center">当前无人在线</p> : online.map(u => (
              <div key={u.id} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#eef7d0] border-2 border-[#14121c]">
                <span className="w-2 h-2 rounded-full bg-[#39b54a]" />
                <b className="text-[12.5px]">{u.nickname}</b>
                <span className="text-[11px] text-[#14121c]/45">@{u.username}</span>
                <span className="ml-auto text-[10.5px] text-[#14121c]/40">{new Date(u.lastSeen).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="hard-card p-5">
          <h3 className="display text-[19px] flex items-center gap-2"><I name="ph:list-checks-fill" className="text-[#5b3df5]" /> 待办事项</h3>
          <div className="mt-3 space-y-2">
            {[
              ['待审核资源', s?.pendingResources, '/admin/resources', '去审核'],
              ['待处理举报', s?.openReports, '/admin/reports', '去处理'],
              ['7 天内到期 VIP', s?.expiringVip, '/admin/users', '查看用户'],
            ].map(([label, n, to, action]) => (
              <div key={label} className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-[#f8f7f2] border-2 border-[#14121c]/15">
                <span className="text-[12.5px] font-semibold truncate">{label} <b className="text-[#5b3df5]">{n ?? '—'}</b></span>
                <Link to={to} className="text-[11.5px] font-bold text-[#5b3df5] whitespace-nowrap">{action} →</Link>
              </div>
            ))}
          </div>
        </div>
        <div className="hard-card p-5 bg-[#fff9e6]">
          <h3 className="display text-[19px] flex items-center gap-2"><I name="ph:lightning-fill" className="text-[#e0a100]" /> 快捷操作</h3>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {[
              ['用户检索', '/admin/users', 'ph:users-three-fill'],
              ['授予 VIP', '/admin/vip', 'ph:crown-simple-fill'],
              ['资源检索', '/admin/resources', 'ph:folder-open-fill'],
              ['审计日志', '/admin/audit', 'ph:scroll-fill'],
            ].map(([label, to, icon]) => (
              <Link key={label} to={to} className="hard-card-sm bg-white px-3 py-3 text-[12.5px] font-bold flex items-center gap-2 hover:-translate-y-0.5 transition-transform">
                <I name={icon} />{label}
              </Link>
            ))}
          </div>
          <p className="mt-4 text-[11.5px] text-[#14121c]/55 leading-relaxed">
            管理员可管理全部用户、资源、帖子与举报；VIP 支持按时长授予、续期、指定到期日、永久与撤销，每次操作都写授予流水和审计日志。
          </p>
        </div>
      </div>
    </>
  )
}
