import React, { useEffect, useState } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { useStore } from '../store'
import { publicApi } from '../api/public'
import I from '../components/Icon'

// 通知详情：游客也能看；登录用户进入后自动标记已读并刷新铃铛未读数
export default function NotificationDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { authed } = useStore()
  const [n, setN] = useState(null)
  const [state, setState] = useState('loading') // loading | ok | missing

  useEffect(() => {
    let alive = true
    setState('loading')
    publicApi.notification(id)
      .then(d => {
        if (!alive) return
        setN(d)
        setState('ok')
        // 已读：只对登录用户生效，失败静默
        if (authed) {
          publicApi.markNotificationRead(d.id)
            // 通知铃铛红点监听此事件刷新未读数
            .then(() => window.dispatchEvent(new Event('panyou:notifications-read')))
            .catch(() => {})
        }
      })
      .catch(() => { if (alive) setState('missing') })
    return () => { alive = false }
  }, [id, authed]) // eslint-disable-line react-hooks/exhaustive-deps

  if (state === 'loading') {
    return <div className="mt-6 hard-card p-16 text-center text-[13px] text-[#14121c]/45">正在加载通知…</div>
  }

  if (state === 'missing' || !n) {
    return (
      <div className="mt-6 max-w-[820px] mx-auto hard-card p-14 text-center">
        <I name="ph:bell-slash-fill" className="text-4xl text-[#14121c]/25" />
        <h1 className="display text-[21px] mt-3">通知不存在或已被删除</h1>
        <p className="text-[13px] text-[#14121c]/50 mt-2">它可能已被管理员撤回，去看看其它公告吧。</p>
        <Link to="/notifications" className="btn-hard bg-[#d6ff3f] px-5 py-2.5 text-[13px] font-bold inline-block mt-5">返回消息列表</Link>
      </div>
    )
  }

  return (
    <div className="mt-6 max-w-[820px] mx-auto">
      <div className="flex items-center gap-2 text-[12px] text-[#14121c]/45">
        <Link className="hover:text-[#5b3df5]" to="/notifications">消息通知</Link>
        <I name="ph:caret-right" />
        <span className="text-[#14121c]/70 truncate">{n.title}</span>
      </div>

      <article className="hard-card p-7 mt-3">
        <div className="flex items-center gap-2 flex-wrap">
          {n.pinned && (
            <span className="px-2 py-0.5 rounded-full bg-[#e2dbff] border-2 border-[#14121c] text-[10.5px] font-bold flex items-center gap-1">
              <I name="ph:push-pin-fill" /> 置顶
            </span>
          )}
          <span className="text-[11.5px] text-[#14121c]/45 ml-auto">{n.time}</span>
        </div>
        <h1 className="display text-[27px] leading-snug mt-2">{n.title}</h1>
        <div className="flex items-center gap-2 mt-3 pb-4 border-b-2 border-dashed border-[#14121c]/15 text-[11.5px] text-[#14121c]/50">
          <span className="w-6 h-6 rounded-full border-2 border-[#14121c] bg-[#d6ff3f] grid place-items-center">
            <I name="ph:megaphone-fill" className="text-[11px]" />
          </span>
          发布人：<b className="text-[#14121c]/75">{n.author}</b>
        </div>
        {n.body.includes('<') ? (
          <div className="notice-rich text-[13.5px] text-[#14121c]/80 mt-4 leading-relaxed" dangerouslySetInnerHTML={{ __html: n.body }} />
        ) : (
          <p className="text-[13.5px] text-[#14121c]/80 mt-4 leading-relaxed whitespace-pre-line">{n.body}</p>
        )}
      </article>

      <div className="flex items-center justify-between gap-3 mt-5">
        <button onClick={() => navigate(-1)} className="btn-hard bg-white px-4 py-2.5 text-[12.5px] font-bold flex items-center gap-1.5">
          <I name="ph:arrow-left-bold" /> 返回
        </button>
        <Link to="/notifications" className="text-[12.5px] font-bold text-[#5b3df5] hover:underline">查看全部通知 →</Link>
      </div>
    </div>
  )
}
