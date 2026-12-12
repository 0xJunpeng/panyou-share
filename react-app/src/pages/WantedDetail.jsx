import React, { useState, useEffect, useCallback } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../store'
import { meApi, publicApi } from '../api/public'
import I from '../components/Icon'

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

export default function WantedDetail() {
  const { id } = useParams()
  const { showToast, publicApi } = useStore()
  // 后端真实数据；初始 null，加载完成后渲染（避免用 mock 假数据）
  const [q, setQ] = useState(null)
  const [replies, setReplies] = useState([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [reply, setReply] = useState('')
  // 当前登录用户（用于判断采纳/删除权限：发帖人或管理员/版主）
  const [me, setMe] = useState(null)
  const navigate = useNavigate()

  const load = useCallback(() => {
    setLoading(true)
    setNotFound(false)
    publicApi.request(id)
      .then((d) => {
        // 详情接口返回扁平结构（字段在顶层 + replyList），兼容 { request, replyList } 包装
        const req = d.request || d
        setQ(req)
        setReplies((d.replyList || d.reply_list || []).map(r => ({
          id: r.id,
          user: '@' + r.authorName,
          time: fmtTime(r.createdAt),
          text: r.body,
          adopted: r.isAdopted,
          likes: r.likes,
        })))
        setLoading(false)
      })
      .catch(() => { setNotFound(true); setLoading(false) })
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(load, [load])

  useEffect(() => {
    meApi.get().then(setMe).catch(() => setMe(null))
  }, [])

  // 采纳权限：帖子作者本人，或管理员/版主（普通游客/其他用户不可见按钮）
  // 注意：详情 DTO 的作者字段序列化为 author_id（snake_case）
  const authorId = q?.authorId || q?.author_id
  const canAdopt = !!me && (me.id === authorId || (me.role === 'ADMIN' || me.role === 'MODERATOR'))

  const submitReply = async (e) => {
    e.preventDefault()
    if (!reply.trim()) return
    try {
      await meApi.reply(id, reply.trim())
      setReply('')
      showToast('回复发布成功')
      load()
    } catch (err) {
      showToast(err?.message || '回复失败，请先登录')
    }
  }
  const adopt = async (replyId) => {
    try {
      await meApi.adopt(id, replyId)
      showToast('已采纳，答主获得悬赏积分')
      load()
    } catch (err) {
      showToast(err?.message || '采纳失败：只有发帖人或管理员可以采纳')
    }
  }
  // 删除权限：发帖人本人，或管理员/版主
  const canManage = !!me && (me.id === authorId || me.role === 'ADMIN' || me.role === 'MODERATOR')
  const deleteOwn = async () => {
    if (!window.confirm('确定删除这个帖子吗？删除后不再展示。')) return
    try {
      await publicApi.deleteRequest(id)
      showToast('帖子已删除')
      navigate('/wanted')
    } catch (err) {
      showToast(err?.message || '删除失败')
    }
  }

  if (loading) {
    return (
      <div className="hard-card p-14 mt-6 text-center">
        <div className="w-12 h-12 mx-auto rounded-full border-[3px] border-[#14121c]/15 border-t-[#5b3df5] animate-spin" />
        <p className="text-[13px] text-[#14121c]/50 mt-4">正在加载帖子…</p>
      </div>
    )
  }

  if (notFound || !q) {
    return (
      <div className="hard-card p-14 mt-6 text-center">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-[#fff3cd] border-2 border-[#14121c] grid place-items-center"><I name="ph:magnifying-glass-fill" className="text-3xl" /></div>
        <h1 className="display text-[24px] mt-4">没有找到这个帖子</h1>
        <p className="text-[13px] text-[#14121c]/55 mt-2">它可能已被删除，或者链接有误。</p>
        <Link to="/wanted" className="btn-hard bg-[#d6ff3f] px-5 py-2.5 text-[13px] font-bold mt-5 inline-block">回到求资源广场</Link>
      </div>
    )
  }

  return (
    <>
      <div className="mt-6 flex items-center gap-2 text-[12px] text-[#14121c]/45">
        <Link className="hover:text-[#5b3df5]" to="/">首页</Link><I name="ph:caret-right" />
        <Link className="hover:text-[#5b3df5]" to="/wanted">求资源广场</Link><I name="ph:caret-right" /><span className="text-[#14121c]/70">帖子详情</span>
      </div>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-6 items-start">
        <div className="space-y-5">
          <article className="hard-card p-6">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${q.status === '已解决' ? 'bg-[#d6ff3f] border-2 border-[#14121c]' : 'bg-[#ff5a5f] text-white'}`}>{q.status}</span>
              <span className="px-2.5 py-1 rounded-full bg-[#fff3cd] border-2 border-[#14121c] text-[11px] font-bold flex items-center gap-1"><I name="ph:coin-fill" className="text-[#e0a100]" /> 悬赏 {q.reward} 积分</span>
              <span className="px-2.5 py-1 rounded-full bg-[#e2dbff] border-2 border-[#14121c] text-[11px] font-bold">帖子详情</span>
            </div>
            <h1 className="display text-[28px] leading-tight mt-4">{q.title}</h1>
            <p className="text-[14px] text-[#14121c]/65 mt-3 leading-relaxed whitespace-pre-line">{q.desc}</p>
            <div className="mt-5 pt-4 border-t-2 border-dashed border-[#14121c]/15 flex items-center gap-4 text-[12px] text-[#14121c]/50 flex-wrap">
              <span className="flex items-center gap-1.5 font-bold text-[#14121c]"><I name="ph:user-circle-fill" className="text-[#5b3df5] text-base" /> {q.user}</span>
              <span className="flex items-center gap-1"><I name="ph:clock-fill" /> {q.time}</span>
              <span className="flex items-center gap-1"><I name="ph:chat-fill" /> {replies.length} 条回复</span>
              {q.status === '已解决' && q.adopted && <span className="ml-auto font-bold text-[#5b3df5] text-[12.5px]">✓ {q.adopted}</span>}
              {canManage && (
                <button onClick={deleteOwn} title="删除帖子"
                  className="ml-auto flex items-center gap-1 text-[12px] font-bold text-[#c93136] hover:underline">
                  <I name="ph:trash-fill" /> 删除帖子
                </button>
              )}
            </div>
          </article>

          <div className="hard-card p-6">
            <h2 className="display text-[21px] flex items-center gap-2"><I name="ph:chat-fill" className="text-[#5b3df5]" /> 全部回复 <span className="text-[#14121c]/40">({replies.length})</span></h2>
            <div className="mt-5 space-y-4">
              {replies.map((r) => (
                <div key={r.id || r.time} className={`rounded-2xl border-2 border-[#14121c] p-4 ${r.adopted ? 'bg-[#f5ffe0]' : 'bg-white'}`}>
                  {r.adopted && <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-[#5b3df5]"><I name="ph:check-circle-fill" /> 已采纳答案 · 获得 {q.reward} 积分</div>}
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-[#e2dbff] border-2 border-[#14121c] grid place-items-center text-[12px] font-bold">{r.user.slice(1, 2)}</div>
                    <span className="font-bold text-[13px]">{r.user}</span>
                    <span className="text-[11.5px] text-[#14121c]/40">{r.time}</span>
                    {canAdopt && !r.adopted && q.status !== '已解决' && (
                      <button onClick={() => adopt(r.id)} className="ml-auto btn-hard bg-[#d6ff3f] px-3 py-1.5 text-[11.5px] font-bold">采纳</button>
                    )}
                  </div>
                  <p className="text-[13px] text-[#14121c]/70 mt-2.5 leading-relaxed">{r.text}</p>
                  <div className="mt-2 flex items-center gap-1 text-[11.5px] text-[#14121c]/45"><I name="ph:heart-fill" className="text-[#ff5a5f]" /> {r.likes} 人觉得有用</div>
                </div>
              ))}
              {replies.length === 0 && !loading && (
                <p className="text-[13px] text-[#14121c]/45 py-6 text-center">还没有回复，来帮帮他吧。</p>
              )}
            </div>
            <form onSubmit={submitReply} className="mt-6">
              <label className="block text-[12.5px] font-bold mb-2">回复这个帖子</label>
              <textarea value={reply} onChange={e => setReply(e.target.value)} rows="3" placeholder="如果你有相关资源或建议，欢迎分享..."
                className="w-full border-2 border-[#14121c]/20 rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-[#5b3df5] resize-none" />
              <div className="mt-3 flex justify-end">
                <button type="submit" className="btn-hard bg-[#14121c] text-white px-5 py-2.5 text-[13px] font-bold">发布回复</button>
              </div>
            </form>
          </div>
        </div>
        <aside className="space-y-4 lg:sticky lg:top-[92px]">
          <div className="hard-card p-5">
            <h3 className="font-bold text-[14.5px] flex items-center gap-1.5"><I name="ph:info-fill" className="text-[#5b3df5]" /> 帖子信息</h3>
            <div className="mt-4 space-y-3 text-[12.5px]">
              <div className="flex justify-between"><span className="text-[#14121c]/55">状态</span><b>{q.status}</b></div>
              <div className="flex justify-between"><span className="text-[#14121c]/55">悬赏</span><b className="text-[#e0a100]">{q.reward} 积分</b></div>
              <div className="flex justify-between"><span className="text-[#14121c]/55">回复数</span><b>{replies.length}</b></div>
              <div className="flex justify-between"><span className="text-[#14121c]/55">发布时间</span><b>{q.time}</b></div>
            </div>
          </div>
          <div className="hard-card p-5 bg-[#d6ff3f]">
            <h3 className="font-bold text-[14.5px] flex items-center gap-1.5"><I name="ph:lightbulb-fill" /> 帮到别人赚积分</h3>
            <p className="text-[12px] text-[#14121c]/70 mt-2 leading-relaxed">你的回答被楼主采纳后，将获得该帖设置的悬赏积分，并计入本周分享榜。</p>
          </div>
        </aside>
      </div>
    </>
  )
}
