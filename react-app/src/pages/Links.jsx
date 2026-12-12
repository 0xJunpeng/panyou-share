import React, { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../store'
import { publicApi, meApi } from '../api/public'
import I from '../components/Icon'

// 后端 /links/categories 是单一数据源；这里保留同款兜底，接口失败时页面依然可用
const FALLBACK_CATS = [
  { id: 'tools', name: '实用工具', icon: 'ph:wrench-fill', color: '#c9f0ff' },
  { id: 'learn', name: '学习资源', icon: 'ph:graduation-cap-fill', color: '#e2dbff' },
  { id: 'video', name: '影音娱乐', icon: 'ph:play-circle-fill', color: '#ffd9da' },
  { id: 'read', name: '阅读写作', icon: 'ph:book-open-fill', color: '#fff3cd' },
  { id: 'dev', name: '开发技术', icon: 'ph:code-fill', color: '#eef7d0' },
  { id: 'community', name: '社区论坛', icon: 'ph:users-three-fill', color: '#d6ff3f' },
  { id: 'news', name: '资讯情报', icon: 'ph:newspaper-fill', color: '#f1f0ec' },
  { id: 'other', name: '其他好站', icon: 'ph:globe-hemisphere-west-fill', color: '#ffe1e2' },
]
const FALLBACK_ICONS = [
  'ph:globe-hemisphere-west-fill', 'ph:wrench-fill', 'ph:graduation-cap-fill',
  'ph:play-circle-fill', 'ph:book-open-fill', 'ph:code-fill', 'ph:users-three-fill',
  'ph:newspaper-fill', 'ph:palette-fill', 'ph:rocket-fill', 'ph:heart-fill', 'ph:star-fill',
]
const FALLBACK_COLORS = ['#e2dbff', '#d6ff3f', '#ffd9da', '#c9f0ff', '#fff3cd', '#eef7d0', '#f1f0ec']
const SORTS = [['created_desc', '最新分享'], ['clicks_desc', '访问最多'], ['title_asc', '名称 A–Z']]
const PAGE_SIZE = 12

const hostOf = (url) => {
  if (!url) return ''
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}

export default function Links() {
  const { showToast, authed } = useStore()
  const navigate = useNavigate()
  const [cats, setCats] = useState(FALLBACK_CATS)
  const [icons, setIcons] = useState(FALLBACK_ICONS)
  const [colors, setColors] = useState(FALLBACK_COLORS)
  const [list, setList] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [cat, setCat] = useState('all')
  const [q, setQ] = useState('')
  const [kw, setKw] = useState('')
  const [sort, setSort] = useState('created_desc')
  const [page, setPage] = useState(1)

  useEffect(() => {
    let alive = true
    publicApi.linkOptions().then(d => {
      if (!alive) return
      if (d?.categories?.length) setCats(d.categories)
      if (d?.icons?.length) setIcons(d.icons)
      if (d?.colors?.length) setColors(d.colors)
    }).catch(() => {})
    return () => { alive = false }
  }, [])

  useEffect(() => {
    let alive = true
    setLoading(true)
    publicApi.links({ cat, q: kw, sort, page, pageSize: PAGE_SIZE })
      .then(d => {
        if (!alive) return
        setList(Array.isArray(d?.items) ? d.items : [])
        setTotal(Number(d?.total) || 0)
        setLoading(false)
      })
      .catch(() => { if (alive) { setList([]); setTotal(0); setLoading(false) } })
    return () => { alive = false }
  }, [cat, kw, sort, page])

  const doSearch = (e) => {
    e.preventDefault()
    setKw(q.trim())
    setPage(1)
  }

  const startEdit = (x) => navigate(`/links/write?edit=${encodeURIComponent(x.id)}`)

  const remove = async (x) => {
    if (!window.confirm(`确定下架「${x.title}」吗？该网址之后可以重新分享。`)) return
    try {
      await meApi.deleteLink(x.id)
      showToast('已下架')
      setPage(1)
      const d = await publicApi.links({ cat, q: kw, sort, page: 1, pageSize: PAGE_SIZE })
      setList(d?.items || [])
      setTotal(Number(d?.total) || 0)
    } catch (err) {
      showToast(err?.message || '删除失败')
    }
  }

  const catName = (id) => cats.find(c => c.id === id)?.name || id
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <>
      <section className="mt-7 flex items-end justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 text-[12px] text-[#14121c]/45">
            <Link className="hover:text-[#5b3df5]" to="/">首页</Link><I name="ph:caret-right" />
            <span className="text-[#14121c]/70">网站分享</span>
          </div>
          <h1 className="display text-[38px] mt-2 leading-tight">网站分享 <span className="text-[#5b3df5]">好站一起收</span></h1>
          <p className="text-[13.5px] text-[#14121c]/55 mt-2">看到实用的网站别私藏，丢进来大家都能用。收录 {total} 个站点，持续更新。</p>
        </div>
        {authed ? (
          <button onClick={() => navigate('/links/write')}
            className="btn-hard bg-[#d6ff3f] px-5 py-3 text-[13px] font-bold flex items-center gap-2 shrink-0">
            <I name="ph:plus-bold" /> 写文章分享
          </button>
        ) : (
          <button onClick={() => navigate('/login')}
            className="btn-hard bg-white px-5 py-3 text-[13px] font-bold flex items-center gap-2 shrink-0">
            <I name="ph:user-circle-fill" /> 登录后分享
          </button>
        )}
      </section>

      <section className="mt-7 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button onClick={() => { setCat('all'); setPage(1) }}
            className={`px-3 py-1.5 rounded-full border-2 border-[#14121c] text-[12px] font-bold ${cat === 'all' ? 'tab-on' : 'bg-white'}`}>
            全部
          </button>
          {cats.map(c => (
            <button key={c.id} onClick={() => { setCat(c.id); setPage(1) }}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-full border-2 border-[#14121c] text-[12px] font-bold ${cat === c.id ? 'tab-on' : 'bg-white'}`}>
              <I name={c.icon} /> {c.name}
            </button>
          ))}
        </div>
        <form onSubmit={doSearch} className="ml-auto flex items-center gap-2">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="搜名称、网址、标签"
            className="w-[190px] sm:w-[230px] border-2 border-[#14121c]/20 rounded-xl px-3 py-2 text-[12.5px] outline-none focus:border-[#5b3df5] bg-white" />
          <button type="submit" className="btn-hard bg-white px-3 py-2 text-[12.5px] font-bold flex items-center gap-1">
            <I name="ph:magnifying-glass-fill" /> 搜索
          </button>
        </form>
      </section>

      <section className="mt-5 flex items-center gap-1 p-1 rounded-full border-2 border-[#14121c] bg-white text-[12px] font-semibold w-fit">
        {SORTS.map(([v, t]) => (
          <button key={v} onClick={() => { setSort(v); setPage(1) }}
            className={`px-3 py-1.5 rounded-full ${sort === v ? 'tab-on' : ''}`}>{t}</button>
        ))}
      </section>

      {loading ? (
        <p className="text-[12.5px] text-[#14121c]/45 py-10 text-center">正在加载好站…</p>
      ) : list.length === 0 ? (
        <div className="hard-card p-12 text-center mt-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#e2dbff] border-2 border-[#14121c] grid place-items-center">
            <I name="ph:link-break" className="text-2xl text-[#5b3df5]" />
          </div>
          <h3 className="display text-[20px] mt-3">这里还没有网站</h3>
          <p className="text-[13px] text-[#14121c]/55 mt-1.5">
            {kw ? '换个关键词试试，或者分享第一个。' : '把你常用的好网站丢进来，帮大家省点搜索时间。'}
          </p>
          {authed && <button onClick={() => navigate('/links/write')}
            className="btn-hard bg-[#d6ff3f] px-5 py-2.5 text-[13px] font-bold inline-block mt-4">写文章分享</button>}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-5">
          {list.map(x => (
            <div key={x.id} className="hard-card p-5 flex flex-col hover:-translate-y-0.5 transition-transform">
              <div className="flex items-start gap-3">
                <div className="w-12 h-12 rounded-2xl border-2 border-[#14121c] grid place-items-center shrink-0"
                  style={{ background: x.color }}>
                  <I name={x.icon} className="text-2xl" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-bold text-[15px] truncate">
                    <Link to={`/links/${x.id}`} className="hover:text-[#5b3df5]">{x.title}</Link>
                  </h3>
                  <div className="text-[11.5px] text-[#14121c]/50 mt-0.5 flex items-center gap-1 min-w-0">
                    <I name={x.url ? 'ph:link-fill' : 'ph:article-fill'} className="shrink-0" />
                    <span className="truncate">{x.url ? hostOf(x.url) : '图文介绍'}</span>
                  </div>
                </div>
                <span className="shrink-0 px-2 py-0.5 rounded-full bg-[#f1f0ec] text-[10.5px] font-bold">
                  {catName(x.cat)}
                </span>
              </div>
              <p className="text-[12.5px] text-[#14121c]/60 mt-3 line-clamp-2 min-h-[38px] leading-relaxed">
                {x.excerpt || '站长还没写简介，点进去看看就知道了。'}
              </p>
              <Link to={`/links/${x.id}`} className="text-[11.5px] font-bold text-[#5b3df5] hover:underline mt-1 w-fit">
                查看全文 →
              </Link>
              <div className="flex flex-wrap gap-1.5 mt-3">
                {(x.tags || []).map((t, i) => (
                  <span key={i} className="px-2 py-0.5 rounded-md bg-[#f5f3ec] text-[11px] font-semibold text-[#14121c]/65">#{t}</span>
                ))}
              </div>
              <div className="mt-auto pt-4 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[#14121c]/15">
                <div className="flex items-center gap-2 text-[11px] text-[#14121c]/45">
                  <span>{x.user}</span><span>·</span><span>{x.time}</span><span>·</span>
                  <span className="flex items-center gap-0.5"><I name="ph:cursor-fill" /> {x.clicks}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {x.canEdit && (
                    <>
                      <button onClick={() => startEdit(x)} title="编辑"
                        className="w-7 h-7 rounded-lg border-2 border-[#14121c]/20 bg-white grid place-items-center hover:border-[#5b3df5]">
                        <I name="ph:pencil-fill" className="text-xs" />
                      </button>
                      <button onClick={() => remove(x)} title="下架"
                        className="w-7 h-7 rounded-lg border-2 border-[#14121c]/20 bg-white grid place-items-center hover:!bg-[#ff5a5f] hover:!text-white">
                        <I name="ph:trash-fill" className="text-xs" />
                      </button>
                    </>
                  )}
                  {x.url ? (
                    <a href={x.url} target="_blank" rel="noopener noreferrer"
                      onClick={() => publicApi.clickLink(x.id).catch(() => {})}
                      className="btn-hard bg-[#d6ff3f] px-3 py-1.5 text-[11.5px] font-bold flex items-center gap-1">
                      访问 <I name="ph:arrow-up-right-bold" />
                    </a>
                  ) : (
                    <Link to={`/links/${x.id}`}
                      className="btn-hard bg-white px-3 py-1.5 text-[11.5px] font-bold flex items-center gap-1">
                      看介绍 <I name="ph:arrow-right-bold" />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {pages > 1 && (
        <div className="mt-7 flex items-center justify-center gap-3 text-[12.5px]">
          <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}
            className="btn-hard bg-white px-4 py-2 font-bold disabled:opacity-40">上一页</button>
          <span className="font-bold">{page} / {pages}</span>
          <button disabled={page >= pages} onClick={() => setPage(p => p + 1)}
            className="btn-hard bg-white px-4 py-2 font-bold disabled:opacity-40">下一页</button>
        </div>
      )}
    </>
  )
}
