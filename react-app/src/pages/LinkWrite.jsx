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
const EMPTY_FORM = {
  title: '', url: '', cat: 'tools', desc: '', tags: '',
  icon: 'ph:globe-hemisphere-west-fill', color: '#e2dbff',
}

const plainText = (html) => String(html || '')
  .replace(/<br\s*\/?>/gi, ' ')
  .replace(/<\/(p|div|li)>/gi, ' ')
  .replace(/<[^>]*>/g, '')
  .replace(/&nbsp;/g, ' ')
  .trim()

export default function LinkWrite() {
  const { showToast, authed } = useStore()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const editParam = searchParams.get('edit')
  const [cats, setCats] = useState(FALLBACK_CATS)
  const [icons, setIcons] = useState(FALLBACK_ICONS)
  const [colors, setColors] = useState(FALLBACK_COLORS)
  const [form, setForm] = useState(EMPTY_FORM)
  const [editingId, setEditingId] = useState('')
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(!!editParam)
  const [counts, setCounts] = useState({ title: 0, words: 0 })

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
    if (!authed) { navigate('/login', { replace: true }); return }
    if (!editParam) { setLoading(false); return }
    let alive = true
    publicApi.link(editParam).then(d => {
      if (!alive || !d?.id) return
      const next = {
        title: d.title, url: d.url || '', cat: d.cat, desc: d.desc || '',
        tags: (d.tags || []).join('，'), icon: d.icon, color: d.color,
      }
      setForm(next)
      setEditingId(d.id)
      setCounts({ title: next.title.length, words: plainText(next.desc).length })
      setLoading(false)
    }).catch(() => {
      if (alive) { setLoading(false); showToast('没有找到这篇文章'); navigate('/links', { replace: true }) }
    })
    return () => { alive = false }
  }, [editParam, authed]) // eslint-disable-line react-hooks/exhaustive-deps

  const setField = (key, value) => {
    setForm(f => ({ ...f, [key]: value }))
    if (key === 'title') setCounts(c => ({ ...c, title: value.length }))
    if (key === 'desc') setCounts(c => ({ ...c, words: plainText(value).length }))
  }

  const submit = async () => {
    if (saving) return
    if (!form.title.trim()) { showToast('请输入标题'); return }
    if (!form.url.trim() && !plainText(form.desc)) { showToast('网址和正文至少填一项'); return }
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
      showToast(editingId ? '文章已更新' : '发布成功，感谢分享好站')
      navigate(`/links/${editingId || ''}`, { replace: true })
    } catch (err) {
      showToast(err?.message || '操作失败')
    } finally {
      setSaving(false)
    }
  }

  // 全局快捷键：Ctrl/⌘ + Enter 发布
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); submit() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }) // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) {
    return <div className="hard-card p-14 mt-10 text-center text-[13px] text-[#14121c]/45">正在加载文章…</div>
  }

  const cat = cats.find(c => c.id === form.cat)
  const selectedIcon = form.icon
  const selectedColor = form.color
  const wordLimit = 5000

  return (
    <div className="write-page -mt-1">
      {/* 顶部写作栏：知乎写作页那种窄条 + 发布动作 */}
      <div className="write-topbar">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-6 h-14 flex items-center gap-3">
          <Link to="/links" className="w-8 h-8 rounded-full grid place-items-center hover:bg-[#f2f2f2] text-[#444]" title="返回网站分享">
            <I name="ph:arrow-left-bold" />
          </Link>
          <div className="w-px h-5 bg-[#14121c]/10" />
          <div className="min-w-0">
            <div className="text-[13px] font-bold text-[#14121c]">{editingId ? '编辑文章' : '写文章'}</div>
            <div className="text-[11px] text-[#8590a6] truncate max-w-[200px] sm:max-w-[360px]">
              {form.title || '未命名文章'} · {editingId ? '自动保存已关闭' : '草稿仅存于当前页面'}
            </div>
          </div>
          <div className="ml-auto flex items-center gap-1.5 sm:gap-3 shrink-0">
            <span className="hidden sm:inline text-[11px] text-[#8590a6]">⌘/Ctrl + Enter 发布</span>
            <Link to="/links" className="hidden sm:inline px-2 py-1.5 text-[12.5px] font-semibold text-[#646464] hover:text-[#14121c]">取消</Link>
            <button type="button" onClick={submit} disabled={saving}
              className="px-3 sm:px-5 py-1.5 rounded-md bg-[#0066ff] text-white text-[12px] sm:text-[12.5px] font-semibold hover:bg-[#0057db] disabled:opacity-50 whitespace-nowrap">
              {saving ? '发布中…' : editingId ? '保存' : '发布'}
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-[1120px] mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col lg:flex-row items-start gap-6">
        {/* 正文纸面 */}
        <main className="write-paper flex-1 min-w-0 w-full">
          <div className="px-5 sm:px-10 pt-8 pb-10 sm:pt-10">
            <div className="mb-1 text-[11px] tracking-[0.16em] font-bold text-[#bbb]">GOOD SITE · SHARE</div>
            <textarea
              rows={2}
              value={form.title}
              maxLength={80}
              onChange={e => setField('title', e.target.value)}
              placeholder="请输入标题"
              className="write-title w-full resize-none outline-none border-none bg-transparent text-[#121212] placeholder-[#c8c8c8] leading-[1.35]"
            />
            <div className="flex items-center gap-2 text-[11px] text-[#bbb] mb-6">
              <span>{counts.title}/80</span><span>·</span><span>{counts.words} 字</span>
              {form.url && <><span>·</span><span className="truncate max-w-[240px]">{form.url.replace(/^https?:\/\//, '').split('/')[0]}</span></>}
            </div>

            <RichTextEditor
              writing
              initialHtml={form.desc}
              onChange={html => setField('desc', html)}
              onToast={showToast}
              placeholder="写下这个网站的故事：它解决什么问题、适合谁用、有什么使用技巧…支持插图。"
              minHeight={460}
              draftKey={editingId ? `panyou_link_draft_edit_${editingId}` : 'panyou_link_draft_new'}
            />
            <div className="mt-6 text-[11.5px] text-[#8590a6] flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1"><I name="ph:image-fill" /> 图片自动压缩至 300 KB</span>
              <span>·</span>
              <span>正文最多 {wordLimit} 字</span>
              <span>·</span>
              <span>重复查看不扣积分，网址可留空</span>
            </div>
          </div>
        </main>

        {/* 右侧设置栏 */}
        <aside className="w-full lg:w-[298px] shrink-0 lg:sticky lg:top-[76px] space-y-4">
          <section className="write-panel">
            <h2 className="write-panel-title"><I name="ph:sliders-horizontal-fill" /> 文章设置</h2>

            <label className="write-label">分类
              <select className="write-input mt-1.5" value={form.cat} onChange={e => setField('cat', e.target.value)}>
                {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>

            <label className="write-label mt-4">网址<span className="text-[#bbb] font-normal">（选填）</span>
              <input className="write-input mt-1.5" value={form.url} maxLength={500} type="url"
                onChange={e => setField('url', e.target.value)}
                placeholder="https://example.com，不方便公开可留空" />
            </label>

            <label className="write-label mt-4">标签<span className="text-[#bbb] font-normal">（逗号分隔，最多 5 个）</span>
              <input className="write-input mt-1.5" value={form.tags}
                onChange={e => setField('tags', e.target.value)} placeholder="免费，无需登录，神器" />
            </label>

            <div className="mt-4">
              <div className="write-label">卡片图标</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {icons.map(ic => (
                  <button key={ic} type="button" onClick={() => setField('icon', ic)}
                    className={`w-9 h-9 rounded-md grid place-items-center transition-colors ${selectedIcon === ic ? 'bg-[#e8f3ff] text-[#0066ff] ring-1 ring-[#0066ff]/40' : 'text-[#8590a6] hover:bg-[#f2f2f2]'}`}
                    title={ic}>
                    <I name={ic} className="text-[17px]" />
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4">
              <div className="write-label">卡片配色</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {colors.map(c => (
                  <button key={c} type="button" onClick={() => setField('color', c)}
                    className={`w-8 h-8 rounded-md border transition-transform ${selectedColor === c ? 'border-[#0066ff] scale-110 ring-2 ring-[#0066ff]/20' : 'border-[#14121c]/15'}`}
                    style={{ background: c }} aria-label={`配色 ${c}`} />
                ))}
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-[#14121c]/8">
              <div className="text-[11px] font-semibold text-[#8590a6] mb-2">卡片预览</div>
              <div className="flex items-center gap-3 p-3 rounded-lg border border-[#14121c]/10 bg-[#fff]">
                <div className="w-10 h-10 rounded-lg grid place-items-center shrink-0" style={{ background: selectedColor }}>
                  <I name={selectedIcon} className="text-xl" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-bold truncate">{form.title || '未命名文章'}</div>
                  <div className="text-[10.5px] text-[#8590a6] truncate">{cat?.name || form.cat} · {form.url ? form.url.replace(/^https?:\/\//, '').split('/')[0] : '图文介绍'}</div>
                </div>
              </div>
            </div>
          </section>

          <section className="write-panel">
            <h2 className="write-panel-title"><I name="ph:lightbulb-fill" /> 写作小贴士</h2>
            <ul className="text-[11.5px] text-[#8590a6] leading-relaxed space-y-2">
              <li>· 标题尽量说清楚「这是什么站、适合谁」</li>
              <li>· 正文分享真实使用体验与截图，比单纯罗列功能更有帮助</li>
              <li>· 网址可以不填，纯图文推荐也能发布</li>
              <li>· 发布后任何人都能看到，重复查看不会扣积分</li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  )
}
