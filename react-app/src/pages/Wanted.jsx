import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../store'
import { CATEGORIES, CAT_NAMES } from '../data'
import { publicApi } from '../api/public'
import I from '../components/Icon'

export default function Wanted() {
  const { state, addRequest, publicApi } = useStore()
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ title: '', cat: 'movie', desc: '', reward: 30 })
  // 后端真实求助帖：接口失败显示空态，不用演示数据兜底
  const [apiList, setApiList] = useState([])
  const [loading, setLoading] = useState(true)

  const load = () => {
    setLoading(true)
    publicApi.requests({ pageSize: 50 })
      .then(d => { setApiList(Array.isArray(d) ? d : (d.items || [])); setLoading(false) })
      .catch(() => { setApiList([]); setLoading(false) })
  }
  // 首次加载 + 发布新帖后刷新
  useEffect(load, []) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e) => {
    e.preventDefault()
    if (!form.title.trim()) { alert('请填写资源标题'); return }
    addRequest(form)
    setForm({ title: '', cat: 'movie', desc: '', reward: 30 })
    setShowForm(false)
    setTimeout(load, 600)
  }

  // 我的发帖后端列表已包含真实字段，直接合并去重即可
  const list = [...state.myRequests.map(m => ({ ...m, mine: true })), ...apiList.filter(x => !state.myRequests.some(m => m.id === x.id))]

  return (
    <>
      <section className="mt-7 flex items-end justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 text-[12px] text-[#14121c]/45">
            <Link className="hover:text-[#5b3df5]" to="/">首页</Link><I name="ph:caret-right" /><span className="text-[#14121c]/70">求资源广场</span>
          </div>
          <h1 className="display text-[38px] mt-2 leading-tight">求资源广场 <span className="text-[#5b3df5]">互助找片</span></h1>
          <p className="text-[13.5px] text-[#14121c]/55 mt-2">找不到资源？发个帖，通常 30 分钟内就有热心网友回复。</p>
        </div>
        <button onClick={() => setShowForm(v => !v)} className="btn-hard bg-[#d6ff3f] px-5 py-3 text-[13px] font-bold flex items-center gap-2">
          <I name="ph:plus-bold" /> {showForm ? '收起表单' : '我要发帖'}
        </button>
      </section>

      {showForm && (
        <form onSubmit={submit} className="hard-card p-6 mt-6 page-enter">
          <h2 className="display text-[21px] mb-4 flex items-center gap-2"><I name="ph:pencil-fill" className="text-[#5b3df5]" /> 发布求资源</h2>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-[12.5px] font-bold mb-1.5">资源标题 *</label>
              <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="例如：求《沙丘2》IMAX 版 4K 原盘"
                className="w-full border-2 border-[#14121c]/20 rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-[#5b3df5]" />
            </div>
            <div>
              <label className="block text-[12.5px] font-bold mb-1.5">分类</label>
              <select value={form.cat} onChange={e => setForm({ ...form, cat: e.target.value })} className="w-full border-2 border-[#14121c]/20 rounded-xl px-3.5 py-2.5 text-[13px] outline-none bg-white">
                {CATEGORIES.filter(c => c.id !== 'all').map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[12.5px] font-bold mb-1.5">悬赏积分</label>
              <select value={form.reward} onChange={e => setForm({ ...form, reward: +e.target.value })} className="w-full border-2 border-[#14121c]/20 rounded-xl px-3.5 py-2.5 text-[13px] outline-none bg-white">
                {[20, 30, 40, 50].map(n => <option key={n} value={n}>{n} 积分</option>)}
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-[12.5px] font-bold mb-1.5">详细描述</label>
              <textarea value={form.desc} onChange={e => setForm({ ...form, desc: e.target.value })} rows="3" placeholder="说明你需要的版本、格式、字幕等要求"
                className="w-full border-2 border-[#14121c]/20 rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-[#5b3df5] resize-none" />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-3">
            <button type="button" onClick={() => setShowForm(false)} className="btn-hard bg-white px-5 py-2.5 text-[13px] font-bold">取消</button>
            <button type="submit" className="btn-hard bg-[#14121c] text-white px-5 py-2.5 text-[13px] font-bold">发布帖子</button>
          </div>
        </form>
      )}

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-6 items-start">
        <div className="space-y-4">
          {list.map(q => (
            <Link key={q.id} to={`/wanted/${q.id}`} className="hard-card p-5 block hover:-translate-y-0.5 transition-transform">
              <div className="flex items-start gap-4">
                <div className="w-11 h-11 shrink-0 rounded-xl bg-[#d6ff3f] border-2 border-[#14121c] grid place-items-center">
                  <I name="ph:magnifying-glass-fill" className="text-lg" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-[15.5px]">{q.title}</h3>
                    <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${q.status === '已解决' ? 'bg-[#d6ff3f] border border-[#14121c]' : 'bg-[#ff5a5f] text-white'}`}>{q.status}</span>
                    {q.mine && <span className="px-2 py-0.5 rounded-full bg-[#e2dbff] text-[#5b3df5] text-[10.5px] font-bold">我发布的</span>}
                  </div>
                  <p className="text-[12.5px] text-[#14121c]/55 mt-1.5">{q.desc}</p>
                  <div className="mt-2.5 flex items-center gap-4 text-[11.5px] text-[#14121c]/45 flex-wrap">
                    <span className="flex items-center gap-1"><I name="ph:user-circle-fill" /> {q.user}</span>
                    <span className="flex items-center gap-1"><I name="ph:clock-fill" /> {q.time}</span>
                    <span className="flex items-center gap-1"><I name="ph:chat-fill" /> {q.replies} 条回复</span>
                    <span className="flex items-center gap-1 font-bold text-[#e0a100]"><I name="ph:coin-fill" /> 悬赏 {q.reward}</span>
                  </div>
                </div>
                <I name="ph:caret-right" className="text-[#14121c]/30 text-lg mt-3" />
              </div>
            </Link>
          ))}
          {list.length === 0 && !loading && (
            <div className="hard-card p-12 text-center">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-[#e2dbff] border-2 border-[#14121c] grid place-items-center"><I name="ph:magnifying-glass-fill" className="text-3xl text-[#5b3df5]" /></div>
              <h3 className="display text-[21px] mt-4">还没有人发求助帖</h3>
              <p className="text-[13px] text-[#14121c]/55 mt-2">第一个发帖的就是你——描述清楚版本和格式，热心网友很快就会回复。</p>
              <button onClick={() => setShowForm(true)} className="btn-hard bg-[#d6ff3f] px-5 py-2.5 text-[13px] font-bold mt-5">发第一条求助帖</button>
            </div>
          )}
        </div>
        <aside className="space-y-4 lg:sticky lg:top-[92px]">
          <div className="hard-card p-5 bg-[#14121c] text-white border-[#14121c]">
            <h3 className="display text-[19px] flex items-center gap-2"><I name="ph:trophy-fill" className="text-[#d6ff3f]" /> 求助规则</h3>
            <ul className="mt-4 space-y-3 text-[12.5px] text-white/70 leading-relaxed">
              <li className="flex gap-2"><span className="text-[#d6ff3f] font-bold">1.</span> 发帖时设置悬赏积分，回答被采纳后自动扣除。</li>
              <li className="flex gap-2"><span className="text-[#d6ff3f] font-bold">2.</span> 找到资源后记得标记「已解决」，感谢帮助你的人。</li>
              <li className="flex gap-2"><span className="text-[#d6ff3f] font-bold">3.</span> 恶意灌水或重复发帖会被扣除积分。</li>
            </ul>
          </div>
          <div className="hard-card p-5 bg-[#e2dbff]">
            <h3 className="font-bold text-[14.5px] flex items-center gap-1.5"><I name="ph:lightbulb-fill" className="text-[#5b3df5]" /> 求助小贴士</h3>
            <p className="text-[12px] text-[#14121c]/65 mt-2 leading-relaxed">描述越具体，越容易找到资源。建议写明版本、格式、字幕语言、文件大小等信息。</p>
          </div>
        </aside>
      </div>
    </>
  )
}
