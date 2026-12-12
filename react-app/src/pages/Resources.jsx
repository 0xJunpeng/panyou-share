import React, { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useStore } from '../store'
import { CATEGORIES, CAT_NAMES } from '../data'
import { publicApi } from '../api/public'
import I from '../components/Icon'
import { NETDISK_OPTIONS, FILTER_QUALITIES } from '../netdisk'

const FORMATS = FILTER_QUALITIES
const SORTS = ['最新发布', '点击最多', '积分从低到高', '评分最高']

// 软件分类简介为富文本（含插图），列表卡片只取纯文本摘要
const stripTags = (s) => String(s || '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ').trim()

export default function Resources() {
  const [params, setParams] = useSearchParams()
  const { toggleFavorite, state, publicApi } = useStore()
  const initialCat = params.get('cat') || 'all'
  const [cat, setCat] = useState(initialCat)
  // 网盘来源、画质为多选，交给后端过滤（多值逗号分隔，语义为 OR）
  const [disks, setDisks] = useState([])
  const [formats, setFormats] = useState([])
  const [ptMax, setPtMax] = useState(100)
  const [sort, setSort] = useState(0)
  const [showFilter, setShowFilter] = useState(false)
  // 搜索：keyword 为输入框内容，q 为已提交的关键词（URL ?q= 同步）
  const [keyword, setKeyword] = useState(params.get('q') || '')
  const [q, setQ] = useState(params.get('q') || '')
  // 后端真实数据：接口失败时显示空态，不用演示数据兜底
  const [apiList, setApiList] = useState([])
  const [loading, setLoading] = useState(true)
  const [catCounts, setCatCounts] = useState(null)
  const [vipMinPrice, setVipMinPrice] = useState(null)

  useEffect(() => { setCat(params.get('cat') || 'all') }, [params])

  // 资源列表：按分类 + 关键词 + 网盘 + 画质从后端拉取（审核通过的；q 非空时后端会记录热搜词）
  useEffect(() => {
    let alive = true
    setLoading(true)
    const params = { cat, q, pageSize: 50 }
    if (disks.length) params.netdisk = disks.join(',')
    if (formats.length) params.quality = formats.join(',')
    publicApi.resources(params)
      .then(d => { if (alive) { setApiList(d.items || []); setLoading(false) } })
      .catch(() => { if (alive) { setApiList([]); setLoading(false) } })
    return () => { alive = false }
  }, [cat, q, disks, formats]) // eslint-disable-line react-hooks/exhaustive-deps

  // VIP 最低月价来自后端套餐
  useEffect(() => {
    let alive = true
    publicApi.plans()
      .then(list => {
        if (!alive) return
        const active = (list || []).filter(p => p.active !== false && p.price > 0)
        if (active.length) setVipMinPrice(Math.round(Math.min(...active.map(p => p.price / (p.days ? p.days / 30 : 1)))))
      }).catch(() => {})
    return () => { alive = false }
  }, [])

  const submitSearch = (e) => {
    e.preventDefault()
    const kw = keyword.trim()
    setQ(kw)
    setParams(kw ? { q: kw } : {})
  }

  // 分类真实计数
  useEffect(() => {
    let alive = true
    publicApi.categories()
      .then(cs => { if (alive) setCatCounts(Object.fromEntries(cs.map(c => [c.slug, c.count]))) })
      .catch(() => { /* 回退演示计数 */ })
    return () => { alive = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleDisk = (c) => setDisks(s => s.includes(c) ? s.filter(x => x !== c) : [...s, c])
  const toggleFormat = (c) => setFormats(s => s.includes(c) ? s.filter(x => x !== c) : [...s, c])
  const reset = () => { setDisks([]); setFormats([]); setPtMax(100); setCat('all'); setParams({}) }

  // 接口正常用后端数据；异常时回退内置演示数据
  let list = apiList
  if (ptMax < 100) list = list.filter(r => r.price <= ptMax || r.priceType !== 'coin')
  if (sort === 1) list = [...list].sort((a, b) => (Number(b.views) || 0) - (Number(a.views) || 0))
  if (sort === 2) list = [...list].sort((a, b) => a.price - b.price)
  if (sort === 3) list = [...list].sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating))
  // 分类计数：优先后端真实数据
  const realCount = catCounts
    ? (cat === 'all' ? Object.values(catCounts).reduce((a, b) => a + b, 0) : (catCounts[cat] ?? 0)).toLocaleString()
    : (CATEGORIES.find(c => c.id === cat)?.count || '0')

  return (
    <>
      <section className="mt-7 flex items-end justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 text-[12px] text-[#14121c]/45">
            <Link className="hover:text-[#5b3df5]" to="/">首页</Link><I name="ph:caret-right" />
            <span className="text-[#14121c]/70">资源库</span>
          </div>
          <h1 className="display text-[38px] mt-2 leading-tight">资源库 <span className="text-[#5b3df5]">共 {realCount} 个资源</span></h1>
          <p className="text-[13.5px] text-[#14121c]/55 mt-2">每天 08:00 / 20:00 两次人工清查失效链接，最近一次清查：11 月 28 日 08:00</p>
        </div>
        <div className="flex items-center gap-2.5">
          <form onSubmit={submitSearch} className="flex items-center gap-2">
            <div className="relative">
              <I name="ph:magnifying-glass-bold" className="absolute left-3 top-1/2 -translate-y-1/2 text-[#14121c]/40" />
              <input value={keyword} onChange={e => setKeyword(e.target.value)} placeholder="搜索资源标题 / 简介"
                className="w-44 sm:w-60 border-2 border-[#14121c] rounded-full pl-9 pr-3 py-2.5 text-[13px] outline-none focus:border-[#5b3df5] bg-white" />
            </div>
            <button type="submit" className="btn-hard bg-[#5b3df5] text-white px-4 py-2.5 text-[12.5px] font-bold">搜索</button>
            {q && (
              <button type="button" onClick={() => { setKeyword(''); setQ(''); setParams({}) }}
                className="text-[12px] font-bold text-[#ff5a5f] hover:underline whitespace-nowrap">清空</button>
            )}
          </form>
          <Link className="btn-hard bg-white px-5 py-3 text-[13px] font-bold flex items-center gap-2" to="/wanted">
            <I className="text-[#ff5a5f] text-base" name="ph:hand-waving-fill" /> 没找到？去求助
          </Link>
          <Link className="btn-hard bg-[#d6ff3f] px-5 py-3 text-[13px] font-bold flex items-center gap-2" to="/publish">
            <I className="text-base" name="ph:cloud-arrow-up-fill" /> 分享资源赚积分
          </Link>
        </div>
      </section>

      <section className="mt-6 rounded-[22px] border-2 border-[#14121c] bg-white p-3 flex flex-wrap items-center gap-1.5 sm:gap-2">
        {CATEGORIES.map(c => (
          <button key={c.id} onClick={() => { setCat(c.id); if (c.id === 'all') setParams({}); }}
            className={`cat-tab shrink-0 flex items-center gap-1.5 px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-full border-2 border-[#14121c]/15 text-[12px] sm:text-[13.5px] font-semibold ${cat === c.id ? 'cat-on' : ''}`}>
            <I name={c.icon} className={`text-sm sm:text-base ${c.color}`} /> {c.name}
          </button>
        ))}
        <div className="hidden sm:block ml-auto shrink-0 text-[12px] text-[#14121c]/45 pr-2">当前筛选：<b className="text-[#14121c]" id="catLabel">{CAT_NAMES[cat]}</b></div>
      </section>

      <button onClick={() => setShowFilter(v => !v)} className="btn-hard lg:hidden mt-4 w-full bg-white py-2.5 text-[13px] font-bold flex items-center justify-center gap-2">
        <I name="ph:sliders-horizontal-bold" /> {showFilter ? '收起筛选' : '展开筛选条件'}
      </button>
      <div className="mt-5 grid grid-cols-1 lg:grid-cols-[250px_1fr] gap-6 items-start">
        <aside className={`lg:sticky lg:top-[92px] space-y-4 ${showFilter ? 'block' : 'hidden lg:block'}`}>
          <div className="hard-card p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-[14.5px] flex items-center gap-1.5"><I name="ph:sliders-horizontal-bold" /> 筛选条件</h3>
              <button className="text-[11.5px] text-[#5b3df5] font-semibold hover:underline" onClick={reset}>重置</button>
            </div>
            <div className="mt-4">
              <div className="flex items-center justify-between mb-2">
                <div className="text-[12px] font-bold text-[#14121c]/55">网盘来源</div>
                {disks.length > 0 && <span className="text-[11px] text-[#5b3df5] font-semibold">已选 {disks.length}</span>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {NETDISK_OPTIONS.map(c => <button key={c} type="button" onClick={() => toggleDisk(c)} className={`shrink-0 px-2.5 py-1.5 rounded-full border-2 border-[#14121c]/15 text-[12px] ${disks.includes(c) ? 'chip-on' : ''}`}>{c}</button>)}
              </div>
            </div>
            <div className="mt-4">
              <div className="flex items-center justify-between mb-2">
                <div className="text-[12px] font-bold text-[#14121c]/55">画质 / 格式</div>
                {formats.length > 0 && <span className="text-[11px] text-[#5b3df5] font-semibold">已选 {formats.length}</span>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {FORMATS.map(c => <button key={c} type="button" onClick={() => toggleFormat(c)} className={`shrink-0 px-2.5 py-1.5 rounded-full border-2 border-[#14121c]/15 text-[12px] ${formats.includes(c) ? 'chip-on' : ''}`}>{c}</button>)}
              </div>
            </div>
            <div className="mt-4">
              <div className="text-[12px] font-bold text-[#14121c]/55 mb-2">所需积分上限 <b className="text-[#5b3df5]">{ptMax >= 100 ? '不限' : ptMax + ' 积分以内'}</b></div>
              <input className="w-full accent-[#5b3df5]" max="100" min="0" type="range" value={ptMax} onChange={e => setPtMax(+e.target.value)} />
            </div>
          </div>
          <div className="hard-card p-5 bg-[#e2dbff]">
            <I name="ph:link-break-fill" className="text-2xl text-[#5b3df5]" />
            <h3 className="font-bold text-[14.5px] mt-2">遇到失效链接？</h3>
            <p className="text-[12px] text-[#14121c]/65 mt-1 leading-relaxed">点资源卡上的「报失效」，核实后全额返还积分，首个举报者额外 +10。</p>
            <Link className="btn-hard mt-3 w-full bg-white py-2.5 text-[12.5px] font-bold block text-center" to="/resources/r1">了解举报规则</Link>
          </div>
          <Link className="hard-card p-5 bg-[#14121c] text-white block" to="/vip">
            <div className="flex items-center gap-2 text-[#d6ff3f] text-[12px] font-bold"><I name="ph:crown-simple-fill" /> VIP 免积分</div>
            <p className="text-[13px] mt-2 leading-relaxed">开通后下方全部资源均可直接查看链接，不用逐条兑换。</p>
            <span className="inline-flex items-center gap-1 mt-3 text-[12.5px] font-bold border-b border-[#d6ff3f] text-[#d6ff3f]">{vipMinPrice === null ? '了解 VIP' : `${vipMinPrice} 元/月起`} →</span>
          </Link>
        </aside>

        <section>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div className="flex items-start sm:items-center gap-2 text-[12.5px] min-w-0 w-full">
              <span className="text-[#14121c]/55 shrink-0 pt-1.5 sm:pt-0">排序</span>
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-2xl sm:rounded-full border-2 border-[#14121c] bg-white text-[12px] sm:text-[12.5px] font-semibold flex-1 min-w-0">
                {SORTS.map((s, i) => (
                  <button key={s} onClick={() => setSort(i)} className={`px-2.5 sm:px-3 py-1.5 rounded-full whitespace-nowrap shrink-0 ${sort === i ? 'bg-[#14121c] text-white' : ''}`}>{s}</button>
                ))}
              </div>
            </div>
            <div className="text-[12.5px] text-[#14121c]/50">{loading ? '加载中…' : <>找到 <b className="text-[#14121c]">{list.length}</b> 个资源</>}</div>
          </div>
          <div className="rounded-[14px] border-2 border-dashed border-[#14121c]/20 bg-[#fff9e6] px-4 py-2.5 mb-4 flex items-center gap-2 text-[12px] text-[#14121c]/65">
            <I className="text-[#e0a100]" name="ph:info-fill" />
            小提示：左侧「网盘来源」「画质 / 格式」可多选叠加筛选，积分不够时先去做签到任务。
            <Link className="ml-auto font-bold text-[#5b3df5] hover:underline shrink-0" to="/tasks">去赚积分 →</Link>
          </div>
          <div className="space-y-4">
            {list.map(r => (
              <article key={r.id} className="res-card hard-card p-4 flex gap-4">
                <Link className="relative w-[132px] h-[178px] shrink-0 rounded-[16px] border-2 border-[#14121c] overflow-hidden" to={`/resources/${r.id}`}>
                  <img alt={r.title} className="w-full h-full object-cover" src={r.cover} />
                  <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-full bg-[#d6ff3f] border border-[#14121c] text-[10px] font-bold">{r.tag}</span>
                </Link>
                <div className="flex-1 min-w-0 flex flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="font-bold text-[17px] truncate">{r.title}</h2>
                        <span className="shrink-0 px-2 py-0.5 rounded-full bg-[#ffd9da] border border-[#ff5a5f] text-[10.5px] font-bold text-[#c93136]">{CAT_NAMES[r.cat]}</span>
                      </div>
                      <p className="text-[12.5px] text-[#14121c]/55 mt-1.5 line-clamp-2 leading-relaxed">{stripTags(r.desc)}</p>
                    </div>
                    <div className={`flex items-center gap-1 px-3 py-1.5 rounded-full border-2 border-[#14121c] text-[12.5px] font-black shrink-0 ${r.priceType === 'vip' || r.priceType === 'free' ? 'bg-[#d6ff3f]' : 'bg-[#fff3cd]'}`}>
                      <I className={r.priceType === 'coin' ? 'text-[#e0a100]' : ''} name={r.priceType === 'vip' ? 'ph:crown-simple-fill' : r.priceType === 'free' ? 'ph:gift-fill' : 'ph:coin-fill'} />
                      {r.priceType === 'vip' ? 'VIP 免费' : r.priceType === 'free' ? '免积分' : `${r.price} 积分`}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {(r.badges || []).map((b, i) => (
                      <span key={i} className={`px-2 py-1 rounded-md text-[11px] font-semibold ${i === 0 ? 'bg-[#eef7d0]' : i === 3 ? 'bg-[#c9f0ff] text-[#0a6d8c]' : i === 4 ? 'bg-[#e2dbff] text-[#5b3df5]' : 'bg-[#f1f0ec]'}`}>{b}</span>
                    ))}
                  </div>
                  <div className="mt-auto pt-3 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[#14121c]/15 mt-3">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-[#14121c]/50">
                      <span className="flex items-center gap-1"><I name="ph:user-circle-fill" className="text-[#5b3df5] text-sm" /> {r.user}</span>
                      <span className="flex items-center gap-1"><I name="ph:cursor-fill" /> 点击 {Number(r.views || 0).toLocaleString()}</span>
                      <span className="flex items-center gap-1"><I name="ph:arrow-circle-down-fill" /> 兑换 {Number(r.redeems || 0).toLocaleString()}</span>
                      {parseFloat(r.rating) > 0 && <span className="flex items-center gap-1"><I name="ph:star-fill" className="text-[#e0a100]" /> {r.rating}</span>}
                      <span>{r.time}</span>
                    </div>
                    <div className="flex items-center gap-2 ml-auto">
                      <button onClick={() => toggleFavorite(r.id)} title="收藏" className={`w-8 h-8 rounded-full border-2 border-[#14121c] grid place-items-center ${state.favorites.includes(r.id) ? 'bg-[#ffd9da]' : 'bg-white'}`}>
                        <I name="ph:heart-fill" className={`text-base ${state.favorites.includes(r.id) ? 'text-[#ff5a5f]' : 'text-[#14121c]/30'}`} />
                      </button>
                      <Link className="btn-hard bg-[#d6ff3f] px-4 py-2 text-[12.5px] font-bold" to={`/resources/${r.id}`}>查看资源</Link>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
          {list.length === 0 && !loading && (
            <div className="hard-card p-12 text-center mt-4">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-[#fff3cd] border-2 border-[#14121c] grid place-items-center"><I name="ph:magnifying-glass-fill" className="text-3xl" /></div>
              <h3 className="display text-[21px] mt-4">这个分类下暂时没有匹配的资源</h3>
              <p className="text-[13px] text-[#14121c]/55 mt-2">试试清空筛选条件，或者去求资源广场发个帖。</p>
              <button onClick={reset} className="btn-hard bg-white px-5 py-2.5 text-[13px] font-bold mt-5">清空筛选</button>
            </div>
          )}
        </section>
      </div>
    </>
  )
}
