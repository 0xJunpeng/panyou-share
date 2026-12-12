import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../store'
import { publicApi } from '../api/public'
import I from '../components/Icon'

// 列表只展示纯文本摘要，完整富文本在详情页渲染
// 互动消息类型 → 图标 / 底色 / 跳转按钮文案
const KIND_META = {
  COMMENT: { icon: 'ph:chat-circle-dots-fill', bg: 'bg-[#d6ff3f]', action: '查看资源' },
  REPLY: { icon: 'ph:arrow-bend-up-left-bold', bg: 'bg-[#e2dbff]', action: '查看资源' },
  WANT_REPLY: { icon: 'ph:chat-teardrop-text-fill', bg: 'bg-[#d6ff3f]', action: '查看帖子' },
  ADOPT: { icon: 'ph:medal-fill', bg: 'bg-[#ffe066]', action: '查看帖子' },
  LIKE: { icon: 'ph:thumbs-up-fill', bg: 'bg-[#ffd7e0]', action: '查看资源' },
}
const kindMeta = (k) => KIND_META[k] || KIND_META.COMMENT

const stripTags = (s) => String(s || '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ').trim()

export default function Notifications() {
  const { authed, showToast } = useStore()
  const navigate = useNavigate()
  const [items, setItems] = useState([])      // 站务公告
  const [inter, setInter] = useState([])      // 互动消息（评论 / 回复我）
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState(null)        // null = 自动（有未读互动优先看互动）
  const [onlyUnread, setOnlyUnread] = useState(true)
  // 置顶公告最多平铺 2 条，其余折叠，避免多条置顶把列表顶满
  const [pinnedOpen, setPinnedOpen] = useState(false)

  const load = () => {
    // 游客也能查看管理员发布的站务公告（首页已公开展示，这里保持一致）
    const noticeReq = authed ? publicApi.notifications() : publicApi.publicNotifications()
    const interReq = authed ? publicApi.myNotifications() : Promise.resolve([])
    Promise.all([noticeReq.catch(() => []), interReq.catch(() => [])])
      .then(([ns, is]) => {
        setItems(Array.isArray(ns) ? ns : [])
        setInter(Array.isArray(is) ? is : [])
        setLoading(false)
      })
  }
  useEffect(() => { setLoading(true); load() }, [authed]) // eslint-disable-line react-hooks/exhaustive-deps

  const noticeUnread = authed ? items.filter(n => !n.read).length : 0
  const interUnread = authed ? inter.filter(n => !n.read).length : 0
  const activeTab = tab || (interUnread > 0 ? 'interaction' : 'notice')

  const openNotice = async (n) => {
    if (!authed || n.read) return
    try {
      await publicApi.markNotificationRead(n.id)
      setItems(xs => xs.map(x => x.id === n.id ? { ...x, read: true } : x))
      window.dispatchEvent(new Event('panyou:notifications-read'))
    } catch { /* 静默 */ }
  }

  const readAll = async () => {
    try {
      if (activeTab === 'interaction') {
        await publicApi.markAllMyNotificationsRead()
        setInter(xs => xs.map(x => ({ ...x, read: true })))
      } else {
        await publicApi.markAllNotificationsRead()
        setItems(xs => xs.map(x => ({ ...x, read: true })))
      }
      window.dispatchEvent(new Event('panyou:notifications-read'))
      showToast('已全部标记为已读')
    } catch (e) { showToast(e?.message || '操作失败') }
  }

  const openInteraction = async (n) => {
    if (!n.read) {
      try {
        await publicApi.markMyNotificationRead(n.id)
        setInter(xs => xs.map(x => x.id === n.id ? { ...x, read: true } : x))
        window.dispatchEvent(new Event('panyou:notifications-read'))
      } catch { /* 静默 */ }
    }
    if (n.link) navigate(n.link)
  }

  // 只列未读时，已读的从视野消失，但仍可通过「全部」回看
  const shownNotices = onlyUnread && authed ? items.filter(n => !n.read) : items
  const pinnedNotices = shownNotices.filter(n => n.pinned)
  const restNotices = shownNotices.filter(n => !n.pinned)
  const pinnedVisible = pinnedOpen ? pinnedNotices : pinnedNotices.slice(0, 2)
  const pinnedHidden = Math.max(0, pinnedNotices.length - pinnedVisible.length)
  const shownInter = onlyUnread && authed ? inter.filter(n => !n.read) : inter
  const unread = noticeUnread + interUnread

  const noticeCard = (n) => (
    <Link key={n.id} to={`/notifications/${n.id}`} onClick={() => openNotice(n)}
      className={`block hard-card p-5 transition-colors hover:-translate-y-0.5 transition-transform ${authed && !n.read ? 'bg-[#fffbe6]' : 'bg-white'} ${n.pinned ? 'border-[#5b3df5]' : ''}`}>
      <div className="flex items-center gap-2 flex-wrap">
        {n.pinned && <span className="px-2 py-0.5 rounded-full bg-[#e2dbff] border-2 border-[#14121c] text-[10.5px] font-bold flex items-center gap-1"><I name="ph:push-pin-fill" /> 置顶</span>}
        {authed && !n.read && <span className="px-2 py-0.5 rounded-full bg-[#ff5a5f] text-white text-[10.5px] font-bold">未读</span>}
        <span className="text-[11px] text-[#14121c]/45 ml-auto">{n.time}</span>
      </div>
      <h2 className="font-bold text-[16px] mt-2">{n.title}</h2>
      <p className="text-[13px] text-[#14121c]/60 mt-1.5 leading-relaxed line-clamp-2">{stripTags(n.body).slice(0, 160) || '（无正文）'}</p>
      <div className="flex items-center gap-2 mt-3 text-[11px] text-[#14121c]/40">
        <span>发布人：{n.author}</span>
        <span className="ml-auto font-bold text-[#5b3df5] flex items-center gap-0.5">查看详情 <I name="ph:caret-right-bold" /></span>
      </div>
    </Link>
  )

  return (
    <div className="mt-6 max-w-[820px] mx-auto">
      <div className="flex items-start justify-between gap-3 mb-4 flex-wrap">
        <div>
          <h1 className="display text-[30px] flex items-center gap-2"><I name="ph:bell-fill" className="text-[#5b3df5]" /> 消息通知</h1>
          <p className="text-[12.5px] text-[#14121c]/50 mt-1">评论 / 回复等互动消息与管理员公告{unread > 0 ? ` · ${unread} 条未读` : ''}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {authed && (
            <div className="flex items-center p-1 rounded-full border-2 border-[#14121c] bg-white text-[11.5px] font-bold">
              <button onClick={() => setOnlyUnread(true)} className={`px-2.5 py-1 rounded-full ${onlyUnread ? 'bg-[#14121c] text-white' : ''}`}>未读</button>
              <button onClick={() => setOnlyUnread(false)} className={`px-2.5 py-1 rounded-full ${onlyUnread ? '' : 'bg-[#14121c] text-white'}`}>全部</button>
            </div>
          )}
          {authed && (activeTab === 'interaction' ? interUnread : noticeUnread) > 0 && (
            <button onClick={readAll} className="btn-hard bg-white px-3.5 py-2 text-[12px] font-bold">全部已读</button>
          )}
        </div>
      </div>

      {authed && (
        <div className="flex items-center gap-1.5 mb-4 p-1 rounded-2xl border-2 border-[#14121c] bg-white text-[12.5px] font-bold w-fit">
          <button onClick={() => setTab('interaction')}
            className={`px-3.5 py-1.5 rounded-xl flex items-center gap-1.5 ${activeTab === 'interaction' ? 'bg-[#14121c] text-white' : ''}`}>
            <I name="ph:chats-circle-fill" /> 互动消息
            {interUnread > 0 && <span className="px-1.5 rounded-full bg-[#ff5a5f] text-white text-[10px]">{interUnread}</span>}
          </button>
          <button onClick={() => setTab('notice')}
            className={`px-3.5 py-1.5 rounded-xl flex items-center gap-1.5 ${activeTab === 'notice' ? 'bg-[#14121c] text-white' : ''}`}>
            <I name="ph:megaphone-fill" /> 站务公告
            {noticeUnread > 0 && <span className="px-1.5 rounded-full bg-[#ff5a5f] text-white text-[10px]">{noticeUnread}</span>}
          </button>
        </div>
      )}

      {!authed && (
        <div className="mb-4 hard-card-sm p-3 bg-[#e2dbff] text-[12px] text-[#14121c]/70 flex items-center gap-2">
          <I name="ph:info-fill" className="text-[#5b3df5]" /> 站务公告对所有人开放，登录后可收到评论 / 回复提醒并记录已读状态。
          <Link to="/login" className="ml-auto font-bold text-[#5b3df5] hover:underline shrink-0">去登录 →</Link>
        </div>
      )}

      {loading ? (
        <div className="hard-card p-14 text-center text-[13px] text-[#14121c]/45">正在加载消息…</div>
      ) : activeTab === 'interaction' ? (
        shownInter.length === 0 ? (
          <div className="hard-card p-12 text-center">
            <I name="ph:chats-circle-fill" className="text-4xl text-[#14121c]/25" />
            <h2 className="display text-[20px] mt-3">{inter.length === 0 ? '暂无互动消息' : '互动消息都看完啦'}</h2>
            <p className="text-[13px] text-[#14121c]/50 mt-2">
              {inter.length === 0 ? '有人评论你的资源、回复或点赞你的评论、回复你的求资源帖时，会在这里提醒你' : `共 ${inter.length} 条互动记录`}
            </p>
            {inter.length > 0 && onlyUnread && (
              <button onClick={() => setOnlyUnread(false)} className="btn-hard bg-white px-4 py-2 text-[12.5px] font-bold mt-4">查看全部互动</button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {shownInter.map(n => (
              <button key={n.id} onClick={() => openInteraction(n)}
                className={`w-full text-left hard-card p-4 flex items-start gap-3 hover:-translate-y-0.5 transition-transform ${!n.read ? 'bg-[#fffbe6]' : 'bg-white'}`}>
                <div className={`w-9 h-9 rounded-xl border-2 border-[#14121c] grid place-items-center shrink-0 ${kindMeta(n.kind).bg}`}>
                  <I name={kindMeta(n.kind).icon} className="text-[15px]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {!n.read && <span className="shrink-0 w-2 h-2 rounded-full bg-[#ff5a5f]" />}
                    <span className="font-bold text-[13.5px] truncate">{n.title}</span>
                    <span className="ml-auto shrink-0 text-[11px] text-[#14121c]/40">{n.time}</span>
                  </div>
                  {n.body && <div className="text-[12px] text-[#14121c]/55 mt-1 line-clamp-2 leading-relaxed">{n.body}</div>}
                  <div className="text-[11px] text-[#5b3df5] font-bold mt-1.5 flex items-center gap-0.5">{kindMeta(n.kind).action} <I name="ph:caret-right-bold" /></div>
                </div>
              </button>
            ))}
          </div>
        )
      ) : shownNotices.length === 0 ? (
        <div className="hard-card p-12 text-center">
          <I name="ph:check-circle-fill" className="text-4xl text-[#2ea44f]" />
          <h2 className="display text-[20px] mt-3">{items.length === 0 ? '暂无消息通知' : '没有未读公告'}</h2>
          <p className="text-[13px] text-[#14121c]/50 mt-2">{items.length === 0 ? '管理员发布公告后会在这里显示' : `历史公告共 ${items.length} 条，已全部读完`}</p>
          {items.length > 0 && (
            <button onClick={() => setOnlyUnread(false)} className="btn-hard bg-white px-4 py-2 text-[12.5px] font-bold mt-4">查看历史公告</button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {pinnedVisible.map(noticeCard)}
          {pinnedHidden > 0 && (
            <button onClick={() => setPinnedOpen(true)}
              className="w-full rounded-[14px] border-2 border-dashed border-[#5b3df5]/45 bg-[#faf9ff] px-4 py-2.5 text-[12px] font-bold text-[#5b3df5] flex items-center justify-center gap-1.5 hover:bg-[#f2eeff]">
              <I name="ph:push-pin-fill" /> 还有 {pinnedHidden} 条置顶公告，展开查看 <I name="ph:caret-down-bold" />
            </button>
          )}
          {pinnedOpen && pinnedNotices.length > 2 && (
            <button onClick={() => setPinnedOpen(false)}
              className="w-full py-1 text-[11.5px] font-bold text-[#14121c]/45 hover:text-[#5b3df5] flex items-center justify-center gap-1">
              <I name="ph:caret-up-bold" /> 收起置顶公告
            </button>
          )}
          {restNotices.map(noticeCard)}
        </div>
      )}
    </div>
  )
}
