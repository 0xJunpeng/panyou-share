import React, { useCallback, useEffect, useRef, useState } from 'react'
import { publicApi } from '../api/public'
import { useStore } from '../store'
import I from '../components/Icon'
import VipBadge from './VipBadge'

function fmtTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const diff = Date.now() - d.getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1) return '刚刚'
  if (m < 60) return `${m} 分钟前`
  if (m < 24 * 60) return `${Math.floor(m / 60)} 小时前`
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// 两层结构：顶层评论 + 其全部回复（均按时间正序）
// 「回复的回复」parentId 指向另一条回复，需向上追溯到根评论归组，否则会丢失
function buildThreads(list) {
  const byId = new Map(list.map(c => [c.id, { ...c, replies: [] }]))
  const roots = []
  for (const node of byId.values()) {
    if (!node.parentId) { roots.push(node); continue }
    let pid = node.parentId, guard = 0
    while (byId.has(pid) && byId.get(pid).parentId && guard++ < 20) pid = byId.get(pid).parentId
    if (byId.has(pid)) byId.get(pid).replies.push(node)
    else roots.push(node) // 父评论已被删除 → 提升为顶层显示
  }
  // 按时间正序
  roots.forEach(r => r.replies.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)))
  return roots
}

// 点赞按钮：已赞为实心图标 + 品牌色，未赞为描边；0 赞时显示「赞」占位避免跳动
function LikeButton({ c, onClick, small }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={c.liked ? '取消点赞' : '点赞'}
      className={`flex items-center gap-1 font-bold transition-colors ${small ? 'text-[10.5px]' : 'text-[11.5px]'} ${c.liked ? 'text-[#5b3df5]' : 'text-[#14121c]/45 hover:text-[#5b3df5]'}`}
    >
      <I name={c.liked ? 'ph:thumbs-up-fill' : 'ph:thumbs-up'} />
      {c.likes > 0 ? c.likes : '赞'}
    </button>
  )
}

export default function Comments({ resourceId }) {
  const { authed, showToast, state, me } = useStore()
  const [threads, setThreads] = useState([])
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [text, setText] = useState('')
  const [replyTo, setReplyTo] = useState(null) // { id, user }
  const [replyText, setReplyText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const replyInputRef = useRef(null)

  const load = useCallback(() => {
    if (!resourceId) return
    setLoading(true)
    publicApi.comments(resourceId)
      .then((list) => {
        setThreads(buildThreads(list || []))
        setCount((list || []).length)
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [resourceId])

  useEffect(load, [load])

  // 只更新单条评论（顶层或回复），避免整列表重渲染导致的输入框失焦
  const patchComment = useCallback((id, fn) => {
    setThreads(ts => ts.map(t => {
      if (t.id === id) return fn(t)
      if (!t.replies.some(r => r.id === id)) return t
      return { ...t, replies: t.replies.map(r => (r.id === id ? fn(r) : r)) }
    }))
  }, [])

  const toggleLike = async (c) => {
    if (!authed) { showToast('登录后才能点赞'); return }
    // 乐观更新，失败再回滚
    patchComment(c.id, x => ({ ...x, liked: !x.liked, likes: Math.max(0, (x.likes || 0) + (x.liked ? -1 : 1)) }))
    try {
      const d = await publicApi.likeComment(c.id)
      patchComment(c.id, x => ({ ...x, liked: !!d?.liked, likes: Number(d?.likes) || 0 }))
    } catch (err) {
      patchComment(c.id, x => ({ ...x, liked: !!c.liked, likes: c.likes || 0 }))
      showToast(err?.message || '操作失败，请稍后再试')
    }
  }

  // 本人可删自己的评论；管理员/版主可删任意评论（后端同样校验）
  const canDelete = (c) => authed && (c.userId === me?.id || (me?.role && me.role !== 'USER'))

  const removeComment = async (c) => {
    if (!window.confirm('确定删除这条评论吗？它下面的回复也会一起删除，不可恢复。')) return
    try {
      await publicApi.deleteComment(c.id)
      showToast('评论已删除')
      load()
    } catch (err) {
      showToast(err?.message || '删除失败，请稍后再试')
    }
  }

  const openReply = (c) => {
    setReplyTo({ id: c.id, user: c.user })
    setReplyText('')
    setTimeout(() => replyInputRef.current?.focus(), 50)
  }

  const send = async () => {
    const content = replyTo ? replyText.trim() : text.trim()
    if (!content) return
    if (!authed) { showToast('请先登录后再评论'); return }
    setSubmitting(true)
    try {
      await publicApi.createComment(resourceId, content, replyTo?.id)
      showToast(replyTo ? '回复发布成功' : '评论发布成功')
      setText(''); setReplyText(''); setReplyTo(null)
      load()
    } catch (err) {
      showToast(err?.message || '发布失败，请稍后再试')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="mt-8 hard-card p-6">
      <h2 className="display text-[22px] flex items-center gap-2">
        <I name="ph:chats-fill" className="text-[#5b3df5]" /> 评论区
        <span className="text-[#14121c]/40 text-[15px]">({count})</span>
      </h2>

      <form
        className="mt-5"
        onSubmit={(e) => { e.preventDefault(); if (!replyTo) send() }}
      >
        <textarea
          value={text} onChange={e => setText(e.target.value)} rows="3"
          placeholder={authed ? '说说你的看法、求更清晰的版本、报个链接状态…' : '登录后即可发表评论'}
          className="w-full border-2 border-[#14121c]/20 rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-[#5b3df5] resize-none"
        />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-[11px] text-[#14121c]/40 flex items-center gap-2">{state.isVip && (!state.vipUntil || new Date(state.vipUntil).getTime() > Date.now()) && <VipBadge />} {text.length}/1000</span>
          <button type="button" onClick={() => send()} disabled={!text.trim() || submitting}
            className="btn-hard bg-[#14121c] text-white px-5 py-2 text-[12.5px] font-bold disabled:opacity-40">
            {submitting ? '发布中…' : '发表评论'}
          </button>
        </div>
      </form>

      {/* 回复输入条 */}
      {replyTo && (
        <div className="mt-3 rounded-xl border-2 border-[#5b3df5] bg-[#f3f0ff] p-3">
          <div className="flex items-center gap-2 text-[12px] font-bold text-[#5b3df5]">
            <I name="ph:caret-double-right-fill" /> 回复 @{replyTo.user}
            <button type="button" onClick={() => setReplyTo(null)} className="ml-auto text-[#14121c]/40 hover:text-[#14121c]"><I name="ph:x-bold" /></button>
          </div>
          <div className="mt-2 flex gap-2">
            <input ref={replyInputRef} value={replyText} onChange={e => setReplyText(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); send() } }}
              placeholder={`回复 @${replyTo.user}…`}
              className="flex-1 border-2 border-[#14121c]/20 rounded-lg px-3 py-2 text-[12.5px] outline-none focus:border-[#5b3df5] bg-white" />
            <button type="button" onClick={() => send()} disabled={!replyText.trim() || submitting}
              className="btn-hard bg-[#5b3df5] text-white px-4 py-2 text-[12px] font-bold disabled:opacity-40">发送</button>
          </div>
        </div>
      )}

      <div className="mt-6 space-y-5">
        {loading && <p className="text-[13px] text-[#14121c]/45 py-4 text-center">正在加载评论…</p>}
        {!loading && threads.map(t => (
          <div key={t.id} className="rounded-2xl border-2 border-[#14121c]/15 bg-white p-4">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-[#e2dbff] border-2 border-[#14121c] grid place-items-center text-[12px] font-bold">{(t.user || '友')[0]}</div>
              <span className="font-bold text-[13px]">{t.user}</span>
              {t.vip && <VipBadge />}
              <span className="text-[11px] text-[#14121c]/40">{fmtTime(t.createdAt)}</span>
              <div className="ml-auto flex items-center gap-3">
                <LikeButton c={t} onClick={() => toggleLike(t)} />
                <button onClick={() => openReply(t)} className="text-[11.5px] font-bold text-[#5b3df5] hover:underline">回复</button>
                {canDelete(t) && (
                  <button onClick={() => removeComment(t)} title="删除这条评论"
                    className="text-[11.5px] font-bold text-[#14121c]/35 hover:text-[#ff5a5f]">删除</button>
                )}
              </div>
            </div>
            <p className="text-[13px] text-[#14121c]/75 mt-2.5 leading-relaxed whitespace-pre-line">{t.body}</p>

            {t.replies.length > 0 && (
              <div className="mt-3 space-y-3 border-l-2 border-[#5b3df5]/25 pl-3.5 ml-3">
                {t.replies.map(c => (
                  <div key={c.id} className="flex items-start gap-2">
                    <div className="w-6 h-6 shrink-0 rounded-full bg-[#d6ff3f] border-2 border-[#14121c] grid place-items-center text-[10px] font-bold">{(c.user || '友')[0]}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-[12px]">{c.user}</span>
                        {c.vip && <VipBadge />}
                        {c.replyTo && <span className="text-[10.5px] text-[#5b3df5]">回复 @{c.replyTo}</span>}
                        <span className="text-[10.5px] text-[#14121c]/35">{fmtTime(c.createdAt)}</span>
                      </div>
                      <p className="text-[12.5px] text-[#14121c]/70 mt-1 leading-relaxed whitespace-pre-line">{c.body}</p>
                      <div className="mt-1 flex items-center gap-3">
                        <LikeButton c={c} onClick={() => toggleLike(c)} small />
                        <button onClick={() => openReply(c)} className="text-[10.5px] font-bold text-[#5b3df5]/80 hover:underline">回复</button>
                        {canDelete(c) && (
                          <button onClick={() => removeComment(c)} title="删除这条回复"
                            className="text-[10.5px] font-bold text-[#14121c]/30 hover:text-[#ff5a5f]">删除</button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        {!loading && threads.length === 0 && (
          <p className="text-[13px] text-[#14121c]/45 py-6 text-center">还没有评论，抢个沙发吧。</p>
        )}
      </div>
    </section>
  )
}
