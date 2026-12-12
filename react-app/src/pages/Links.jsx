import React, { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../store'
import { publicApi, meApi } from '../api/public'
import I from '../components/Icon'
import RichTextEditor from '../components/RichTextEditor'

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
const EMPTY_FORM = {
  title: '', url: '', cat: 'tools', desc: '', tags: '',
  icon: 'ph:globe-hemisphere-west-fill', color: '#e2dbff',
}

const inputCls = 'w-full border-2 border-[#14121c]/20 rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-[#5b3df5] bg-white'
const hostOf = (url) => {
  if (!url) return ''
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}

export default function Links() {
  const { showToast, authed } = useStore()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const editParam = searchParams.get('edit')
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
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [editingId, setEditingId] = useState('')
  const [saving, setSaving] = useState(false)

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

  // 从详情页「编辑」跳来：按 URL 里的 id 拉取原文并展开表单
  useEffect(() => {
    if (!editParam) return
    let alive = true
    publicApi.link(editParam).then(d => {
      if (!alive || !d?.id) return
      setForm({
        title: d.title, url: d.url || '', cat: d.cat, desc: d.desc || '',
        tags: (d.tags || []).join('，'), icon: d.icon, color: d.color,
      })
      setEditingId(d.id)
      setShowForm(true)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }).catch(() => showToast('没有找到这个网站'))
    return () => { alive = false }
  }, [editParam]) // eslint-disable-line react-hooks/exhaustive-deps

  const doSearch = (e) => {
    e.preventDefault()
    setKw(q.trim())
    setPage(1)
  }

  const setField = (key, value) => setForm(f => ({ ...f, [key]: value }))

  const resetForm = () => {
    setForm(EMPTY_FORM)
    setEditingId('')
    setShowForm(false)
  }

  const startEdit = (x) => {
    setForm({
      title: x.title, url: x.url || '', cat: x.cat, desc: x.desc || '',
      tags: (x.tags || []).join('，'), icon: x.icon, color: x.color,
    })
    setEditingId(x.id)
    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!form.title.trim()) { showToast('请填写网站名称'); return }
    const noUrl = !form.url.trim()
    const noDesc = !form.desc.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()
    if (noUrl && noDesc) { showToast('网址和详细介绍至少填一项'); return }
    setSaving(true)
    try {
      const payload = {
        title: form.title.trim(),
        url: form.url.trim(),
        cat: form.cat,
        desc: form.desc.trim(),
        tags: form.tags.split(/[,，]/).map(s => s.trim()).filter(Boolean),
        icon: form.icon,
        color: form.color,
      }
      if (editingId) await meApi.updateLink(editingId, payload)
      else await meApi.createLink(payload)
      showToast(editingId ? '网站信息已更新' : '分享成功，感谢上架好站')
      resetForm()
      if (editParam) navigate('/links', { replace: true })
      setPage(1)
      setKw(''); setQ('')
      // 用当前筛选条件重新拉取，保证刚发布/编辑的条目立即可见
      const d = await publicApi.links({ cat: 'all', sort: 'created_desc', page: 1, pageSize: PAGE_SIZE })
      setList(d?.items || [])
      setTotal(Number(d?.total) || 0)
      setCat('all'); setSort('created_desc')
    } catch (err) {
      showToast(err?.message || '操作失败')
    } finally {
      setSaving(false)
    }
  }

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
          <button onClick={() => showForm && editingId ? resetForm() : setShowForm(v => !v)}
            className="btn-hard bg-[#d6ff3f] px-5 py-3 text-[13px] font-bold flex items-center gap-2 shrink-0">
            <I name="ph:plus-bold" /> {showForm ? '收起表单' : '分享网站'}
          </button>
        ) : (
          <button onClick={() => navigate('/login')}
            className="btn-hard bg-white px-5 py-3 text-[13px] font-bold flex items-center gap-2 shrink-0">
            <I name="ph:user-circle-fill" /> 登录后分享
          </button>
        )}
      </section>

      {showForm && (
        <form onSubmit={submit} className="hard-card p-5 sm:p-6 mt-6 page-enter">
          <h2 className="display text-[21px] mb-4 flex items-center gap-2">
            <I name="ph:link-fill" className="text-[#5b3df5]" /> {editingId ? '编辑网站' : '分享一个网站'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block text-[12.5px] font-bold">网站名称 *
              <input className={inputCls + ' mt-1.5'} value={form.title} maxLength={80}
                onChange={e => setField('title', e.target.value)} placeholder="例如：某某在线工具箱" />
            </label>
            <label className="block text-[12.5px] font-bold">网址<span className="text-[#14121c]/40 font-semibold">（选填）</span>
              <input className={inputCls + ' mt-1.5'} value={form.url} maxLength={500} type="url"
                onChange={e => setField('url', e.target.value)} placeholder="https://example.com，不方便公开可以留空" />
            </label>
            <label className="block text-[12.5px] font-bold">分类
              <select className={inputCls + ' mt-1.5'} value={form.cat} onChange={e => setField('cat', e.target.value)}>
                {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="block text-[12.5px] font-bold">标签（逗号分隔，最多 5 个）
              <input className={inputCls + ' mt-1.5'} value={form.tags}
                onChange={e => setField('tags', e.target.value)} placeholder="免费，无需登录，神器" />
            </label>
            <div className="sm:col-span-2">
              <div className="text-[12.5px] font-bold mb-1.5">详细介绍（支持加粗、列表、插图）</div>
              <RichTextEditor
                initialHtml={form.desc}
                onChange={(html) => setField('desc', html)}
                onToast={showToast}
                placeholder="这个网站能干什么？写点使用心得、截图说明，像写知乎回答一样。"
                minHeight={150}
              />
              <p className="text-[11px] text-[#14121c]/45 mt-1.5">图片会自动压缩到 300 KB 后随内容保存，正文最多 5000 字。</p>
            </div>
            <div className="sm:col-span-2">
              <div className="text-[12.5px] font-bold">选个图标</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {icons.map(ic => (
                  <button key={ic} type="button" onClick={() => setField('icon', ic)}
                    className={`w-10 h-10 rounded-xl border-2 grid place-items-center transition-transform ${form.icon === ic ? 'border-[#5b3df5] bg-[#e2dbff] -translate-y-0.5' : 'border-[#14121c]/20 bg-white hover:border-[#14121c]'}`}>
                    <I name={ic} className="text-lg" />
                  </button>
                ))}
              </div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-[12.5px] font-bold">卡片配色</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {colors.map(c => (
                  <button key={c} type="button" onClick={() => setField('color', c)}
                    className={`w-10 h-10 rounded-xl border-2 transition-transform ${form.color === c ? 'border-[#5b3df5] -translate-y-0.5' : 'border-[#14121c]/20'}`}
                    style={{ background: c }} aria-label={`配色 ${c}`} />
                ))}
              </div>
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-3">
            <button type="button" onClick={resetForm} className="btn-hard bg-white px-5 py-2.5 text-[13px] font-bold">取消</button>
            <button type="submit" disabled={saving}
              className="btn-hard bg-[#14121c] text-white px-5 py-2.5 text-[13px] font-bold disabled:opacity-50">
              {saving ? '提交中…' : editingId ? '保存修改' : '发布网站'}
            </button>
          </div>
        </form>
      )}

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
          {authed && <button onClick={() => setShowForm(true)}
            className="btn-hard bg-[#d6ff3f] px-5 py-2.5 text-[13px] font-bold inline-block mt-4">分享网站</button>}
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
