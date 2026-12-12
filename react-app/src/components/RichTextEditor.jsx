import React, { useEffect, useRef, useState } from 'react'
import I from './Icon'
import { imageFileToDataUrl } from '../image'

// 富文本编辑器：contentEditable + execCommand + 少量原生 HTML 插入，无重型依赖。
// 图片前端压缩后以 base64 随正文提交；后端 html_util::sanitize_html 做白名单清洗。
// writing=true 时为知乎式写作工具栏（图标 + 更多菜单），否则保持卡片式紧凑工具栏。

const EMOJIS = ['😀', '😂', '🥹', '😍', '🤔', '👍', '👏', '🙏', '🎉', '❤️', '🔥', '✨', '💡', '🚀', '✅', '⚠️', '📌', '📎', '🔗', '🧠', '🎯', '🌈', '☕', '🐛']

const escapeHtml = (s) => String(s || '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** 轻量 Markdown → HTML（够用即可，不引入 marked 等依赖） */
function mdToHtml(src) {
  const lines = String(src || '').replace(/\r\n/g, '\n').split('\n')
  const out = []
  let inCode = false
  let codeLang = ''
  let codeBuf = []
  let listType = null
  const closeList = () => { if (listType) { out.push(`</${listType}>`); listType = null } }
  const inline = (t) => escapeHtml(t)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '<img src="$2" alt="$1">')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')

  for (const raw of lines) {
    const line = raw.trimEnd()
    if (line.startsWith('```')) {
      if (inCode) { out.push(`<pre><code class="language-${escapeHtml(codeLang)}">${escapeHtml(codeBuf.join('\n'))}</code></pre>`); inCode = false; codeBuf = [] }
      else { closeList(); inCode = true; codeLang = line.slice(3).trim() }
      continue
    }
    if (inCode) { codeBuf.push(raw); continue }
    if (!line.trim()) { closeList(); continue }
    const h = line.match(/^(#{1,3})\s+(.*)$/)
    if (h) { closeList(); const lv = h[1].length; out.push(`<h${lv}>${inline(h[2])}</h${lv}>`); continue }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) { closeList(); out.push('<hr>'); continue }
    const bq = line.match(/^>\s?(.*)$/)
    if (bq) { closeList(); out.push(`<blockquote>${inline(bq[1])}</blockquote>`); continue }
    if (/^\s*\|\s*.*\|\s*$/.test(line)) {
      const cells = line.split('|').slice(1, -1).map(s => s.trim())
      if (cells.every(c => /^:?-{3,}:?$/.test(c))) continue
      closeList()
      if (!out.length || !out[out.length - 1].startsWith('<table')) out.push('<table><tbody>')
      out.push(`<tr>${cells.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`)
      continue
    }
    const ul = line.match(/^\s*[-*]\s+(.*)$/)
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/)
    if (ul || ol) {
      const type = ul ? 'ul' : 'ol'
      if (listType !== type) { closeList(); out.push(`<${type}>`); listType = type }
      out.push(`<li>${inline((ul || ol)[1])}</li>`)
      continue
    }
    closeList()
    out.push(`<p>${inline(line)}</p>`)
  }
  if (inCode) out.push(`<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`)
  closeList()
  // 收尾未闭合的表格
  const idx = out.lastIndexOf('<table><tbody>')
  if (idx >= 0 && !out.slice(idx).some(x => x === '</table>')) out.push('</tbody></table>')
  return out.join('')
}

export default function RichTextEditor({
  initialHtml = '',
  onChange,
  onToast,
  placeholder = '在这里输入内容…',
  minHeight = 160,
  maxImageKB = 300,
  writing = false,
  draftKey = null, // 传入则启用本地草稿自动备份
}) {
  const editorRef = useRef(null)
  const fileRef = useRef(null)
  const importRef = useRef(null)
  const onChangeRef = useRef(onChange)
  const toastRef = useRef(onToast)
  const [moreOpen, setMoreOpen] = useState(false)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [heading, setHeading] = useState('正文')
  const [dialog, setDialog] = useState(null) // { kind, a, b }
  const [draftSaved, setDraftSaved] = useState(null)
  onChangeRef.current = onChange
  toastRef.current = onToast

  const saveDraft = (html) => {
    if (!draftKey) return
    try {
      localStorage.setItem(draftKey, html)
      setDraftSaved(new Date())
    } catch { /* 隐私模式或配额不足时静默 */ }
  }

  // 编辑已有内容时才写入；草稿恢复不在此处覆盖，避免误覆盖服务端原文
  useEffect(() => {
    const el = editorRef.current
    if (el && el.innerHTML !== initialHtml) el.innerHTML = initialHtml || ''
  }, [initialHtml])

  // 新文章且有草稿：提示是否恢复（不自动覆盖用户正在写的内容）
  useEffect(() => {
    if (!draftKey || !writing || initialHtml) return
    let saved = null
    try { saved = localStorage.getItem(draftKey) } catch { /* noop */ }
    if (!saved || !editorRef.current?.innerHTML) return
    toastRef.current?.('发现本地草稿，可在「更多」中恢复')
  }, [draftKey, writing]) // eslint-disable-line react-hooks/exhaustive-deps

  const emit = () => {
    const html = editorRef.current?.innerHTML || ''
    onChangeRef.current?.(html)
    saveDraft(html)
  }

  const exec = (cmd, val = null) => {
    editorRef.current?.focus()
    document.execCommand(cmd, false, val)
    emit()
  }

  const insertHtml = (html) => {
    editorRef.current?.focus()
    document.execCommand('insertHTML', false, html)
    emit()
  }

  const wrapSelection = (before, after) => {
    const el = editorRef.current
    if (!el) return
    const sel = window.getSelection()
    const text = sel?.rangeCount ? sel.toString() : ''
    insertHtml(`${before}${escapeHtml(text || '文字')}${after}`)
  }

  const setBlock = (tag) => {
    setHeading(tag === 'p' ? '正文' : tag.toUpperCase())
    exec('formatBlock', tag)
  }

  const insertFile = async (file) => {
    if (!file) return
    if (!file.type.startsWith('image/')) { toastRef.current?.('请选择图片文件'); return }
    if (file.size > 10 * 1024 * 1024) { toastRef.current?.('图片请控制在 10 MB 以内'); return }
    try {
      toastRef.current?.('图片处理中…')
      const dataUrl = await imageFileToDataUrl(file, { maxBytes: maxImageKB * 1024 })
      insertHtml(`<img src="${dataUrl}" alt="插图">`)
    } catch (err) {
      toastRef.current?.(err?.message || '图片插入失败')
    }
  }
  const onPickImage = (e) => { const f = e.target.files?.[0]; e.target.value = ''; insertFile(f) }
  const onPaste = (e) => {
    const img = Array.from(e.clipboardData?.items || []).find(it => it.type.startsWith('image/'))
    if (!img) return
    e.preventDefault()
    insertFile(img.getAsFile())
  }

  const buildToc = () => {
    const el = editorRef.current
    const hs = Array.from(el?.querySelectorAll('h1,h2,h3') || [])
    if (!hs.length) { toastRef.current?.('请先写几个标题（H1/H2/H3）'); return }
    hs.forEach((h, i) => { h.id = `sec-${i}` })
    const toc = `<div class="toc"><b>目录</b><ul>${hs.map((h, i) =>
      `<li><a href="#sec-${i}">${escapeHtml(h.textContent || '')}</a></li>`).join('')}</ul></div>`
    el.insertAdjacentHTML('afterbegin', toc)
    emit()
  }

  const submitDialog = () => {
    const d = dialog
    if (!d) return
    const a = (d.a || '').trim()
    const b = (d.b || '').trim()
    if (d.kind === 'link' && a) insertHtml(`<a href="${escapeHtml(a)}" target="_blank" rel="noopener noreferrer">${escapeHtml(b || a)}</a>`)
    if (d.kind === 'video' && a) insertHtml(`<p><video controls preload="metadata" src="${escapeHtml(a)}" style="max-width:100%"></video></p><p><a href="${escapeHtml(a)}" target="_blank" rel="noopener noreferrer">打开视频</a></p>`)
    if (d.kind === 'formula' && a) insertHtml(`<pre class="formula">${escapeHtml(a)}</pre>`)
    if (d.kind === 'note' && a) insertHtml(`<blockquote class="note">${escapeHtml(a)}</blockquote>`)
    if (d.kind === 'attach' && a && b) insertHtml(`<p><a class="attach" href="${escapeHtml(a)}" target="_blank" rel="noopener noreferrer">📎 ${escapeHtml(b)}</a></p>`)
    if (d.kind === 'md' && a) insertHtml(mdToHtml(a))
    setDialog(null)
  }

  const onImport = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 2 * 1024 * 1024) { toastRef.current?.('导入文件请控制在 2 MB 以内'); return }
    try {
      const text = await file.text()
      insertHtml(file.name.toLowerCase().endsWith('.html') ? text : mdToHtml(text))
      toastRef.current?.('已导入到正文末尾')
    } catch { toastRef.current?.('导入失败，请检查文件格式') }
  }

  const restoreDraft = () => {
    if (!draftKey) return
    let html = null
    try { html = localStorage.getItem(draftKey) } catch { /* noop */ }
    if (!html) { toastRef.current?.('没有找到本地草稿'); return }
    if (editorRef.current) editorRef.current.innerHTML = html
    emit()
    toastRef.current?.('草稿已恢复')
  }
  const clearDraft = () => {
    if (!draftKey) return
    try { localStorage.removeItem(draftKey) } catch { /* noop */ }
    setDraftSaved(null)
    toastRef.current?.('本地草稿已清除')
  }

  const quickTools = writing ? [
    { icon: 'ph:arrow-counter-clockwise', title: '撤销', fn: () => exec('undo') },
    { icon: 'ph:arrow-clockwise', title: '重做', fn: () => exec('redo') },
    { sep: true },
    { icon: 'ph:eraser', title: '清除格式', fn: () => exec('removeFormat') },
    { label: heading, title: '标题', fn: () => setDialog({ kind: 'heading' }), wide: true },
    { sep: true },
    { icon: 'ph:text-bolder', title: '加粗', fn: () => exec('bold') },
    { icon: 'ph:text-italic', title: '斜体', fn: () => exec('italic') },
    { icon: 'ph:list-bullets', title: '无序列表', fn: () => exec('insertUnorderedList') },
    { icon: 'ph:list-numbers', title: '有序列表', fn: () => exec('insertOrderedList') },
    { sep: true },
    { icon: 'ph:link-fill', title: '链接', fn: () => setDialog({ kind: 'link' }) },
    { icon: 'ph:image-fill', title: '图片', fn: () => fileRef.current?.click() },
    { icon: 'ph:smiley-fill', title: '表情', fn: () => setEmojiOpen(v => !v) },
  ] : [
    { label: 'B', cls: 'font-bold', title: '加粗', fn: () => exec('bold') },
    { label: 'I', cls: 'italic', title: '斜体', fn: () => exec('italic') },
    { label: 'U', cls: 'underline', title: '下划线', fn: () => exec('underline') },
    { label: '• 列表', title: '无序列表', fn: () => exec('insertUnorderedList') },
    { label: '1. 列表', title: '有序列表', fn: () => exec('insertOrderedList') },
    { label: '清格式', title: '清除格式', fn: () => exec('removeFormat') },
    // 卡片模式下也保留常用新增能力
    { icon: 'ph:link-fill', title: '链接', fn: () => setDialog({ kind: 'link' }) },
    { icon: 'ph:image-fill', title: '图片', fn: () => fileRef.current?.click() },
  ]

  const moreItems = [
    { icon: 'ph:list-fill', label: '目录', desc: '按 H1/H2/H3 生成目录', fn: buildToc },
    { icon: 'ph:quotes-fill', label: '引用', desc: '插入引用块', fn: () => insertHtml('<blockquote>引用内容</blockquote>') },
    { icon: 'ph:minus-fill', label: '分割线', desc: '分隔章节', fn: () => insertHtml('<hr>') },
    { icon: 'ph:code-fill', label: '代码块', desc: '等宽字体代码', fn: () => insertHtml('<pre><code>在这里粘贴代码</code></pre>') },
    { icon: 'ph:note-fill', label: '注释', desc: '插入补充说明', fn: () => setDialog({ kind: 'note' }) },
    { icon: 'ph:table-fill', label: '表格', desc: '插入 3×3 表格', fn: () => insertHtml('<table><tbody><tr><td>列1</td><td>列2</td><td>列3</td></tr><tr><td>内容</td><td>内容</td><td>内容</td></tr><tr><td>内容</td><td>内容</td><td>内容</td></tr></tbody></table>') },
    { icon: 'ph:video-fill', label: '视频', desc: '插入视频直链', fn: () => setDialog({ kind: 'video' }) },
    { icon: 'ph:smiley-fill', label: '表情', desc: '插入 emoji', fn: () => setEmojiOpen(v => !v) },
    { icon: 'ph:function-fill', label: '公式', desc: 'LaTeX 源码块', fn: () => setDialog({ kind: 'formula' }) },
    { icon: 'ph:paperclip-fill', label: '附件', desc: '名称 + 下载链接', fn: () => setDialog({ kind: 'attach' }) },
    { icon: 'ph:file-arrow-up-fill', label: '导入', desc: '导入 .md/.html/.txt', fn: () => importRef.current?.click() },
    { icon: 'ph:markdown-logo-fill', label: 'MD 语法输入', desc: '粘贴 Markdown 转富文本', fn: () => setDialog({ kind: 'md' }) },
    { sep: true },
    { icon: 'ph:floppy-disk-fill', label: '恢复草稿', desc: draftKey ? (draftSaved ? `已备份 ${draftSaved.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}` : '暂无草稿') : '当前编辑器未开启', fn: restoreDraft },
    { icon: 'ph:trash-fill', label: '清除草稿', desc: '删除本地备份', fn: clearDraft },
    { sep: true },
    { icon: 'ph:question-fill', label: '帮助', desc: '工具栏与语法说明', fn: () => setDialog({ kind: 'help' }) },
  ]

  const btnCls = writing
    ? 'h-8 min-w-8 px-1.5 rounded-md text-[16px] text-[#646464] hover:bg-[#f2f2f2] hover:text-[#14121c] flex items-center justify-center gap-1'
    : 'h-[30px] min-w-[30px] px-2 rounded-lg border-2 border-[#14121c] bg-white text-[12px] hover:bg-[#d6ff3f] flex items-center justify-center'
  const renderBtn = (t, i) => {
    if (t.sep) return <span key={i} className={writing ? 'w-px h-4 bg-[#14121c]/10 mx-1' : 'w-px h-4 bg-[#14121c]/20 mx-0.5'} />
    return (
      <button key={i} type="button" title={t.title} onClick={t.fn}
        className={`${btnCls} ${t.cls || ''} ${t.wide ? 'text-[12px] px-2' : ''}`}>
        {t.icon ? <I name={t.icon} /> : t.label}
      </button>
    )
  }

  const dialogMeta = {
    link: { title: '插入链接', fields: [['a', '链接地址', 'https://example.com'], ['b', '显示文字（可留空）', '点我访问']] },
    video: { title: '插入视频', fields: [['a', '视频直链（mp4/webm/ogg）', 'https://example.com/video.mp4']] },
    formula: { title: '插入公式', fields: [['a', 'LaTeX 源码', 'E = mc^2']] },
    note: { title: '插入注释', fields: [['a', '注释内容', '补充说明…']] },
    attach: { title: '插入附件', fields: [['b', '附件名称', '说明文档.pdf'], ['a', '下载链接', 'https://example.com/file.pdf']] },
    md: { title: 'Markdown 语法输入', fields: [['a', '粘贴 Markdown，点击插入后转为富文本', '# 标题\n\n**加粗**、*斜体*、[链接](https://example.com)\n\n- 列表项']] },
  }

  return (
    <div className={writing ? 'rich-editor bg-white relative' : 'rich-editor border-2 border-[#14121c] rounded-xl overflow-hidden bg-white relative'}>
      <div className={writing
        ? 'sticky top-0 z-10 flex flex-wrap items-center gap-0.5 py-2 border-b border-[#14121c]/8 bg-white'
        : 'flex flex-wrap items-center gap-1 p-2 border-b-2 border-[#14121c] bg-[#f7f5ef]'}>
        {quickTools.map(renderBtn)}
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickImage} />
        <input ref={importRef} type="file" accept=".md,.markdown,.txt,.html,.htm" className="hidden" onChange={onImport} />
        <span className={writing
          ? 'ml-auto text-[10.5px] text-[#14121c]/35 pr-1 hidden sm:inline'
          : 'ml-auto text-[10.5px] text-[#14121c]/40 pr-1'}>图片 ≤ {maxImageKB} KB</span>
        {writing && (
          <button type="button" onClick={() => setMoreOpen(v => !v)}
            className={`h-8 px-2 rounded-md text-[12px] flex items-center gap-1 ${moreOpen ? 'bg-[#e8f3ff] text-[#0066ff]' : 'text-[#646464] hover:bg-[#f2f2f2]'}`}>
            <I name="ph:dots-three-fill" /> 更多
          </button>
        )}
      </div>

      {writing && moreOpen && (
        <div className="write-tool-menu">
          <div className="text-[10.5px] font-bold text-[#8590a6] px-3 pt-2 pb-1">插入与排版</div>
          <div className="menu-grid">
            {moreItems.map((t, i) => t.sep
              ? <div key={i} className="h-px bg-[#14121c]/8 my-1 col-span-2" />
              : <button key={i} type="button" onClick={() => { setMoreOpen(false); t.fn() }}
                  className="w-full text-left px-2 py-2 rounded-md hover:bg-[#f5f5f5] flex items-start gap-2.5">
                  <I name={t.icon} className="text-[15px] text-[#5b3df5] mt-0.5 shrink-0" />
                  <span className="min-w-0"><span className="block text-[12.5px] font-semibold text-[#121212]">{t.label}</span>
                    <span className="block text-[10.5px] text-[#8590a6] truncate">{t.desc}</span></span>
                </button>)}
          </div>
        </div>
      )}
      {writing && emojiOpen && (
        <div className="write-tool-menu" style={{ maxWidth: 340 }}>
          <div className="text-[10.5px] font-bold text-[#8590a6] px-3 pt-2 pb-1">点选插入表情</div>
          <div className="grid grid-cols-8 gap-1 p-2">
            {EMOJIS.map(e => <button key={e} type="button" onClick={() => { insertHtml(e); setEmojiOpen(false) }}
              className="w-9 h-9 rounded-md hover:bg-[#f2f2f2] text-[18px]">{e}</button>)}
          </div>
        </div>
      )}

      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onInput={emit}
        onBlur={emit}
        onPaste={onPaste}
        className={writing
          ? 'notice-rich writing-rich px-0.5 py-5 text-[15px] leading-[1.9] text-[#2b2b2b] outline-none min-h-[420px]'
          : 'notice-rich px-3.5 py-3 text-[13px] leading-relaxed outline-none focus:bg-[#fffdf5]'}
        style={{ minHeight }}
      />

      {dialog && (
        <div className="write-dialog-mask" onMouseDown={(e) => { if (e.target === e.currentTarget) setDialog(null) }}>
          <div className="write-dialog">
            {dialog.kind === 'heading' ? (
              <>
                <h3 className="text-[14px] font-bold mb-3">选择标题级别</h3>
                <div className="grid grid-cols-2 gap-2">
                  {[['h1', '一级标题'], ['h2', '二级标题'], ['h3', '三级标题'], ['p', '正文']].map(([tag, label]) => (
                    <button key={tag} type="button" onClick={() => { setBlock(tag); setDialog(null) }}
                      className="px-3 py-2 rounded-md border border-[#14121c]/15 hover:bg-[#f5f5f5] text-[12.5px] text-left">{label}</button>
                  ))}
                </div>
              </>
            ) : dialog.kind === 'help' ? (
              <>
                <h3 className="text-[15px] font-bold mb-3">编辑器帮助</h3>
                <div className="text-[12px] text-[#646464] leading-relaxed space-y-2 max-h-[50vh] overflow-y-auto">
                  <p><b>基础</b>：撤销/重做、清除格式、标题、加粗、斜体、列表、链接、图片、表情。</p>
                  <p><b>更多</b>：目录（按 H1/H2/H3 生成）、引用、分割线、代码块、注释、表格、视频直链、公式（LaTeX 源码）、附件（名称+链接）、导入 md/html/txt、Markdown 语法输入、草稿备份与恢复。</p>
                  <p><b>草稿</b>：开启草稿的编辑器每输入一次都会自动备份到本机浏览器；换设备或清缓存会丢失，请勿代替正式发布。</p>
                  <p><b>安全</b>：视频使用直链而非 iframe，公式保留 LaTeX 源码，附件是普通链接；服务端会清洗脚本与危险属性。</p>
                  <p><b>快捷</b>：Ctrl/⌘ + B 加粗、+ I 斜体、+ Z 撤销、+ Enter 发布（写作页）。</p>
                </div>
              </>
            ) : (
              <>
                <h3 className="text-[14px] font-bold mb-3">{dialogMeta[dialog.kind]?.title}</h3>
                {dialogMeta[dialog.kind]?.fields.map(([key, label, ph]) => (
                  <label key={key} className="block text-[12px] text-[#444] mb-3">
                    {label}
                    {dialog.kind === 'md'
                      ? <textarea rows={10} value={dialog[key] || ''} onChange={e => setDialog(d => ({ ...d, [key]: e.target.value }))}
                          placeholder={ph} className="write-input mt-1.5 font-mono text-[12px] leading-relaxed" />
                      : <input value={dialog[key] || ''} onChange={e => setDialog(d => ({ ...d, [key]: e.target.value }))}
                          placeholder={ph} className="write-input mt-1.5" />}
                  </label>
                ))}
                {dialog.kind === 'video' && <p className="text-[11px] text-[#8590a6] -mt-1 mb-3">提示：出于安全策略，服务端不接受 iframe 嵌入，请使用 mp4 等直链。</p>}
                {dialog.kind === 'formula' && <p className="text-[11px] text-[#8590a6] -mt-1 mb-3">提示：公式以 LaTeX 源码块保存，不会被渲染引擎处理。</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setDialog(null)} className="px-4 py-1.5 text-[12.5px] text-[#646464]">取消</button>
                  <button type="button" onClick={submitDialog} className="px-4 py-1.5 rounded-md bg-[#0066ff] text-white text-[12.5px] font-semibold">插入</button>
                </div>
              </>
            )}
            <button type="button" onClick={() => setDialog(null)} className="absolute top-2 right-3 text-[#9a9a9a] hover:text-[#14121c] text-[18px] leading-none">×</button>
          </div>
        </div>
      )}
    </div>
  )
}
