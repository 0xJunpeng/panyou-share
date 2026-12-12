import React, { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../store'
import { CATEGORIES } from '../data'
import { metadataApi, meApi } from '../api/public'
import I from '../components/Icon'
import RichTextEditor from '../components/RichTextEditor'
import { NETDISK_OPTIONS, QUICK_LINK_DISKS, QUALITY_PRESETS } from '../netdisk'

// 富文本简介的纯文本提取（非空校验、切换分类回退为纯文本用）
const plainTextOf = (s) => String(s || '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ').trim()

// 网盘选项：全站统一清单（123 / 夸克 / 阿里 / 百度 / 115 / 光鸭 / 迅雷 / 移动 / 天翼 / UC / 蓝奏）
const DISKS = NETDISK_OPTIONS

// 剧集类分类：显示集数与播放状态（连载中/已完结）；电影等分类不显示、提交时清空
const SERIES_CATS = ['series', 'variety', 'anime']
const SERIES_STATUS = [
  { value: 'ONGOING', label: '连载中' },
  { value: 'COMPLETED', label: '已完结' },
]

const emptyLink = () => ({ netdisk: DISKS[0], link: '', code: '', quickLink: '' })

// 兜底白名单：仅影视四类可用豆瓣元数据；音乐 / 电子书 / 软件等不显示面板。
// 运行时以 /metadata/config 下发的白名单为准，保证前后端一致。
const FALLBACK_META_CATS = ['series', 'movie', 'variety', 'anime']

const PROVIDER_LABEL = {
  builtin: '内置演示库',
  mobile: '豆瓣实时',
  custom: '自建数据服务',
}

export default function Publish() {
  const navigate = useNavigate()
  const { addResource, showToast } = useStore()
  // 编辑模式：URL 带 ?edit=<资源id> 时加载已发布资源并改为提交编辑
  const [searchParams] = useSearchParams()
  const editId = searchParams.get('edit') || ''
  const isEdit = !!editId
  const [form, setForm] = useState({
    title: '', cat: 'series', desc: '', size: '', tags: '',
    // 多网盘链接组：每个网盘一条分享链接 + 提取码（123云盘含秒传链接）
    links: [emptyLink()],
    // 由元数据填充的附加字段（提交给后端）；quality 为清晰度多选数组，rating 由豆瓣评分写入
    // seriesStatus 仅剧集类分类使用：ONGOING = 连载中，COMPLETED = 已完结
    cover: '', episodes: '', seriesStatus: '', quality: [], badges: [], rating: '',
    // 元数据条目 ID：后端据此把同一部片的多人上传合并为一个资源
    sourceId: '',
  })
  const [errors, setErrors] = useState({})
  const [agreed, setAgreed] = useState(false)
  // 软件分类简介为富文本编辑器；descSeed 仅在编辑已有资源时变化，避免输入时光标跳动
  const isSoftware = form.cat === 'software'
  const [descSeed, setDescSeed] = useState('')
  const [editLoading, setEditLoading] = useState(isEdit)
  const [editFailed, setEditFailed] = useState(false)

  // 编辑模式：拉取「我发布的资源」编辑数据（含解密后的网盘链接），预填表单
  useEffect(() => {
    if (!editId) return
    let alive = true
    meApi.myResource(editId)
      .then(r => {
        if (!alive || !r?.id) { if (alive) setEditFailed(true); return }
        setForm(f => ({
          ...f,
          title: r.title || '',
          cat: r.cat || f.cat,
          desc: r.desc || '',
          size: r.size || '',
          tags: r.tag || '',
          cover: r.cover || '',
          episodes: r.episodes || '',
          seriesStatus: r.seriesStatus || '',
          rating: parseFloat(r.rating) > 0 ? String(r.rating) : '',
          quality: (r.quality || '').split(' / ').map(s => s.trim()).filter(Boolean),
          badges: Array.isArray(r.badges) ? r.badges.filter(b => b && !String(b).startsWith('豆瓣')) : [],
          links: (r.links?.length ? r.links : [{ netdisk: '', shareUrl: '', extractCode: '', quickLink: '' }]).map(l => ({
            netdisk: DISKS.includes(l.netdisk) ? l.netdisk : DISKS[0],
            link: l.shareUrl || '',
            code: l.extractCode || '',
            quickLink: l.quickLink || '',
          })),
        }))
        setDescSeed(r.desc || '')
        setEditLoading(false)
      })
      .catch(() => { if (alive) { setEditFailed(true); setEditLoading(false) } })
    return () => { alive = false }
  }, [editId]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- 豆瓣元数据面板状态 ----
  const [metaCats, setMetaCats] = useState(FALLBACK_META_CATS)
  const [provider, setProvider] = useState('builtin')
  const [providerNotice, setProviderNotice] = useState('')
  const [metaQuery, setMetaQuery] = useState('')
  const [metaItems, setMetaItems] = useState([])
  const [metaLoading, setMetaLoading] = useState(false)
  const [metaNotice, setMetaNotice] = useState('')
  const [metaSelected, setMetaSelected] = useState(null)
  const [metaDetailLoading, setMetaDetailLoading] = useState(false)
  // 记录上一次由元数据写入的字段值，切换分类时只清理这些值，不误删用户手填内容
  const lastFillRef = useRef({})

  useEffect(() => {
    let alive = true
    metadataApi.config()
      .then(c => {
        if (!alive) return
        if (Array.isArray(c.cats) && c.cats.length) setMetaCats(c.cats)
        if (c.provider) setProvider(c.provider)
        if (c.notice) setProviderNotice(c.notice)
      })
      .catch(() => { /* 后端未启动时用兜底白名单 */ })
    return () => { alive = false }
  }, [])

  const metaEnabled = metaCats.includes(form.cat)

  // 切换到不支持元数据的分类时：清空面板状态，并撤掉由元数据写入且未被修改的值
  useEffect(() => {
    if (metaEnabled) return
    setMetaItems([])
    setMetaQuery('')
    setMetaNotice('')
    setMetaSelected(null)
    const filled = lastFillRef.current
    if (Object.keys(filled).length === 0) return
    setForm(f => {
      const next = { ...f }
      Object.entries(filled).forEach(([k, v]) => {
        if (next[k] === v) next[k] = Array.isArray(v) ? [] : ''
      })
      return next
    })
    lastFillRef.current = {}
  }, [metaEnabled]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setErrors(e => ({ ...e, [k]: '' })) }
  const setLink = (i, k, v) => {
    setForm(f => ({ ...f, links: f.links.map((l, j) => j === i ? { ...l, [k]: v } : l) }))
    setErrors(e => ({ ...e, links: '' }))
  }
  const addLink = () => {
    setForm(f => (f.links.length >= 6 ? f : { ...f, links: [...f.links, emptyLink()] }))
    if (form.links.length >= 6) showToast('一个资源最多支持 6 条网盘链接')
  }
  const removeLink = (i) => {
    setForm(f => ({ ...f, links: f.links.length > 1 ? f.links.filter((_, j) => j !== i) : [emptyLink()] }))
    setErrors(e => ({ ...e, links: '' }))
  }

  const doSearch = async (e) => {
    e?.preventDefault()
    if (!metaEnabled) return
    const q = metaQuery.trim()
    setMetaLoading(true)
    setMetaNotice('')
    setMetaSelected(null)
    try {
      const r = await metadataApi.search(q, form.cat, 8)
      setMetaItems(r.items || [])
      if (r.notice) setMetaNotice(r.notice)
      if (!r.items?.length) setMetaNotice('没有找到匹配的条目，换个关键词试试')
    } catch (err) {
      setMetaItems([])
      setMetaNotice(err?.message || '检索失败，请稍后再试')
    } finally {
      setMetaLoading(false)
    }
  }

  const applyItem = async (item) => {
    setMetaDetailLoading(true)
    setMetaNotice('')
    try {
      // 取详情补齐剧情简介（列表接口通常不含 intro）
      let d = item
      try { d = await metadataApi.detail(item.id, form.cat) } catch { /* 用列表数据兜底 */ }

      const genres = d.genres || []
      const regions = d.regions || []
      const directors = d.directors || []
      const actors = d.actors || []
      const bits = []
      if (d.intro) bits.push(d.intro)
      const meta = [
        d.year && `年份：${d.year}`,
        d.rating && `豆瓣评分：${d.rating}`,
        directors.length && `导演：${directors.slice(0, 3).join(' / ')}`,
        actors.length && `主演：${actors.slice(0, 5).join(' / ')}`,
      ].filter(Boolean)
      if (meta.length) bits.push(`\n\n【影片信息】\n${meta.join('\n')}`)

      const patch = {
        title: d.title || item.title,
        sourceId: item.id,
        desc: bits.join('').trim(),
        tags: [...genres.slice(0, 4), ...regions.slice(0, 2), d.year].filter(Boolean).join(', '),
        cover: d.cover || '',
        // 仅剧集类分类填充集数；电影不显示集数
        episodes: SERIES_CATS.includes(form.cat) ? (d.episodes || '') : '',
        // 豆瓣评分入库（rating 字段），不再占用 quality 存放「x.x 分」文案
        rating: d.rating || '',
        badges: [
          d.rating ? `豆瓣 ${d.rating}` : '',
          d.year || '',
          SERIES_CATS.includes(form.cat) ? (d.episodes || '') : '',
        ].filter(Boolean).slice(0, 3),
      }
      setForm(f => ({ ...f, ...patch }))
      lastFillRef.current = patch
      setErrors({})
      setMetaSelected(item.id)
      showToast(`已填充「${patch.title}」的信息，可继续修改`)
    } catch (err) {
      setMetaNotice(err?.message || '获取详情失败')
    } finally {
      setMetaDetailLoading(false)
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    const err = {}
    if (!form.title.trim()) err.title = '请填写资源标题'
    if (!plainTextOf(form.desc)) err.desc = '请填写资源简介'
    if (!form.size.trim()) err.size = '请填写文件大小'
    if (!agreed) err.agree = '请先同意分享规范'
    // 每条网盘链接至少要有分享地址或秒传链接
    form.links.forEach((l, i) => {
      if (!l.link.trim() && !l.quickLink.trim()) {
        err.links = `第 ${i + 1} 条「${l.netdisk}」的分享链接不能为空`
      }
    })
    setErrors(err)
    if (Object.keys(err).length) { showToast('请检查表单中标红的字段'); return }

    const tags = form.tags.split(/[,，\s]+/).filter(Boolean)
    const first = form.links[0]
    // 字段名严格对齐后端 CreateResourceReq（camelCase）
    const payload = {
      title: form.title.trim(),
      cat: form.cat,
      desc: form.desc.trim(),
      cover: form.cover || undefined,
      tag: tags[0] || undefined,
      badges: form.badges?.length ? form.badges : undefined,
      // 兼容旧单链接字段：取第一条
      netdisk: first.netdisk,
      size: form.size.trim(),
      quality: form.quality.length ? form.quality.join(' / ') : undefined,
      // 仅剧集类（电视剧/综艺/动漫）提交集数与播放状态；电影不提交
      episodes: SERIES_CATS.includes(form.cat) ? (form.episodes || undefined) : undefined,
      seriesStatus: SERIES_CATS.includes(form.cat) ? (form.seriesStatus || undefined) : undefined,
      rating: form.rating ? Number(form.rating) : undefined,
      sourceId: form.sourceId || undefined,
      price: 0,
      priceType: 'coin',
      extractCode: first.code.trim() || '无',
      shareUrl: first.link.trim() || undefined,
      // 多网盘链接（后端逐条加密存储）
      links: form.links.map(l => ({
        netdisk: l.netdisk,
        shareUrl: l.link.trim() || undefined,
        extractCode: l.code.trim() || undefined,
        quickLink: l.quickLink.trim() || undefined,
      })),
    }
    let ok = false
    if (isEdit) {
      try {
        await meApi.updateResource(editId, payload)
        showToast('资源已更新，等待重新审核')
        ok = true
      } catch (err) {
        showToast(err?.message || '保存失败，请稍后再试')
      }
    } else {
      ok = await addResource(payload)
    }
    if (ok) navigate('/profile?tab=resources')
  }

  const field = 'w-full border-2 border-[#14121c]/20 rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-[#5b3df5] bg-white'
  const label = 'block text-[12.5px] font-bold mb-1.5'

  return (
    <>
      <div className="mt-6 flex items-center gap-2 text-[12px] text-[#14121c]/45">
        <Link className="hover:text-[#5b3df5]" to="/">首页</Link><I name="ph:caret-right" />
        <Link className="hover:text-[#5b3df5]" to="/profile">个人中心</Link><I name="ph:caret-right" />
        <span className="text-[#14121c]/70">发布资源</span>
      </div>

      {/* 编辑模式加载/失败状态 */}
      {isEdit && editLoading && (
        <div className="hard-card p-14 mt-6 text-center text-[13px] text-[#14121c]/45">正在加载资源信息…</div>
      )}
      {isEdit && editFailed && (
        <div className="hard-card p-14 mt-6 text-center">
          <h2 className="display text-[20px]">无法加载这个资源</h2>
          <p className="text-[13px] text-[#14121c]/55 mt-2">它可能已被删除，或你没有编辑权限。</p>
          <Link className="btn-hard bg-[#d6ff3f] px-5 py-2.5 text-[13px] font-bold inline-block mt-5" to="/profile?tab=resources">返回我的资源</Link>
        </div>
      )}

      {!isEdit || (!editLoading && !editFailed) ? (
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6 items-start">
        <div>
          <section className="mb-5">
            <h1 className="display text-[32px] sm:text-[38px] leading-tight">{isEdit ? '编辑资源' : '分享资源，赚积分'}</h1>
            <p className="text-[13.5px] text-[#14121c]/55 mt-2">
              {isEdit
                ? '修改后将重新进入审核流程（免审核模式直接更新上架）；分类不可修改。'
                : '资源过审 +30 积分，求片区回答被采纳再 +40 分。请如实填写，虚假资源会被下架并扣积分。'}
            </p>
          </section>

          <form onSubmit={submit} className="hard-card p-5 sm:p-7">
            <div className="flex items-center gap-2 mb-5">
              <div className="w-10 h-10 rounded-xl bg-[#d6ff3f] border-2 border-[#14121c] grid place-items-center"><I name="ph:cloud-arrow-up-fill" className="text-lg" /></div>
              <div>
                <h2 className="display text-[20px] leading-tight">资源信息</h2>
                <p className="text-[11.5px] text-[#14121c]/50">带 <span className="text-[#ff5a5f]">*</span> 为必填项</p>
              </div>
            </div>

            {/* ---------- 豆瓣元数据填充：仅影视四类显示，编辑模式不显示 ---------- */}
            {metaEnabled && !isEdit && (
              <section className="mb-6 border-2 border-[#14121c] rounded-xl overflow-hidden">
                <div className="flex flex-wrap items-center gap-2 px-4 py-3 bg-[#e2dbff] border-b-2 border-[#14121c]">
                  <I name="ph:film-slate-fill" className="text-[#5b3df5] text-lg" />
                  <b className="text-[13px]">豆瓣信息填充</b>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-[#14121c]/20">
                    {PROVIDER_LABEL[provider] || provider}
                  </span>
                  <span className="text-[11px] text-[#14121c]/55 ml-auto">
                    当前分类：{CATEGORIES.find(c => c.id === form.cat)?.name}
                  </span>
                </div>

                <div className="p-4 bg-[#faf9ff]">
                  <p className="text-[11.5px] text-[#14121c]/55 mb-3 leading-relaxed">
                    搜索影视条目，一键填充标题、简介、标签、海报与集数。填充后仍可手动修改。
                    {providerNotice && <span className="block mt-1 text-[#14121c]/40">数据源：{providerNotice}</span>}
                  </p>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      className={field + ' flex-1 min-w-0'}
                      value={metaQuery}
                      onChange={e => setMetaQuery(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') doSearch(e) }}
                      placeholder="输入片名，例如：漫长的季节"
                    />
                    <button
                      type="button"
                      onClick={doSearch}
                      disabled={metaLoading}
                      className="btn-hard bg-white px-5 py-2.5 text-[13px] font-bold flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
                    >
                      <I name={metaLoading ? 'ph:circle-notch' : 'ph:magnifying-glass'} />
                      {metaLoading ? '检索中' : '搜索'}
                    </button>
                  </div>

                  {metaNotice && (
                    <p className="mt-2 text-[11px] text-[#14121c]/55">{metaNotice}</p>
                  )}

                  {metaItems.length > 0 && (
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {metaItems.map(it => (
                        <div
                          key={it.id}
                          className={`flex gap-2.5 p-2.5 border-2 rounded-xl bg-white transition-colors ${
                            metaSelected === it.id ? 'border-[#5b3df5]' : 'border-[#14121c]/15'
                          }`}
                        >
                          <div className="w-14 h-20 shrink-0 rounded-md overflow-hidden border border-[#14121c]/15 bg-[#f1f0ec]">
                            {it.cover
                              ? <img src={it.cover} alt="" className="w-full h-full object-cover" loading="lazy" />
                              : <div className="w-full h-full grid place-items-center text-[#14121c]/25"><I name="ph:film-strip" className="text-xl" /></div>}
                          </div>
                          <div className="min-w-0 flex-1 flex flex-col">
                            <b className="text-[12.5px] truncate" title={it.title}>{it.title}</b>
                            <span className="text-[11px] text-[#14121c]/50 mt-0.5">
                              {[it.year, it.rating && `${it.rating} 分`, (it.genres || []).slice(0, 2).join(' / ')].filter(Boolean).join(' · ') || '暂无附加信息'}
                            </span>
                            {(it.directors?.length > 0 || it.regions?.length > 0) && (
                              <span className="text-[10.5px] text-[#14121c]/40 truncate mt-0.5">
                                {[...(it.regions || []), ...(it.directors || [])].slice(0, 3).join(' / ')}
                              </span>
                            )}
                            <button
                              type="button"
                              disabled={metaDetailLoading}
                              onClick={() => applyItem(it)}
                              className="mt-auto self-start text-[11.5px] font-bold text-[#5b3df5] hover:underline disabled:opacity-50"
                            >
                              {metaSelected === it.id ? '✓ 已填充 · 重新填充' : '使用此条目填充 →'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {!metaEnabled && !isEdit && (
              <p className="mb-5 text-[11.5px] text-[#14121c]/45">
                当前分类为「{CATEGORIES.find(c => c.id === form.cat)?.name}」，不适用影视信息填充。
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className={label}>资源标题 <span className="text-[#ff5a5f]">*</span></label>
                <input className={field} value={form.title} onChange={e => set('title', e.target.value)} placeholder="例如：漫长的季节 · 全12集 4K HDR 收藏版" />
                {errors.title && <p className="text-[11px] text-[#ff5a5f] mt-1">{errors.title}</p>}
              </div>

              <div>
                <label className={label}>资源分类 <span className="text-[#ff5a5f]">*</span>{isEdit && <span className="ml-1.5 text-[10.5px] px-1.5 py-0.5 rounded-full bg-[#f1f0ec] font-bold">编辑时不可修改</span>}</label>
                <select className={field} value={form.cat} disabled={isEdit}
                  onChange={e => {
                    const next = e.target.value
                    // 从软件切到其它分类时，把富文本 HTML 退化为纯文本，避免 textarea 里露出标签
                    setForm(f => ({ ...f, cat: next, desc: next === 'software' ? f.desc : plainTextOf(f.desc) }))
                    setErrors(er => ({ ...er, cat: '' }))
                  }}>
                  {CATEGORIES.filter(c => c.id !== 'all').map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <p className="text-[11px] text-[#14121c]/45 mt-1">兑换积分由分类固定：影视 / 综艺 / 动漫 / 音乐 / 电子书 5 积分，软件 10 积分（VIP 免积分）</p>
              </div>
              <div>
                <label className={label}>文件大小 <span className="text-[#ff5a5f]">*</span></label>
                <input className={field} value={form.size} onChange={e => set('size', e.target.value)} placeholder="例如：23.2 GB" />
                {errors.size && <p className="text-[11px] text-[#ff5a5f] mt-1">{errors.size}</p>}
              </div>

              <div className="sm:col-span-2">
                <label className={label}>清晰度 <span className="text-[#14121c]/40 font-normal">（可多选，主要面向影视资源）</span></label>
                <div className="flex flex-wrap gap-2">
                  {QUALITY_PRESETS.map(q => {
                    const on = form.quality.includes(q)
                    return (
                      <button key={q} type="button"
                        onClick={() => set('quality', on ? form.quality.filter(x => x !== q) : [...form.quality, q])}
                        className={`px-3 py-1.5 rounded-full border-2 text-[12px] font-bold transition-colors ${on ? 'bg-[#d6ff3f] border-[#14121c]' : 'border-[#14121c]/20 bg-white text-[#14121c]/60 hover:border-[#14121c]'}`}>
                        {on && <I name="ph:check-bold" className="mr-1" />}{q}
                      </button>
                    )
                  })}
                </div>
                <p className="text-[11px] text-[#14121c]/40 mt-1.5">选中的清晰度会展示在资源详情页封面角标与列表中</p>
              </div>

              {/* 剧集类（电视剧/综艺/动漫）：集数 + 播放状态；电影等分类不显示 */}
              {SERIES_CATS.includes(form.cat) && (
                <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={label}>集数 <span className="text-[#14121c]/40 font-normal">（选填）</span></label>
                    <input className={field} value={form.episodes} onChange={e => set('episodes', e.target.value)} placeholder="例如：全12集 / 更新至第8集" />
                  </div>
                  <div>
                    <label className={label}>播放状态 <span className="text-[#14121c]/40 font-normal">（选填）</span></label>
                    <div className="flex flex-wrap gap-2">
                      {SERIES_STATUS.map(s => {
                        const on = form.seriesStatus === s.value
                        return (
                          <button key={s.value} type="button"
                            onClick={() => set('seriesStatus', on ? '' : s.value)}
                            className={`px-3 py-1.5 rounded-full border-2 text-[12px] font-bold transition-colors ${on ? 'bg-[#d6ff3f] border-[#14121c]' : 'border-[#14121c]/20 bg-white text-[#14121c]/60 hover:border-[#14121c]'}`}>
                            {on && <I name="ph:check-bold" className="mr-1" />}{s.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )}

              <div className="sm:col-span-2">
                <label className={label}>
                  资源简介 <span className="text-[#ff5a5f]">*</span>
                  {isSoftware && <span className="ml-2 text-[10.5px] font-normal text-[#5b3df5]">软件资料支持富文本：可加粗、列表、插入截图</span>}
                </label>
                {isSoftware ? (
                  <RichTextEditor
                    initialHtml={descSeed}
                    onChange={html => set('desc', html)}
                    onToast={showToast}
                    placeholder="介绍软件版本、功能、安装说明、包含哪些文件等，可插入截图，描述越详细越容易通过审核"
                    minHeight={180}
                  />
                ) : (
                  <textarea className={field + ' resize-none min-h-[90px]'} value={form.desc} onChange={e => set('desc', e.target.value)} placeholder="介绍资源内容、版本、字幕、包含哪些文件等，描述越详细越容易通过审核" />
                )}
                {errors.desc && <p className="text-[11px] text-[#ff5a5f] mt-1">{errors.desc}</p>}
              </div>
            </div>

            {/* ---------- 多网盘链接：可发布多个网盘，按网盘分组展示 ---------- */}
            <div className="mt-5 rounded-xl border-2 border-[#14121c] overflow-hidden">
              <div className="flex flex-wrap items-center gap-2 px-4 py-3 bg-[#e9f5ff] border-b-2 border-[#14121c]">
                <I name="ph:hard-drives-fill" className="text-[#0a84b0] text-lg" />
                <b className="text-[13px]">网盘分享链接 <span className="text-[#ff5a5f]">*</span></b>
                <span className="text-[11px] text-[#14121c]/50">同一资源可发布多个网盘，用户兑换后按网盘分开查看</span>
                <button type="button" onClick={addLink}
                  className="ml-auto btn-hard bg-white px-3 py-1.5 text-[11.5px] font-bold flex items-center gap-1">
                  <I name="ph:plus-bold" /> 添加网盘
                </button>
              </div>
              <div className="p-4 bg-white space-y-4">
                {form.links.map((l, i) => (
                  <div key={i} className="relative rounded-xl border-2 border-[#14121c]/15 p-3.5 pb-4 bg-[#fafafa]">
                    {form.links.length > 1 && (
                      <button type="button" onClick={() => removeLink(i)} title="移除该网盘"
                        className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full border-2 border-[#14121c]/20 bg-white grid place-items-center hover:border-[#ff5a5f] hover:text-[#ff5a5f]">
                        <I name="ph:x-bold" className="text-[12px]" />
                      </button>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-3">
                      <div>
                        <label className={label}>网盘类型</label>
                        <select className={field} value={l.netdisk} onChange={e => setLink(i, 'netdisk', e.target.value)}>
                          {DISKS.map(d => <option key={d} value={d}>{d}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className={label}>分享链接 <span className="text-[#ff5a5f]">*</span></label>
                        <input className={field + ' font-mono'} value={l.link} onChange={e => setLink(i, 'link', e.target.value)} placeholder="https://..." />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-3 mt-3">
                      <div>
                        <label className={label}>提取码</label>
                        <input className={field + ' font-mono tracking-widest'} value={l.code} onChange={e => setLink(i, 'code', e.target.value)} placeholder="选填" />
                      </div>
                      {QUICK_LINK_DISKS.includes(l.netdisk) && (
                        <div>
                          <label className={label}>
                            秒传链接
                            <span className="ml-1.5 text-[10.5px] px-1.5 py-0.5 rounded-full bg-[#d6ff3f] border border-[#14121c] font-bold">{l.netdisk} 专享</span>
                          </label>
                          <input className={field + ' font-mono'} value={l.quickLink} onChange={e => setLink(i, 'quickLink', e.target.value)} placeholder="选填；填秒传链接后无需提取码即可秒传到自己的 123 云盘" />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                {errors.links && <p className="text-[11px] text-[#ff5a5f]">{errors.links}</p>}
                <p className="text-[11px] text-[#14121c]/40">
                  提交后分享链接与提取码会加密存储，公开页面不会展示；用户消耗积分兑换后即可查看全部网盘的链接。
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
              <div className="sm:col-span-2">
                <label className={label}>标签</label>
                <input className={field} value={form.tags} onChange={e => set('tags', e.target.value)} placeholder="4K, 内封中字, 完结（用逗号分隔）" />
                <p className="text-[11px] text-[#14121c]/40 mt-1">用逗号或空格分隔，最多建议 5 个</p>
              </div>
            </div>

            {form.cover && (
              <div className="mt-4 flex items-center gap-3 p-3 border-2 border-dashed border-[#14121c]/20 rounded-xl">
                <img src={form.cover} alt="封面预览" className="w-12 h-16 object-cover rounded border border-[#14121c]/15" />
                <div className="min-w-0">
                  <p className="text-[11.5px] font-bold">已关联封面</p>
                  <p className="text-[11px] text-[#14121c]/45 truncate">由影视元数据填充，提交后作为资源封面</p>
                </div>
                <button type="button" onClick={() => set('cover', '')} className="ml-auto text-[11.5px] text-[#ff5a5f] font-bold shrink-0">移除</button>
              </div>
            )}

            <label className="mt-5 flex items-start gap-2.5 cursor-pointer">
              <input type="checkbox" className="w-4 h-4 accent-[#5b3df5] mt-0.5 shrink-0" checked={agreed} onChange={e => { setAgreed(e.target.checked); setErrors(v => ({ ...v, agree: '' })) }} />
              <span className="text-[12px] text-[#14121c]/65 leading-relaxed">我确认拥有该资源的分享权，且内容不包含违法违规信息。若链接失效或内容侵权，愿意承担相应责任并接受积分处罚。</span>
            </label>
            {errors.agree && <p className="text-[11px] text-[#ff5a5f] mt-1">{errors.agree}</p>}

            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <button type="submit" className="btn-hard flex-1 bg-[#d6ff3f] py-3.5 text-[14px] font-bold flex items-center justify-center gap-2">
                <I name={isEdit ? 'ph:floppy-disk-fill' : 'ph:cloud-arrow-up-fill'} /> {isEdit ? '保存修改' : '提交资源'}
              </button>
              <Link to="/profile" className="btn-hard bg-white px-6 py-3.5 text-[13px] font-bold flex items-center justify-center">取消</Link>
            </div>
          </form>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-[92px]">
          <div className="hard-card p-5 bg-[#14121c] text-white border-[#14121c]">
            <div className="flex items-center gap-2 text-[#d6ff3f] font-bold text-[13px]"><I name="ph:coin-fill" /> 分享奖励</div>
            <div className="mt-4 space-y-3 text-[12px]">
              <div className="flex justify-between"><span className="text-white/60">资源通过审核</span><b className="text-[#d6ff3f]">+30 积分</b></div>
              <div className="flex justify-between"><span className="text-white/60">回答被采纳</span><b className="text-[#d6ff3f]">+40 积分</b></div>
              <div className="flex justify-between"><span className="text-white/60">登上本周分享榜</span><b className="text-[#d6ff3f]">最高 +500</b></div>
            </div>
          </div>
          <div className="hard-card p-5">
            <h3 className="font-bold text-[14px] flex items-center gap-1.5"><I name="ph:lightbulb-fill" className="text-[#5b3df5]" /> 审核小贴士</h3>
            <ul className="mt-3 space-y-2 text-[12px] text-[#14121c]/60 leading-relaxed">
              <li className="flex gap-2"><span className="text-[#5b3df5] font-bold">1.</span> 标题写清版本和集数，方便他人搜索</li>
              <li className="flex gap-2"><span className="text-[#5b3df5] font-bold">2.</span> 简介越详细，过审越快</li>
              <li className="flex gap-2"><span className="text-[#5b3df5] font-bold">3.</span> 确保链接有效，失效资源会被下架</li>
              <li className="flex gap-2"><span className="text-[#5b3df5] font-bold">4.</span> 同一资源不要重复发布</li>
            </ul>
          </div>
          <div className="hard-card p-5 bg-[#e2dbff]">
            <h3 className="font-bold text-[14px] flex items-center gap-1.5"><I name="ph:shield-check-fill" className="text-[#5b3df5]" /> 内容规范</h3>
            <p className="text-[11.5px] text-[#14121c]/65 mt-2 leading-relaxed">请支持正版，资源仅用于个人学习与交流。禁止发布违法违规、侵犯他人版权的内容。</p>
          </div>
        </aside>
      </div>
      ) : null}
    </>
  )
}
