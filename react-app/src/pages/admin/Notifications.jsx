import React, { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store'
import { adminApi } from '../../api/admin'
import I from '../../components/Icon'
import { imageFileToDataUrl } from '../../image'

// 极简富文本工具栏：execCommand 兼容性好，无需引入重型编辑器依赖
const TOOLS = [
  { cmd: 'bold', label: 'B', cls: 'font-bold' },
  { cmd: 'italic', label: 'I', cls: 'italic' },
  { cmd: 'underline', label: 'U', cls: 'underline' },
  { cmd: 'insertUnorderedList', label: '• 列表', cls: '' },
  { cmd: 'insertOrderedList', label: '1. 列表', cls: '' },
]

export default function Notifications() {
  const { showToast } = useStore()
  const [items, setItems] = useState([])
  const [form, setForm] = useState({ title: '', body: '', pinned: false })
  const [editing, setEditing] = useState(null)
  const [busy, setBusy] = useState(false)
  const editorRef = useRef(null)
  const fileRef = useRef(null)

  const load = () => adminApi.notifications().then(setItems).catch(() => setItems([]))
  useEffect(() => { load() }, [])

  // 编辑时把 HTML 塞进 contenteditable
  useEffect(() => {
    if (editorRef.current) editorRef.current.innerHTML = form.body || ''
  }, [editing]) // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => {
    setForm({ title: '', body: '', pinned: false }); setEditing(null)
    if (editorRef.current) editorRef.current.innerHTML = ''
  }

  const exec = (cmd) => {
    editorRef.current?.focus()
    document.execCommand(cmd, false, null)
  }

  // 插入图片：浏览器端先缩放压缩再转 base64 插入（随通知 HTML 一起存库，后端做安全清洗）
  // 注意：base64 会让体积膨胀约 1/3，所以不再限制原图 500KB，而是压缩到目标体积
  const insertFile = async (file) => {
    if (!file) return
    if (!file.type.startsWith('image/')) { showToast('请选择图片文件'); return }
    if (file.size > 10 * 1024 * 1024) { showToast('图片请控制在 10 MB 以内'); return }
    try {
      showToast('图片处理中…')
      const dataUrl = await imageFileToDataUrl(file, { maxBytes: 300 * 1024 })
      editorRef.current?.focus()
      document.execCommand('insertImage', false, dataUrl)
      if (editorRef.current) setForm(f => ({ ...f, body: editorRef.current.innerHTML }))
    } catch (err) {
      showToast(err?.message || '图片插入失败')
    }
  }
  const insertImage = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    insertFile(file)
  }
  // 直接粘贴截图时同样走压缩，否则原图 data URL 会超过后端请求体上限
  const onPaste = (e) => {
    const items = Array.from(e.clipboardData?.items || [])
    const img = items.find(it => it.type.startsWith('image/'))
    if (!img) return
    e.preventDefault()
    insertFile(img.getAsFile())
  }

  const submit = async (e) => {
    e.preventDefault()
    const body = editorRef.current?.innerHTML || ''
    if (!form.title.trim() || !body.trim() || body === '<br>') { showToast('请填写标题和内容'); return }
    // 与后端上限（150 万字符）对齐，提前提示，避免只看到笼统的失败
    if (body.length > 1_400_000) { showToast('内容过大：请减少图片数量，截图会自动压缩，重试仍失败可换更小的图'); return }
    setBusy(true)
    try {
      const payload = { title: form.title.trim(), body, pinned: form.pinned }
      if (editing) { await adminApi.updateNotification(editing, payload); showToast('通知已更新') }
      else { await adminApi.createNotification(payload); showToast('通知已发布') }
      reset(); load()
    } catch (err) { showToast(err?.message || '操作失败') }
    finally { setBusy(false) }
  }

  const startEdit = (n) => {
    setEditing(n.id)
    setForm({ title: n.title, body: n.body, pinned: !!n.pinned })
    if (editorRef.current) editorRef.current.innerHTML = n.body || ''
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const del = async (n) => {
    if (!window.confirm(`确定删除通知「${n.title}」吗？`)) return
    try { await adminApi.deleteNotification(n.id); showToast('已删除'); load() }
    catch (err) { showToast(err?.message || '删除失败') }
  }

  const togglePin = async (n) => {
    try { await adminApi.updateNotification(n.id, { pinned: !n.pinned }); showToast(n.pinned ? '已取消置顶' : '已置顶'); load() }
    catch (err) { showToast(err?.message || '操作失败') }
  }

  const field = 'w-full border-2 border-[#14121c]/20 rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-[#5b3df5] bg-white'

  return (
    <div className="space-y-5">
      <div className="hard-card p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="display text-[20px] flex items-center gap-2"><I name="ph:megaphone-fill" className="text-[#5b3df5]" /> {editing ? '编辑通知' : '发布新通知'}</h2>
          {editing && <button onClick={reset} className="text-[12px] font-bold text-[#5b3df5] hover:underline">取消编辑</button>}
        </div>
        <form onSubmit={submit} className="space-y-3">
          <label className="block text-[12.5px] font-bold">标题
            <input className={field + ' mt-1.5'} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="例如：站点维护公告" maxLength={100} />
          </label>
          <div>
            <div className="text-[12.5px] font-bold mb-1.5">内容（富文本，可插入图片）</div>
            <div className="rounded-xl border-2 border-[#14121c]/20 overflow-hidden bg-white">
              <div className="flex flex-wrap items-center gap-1 p-2 border-b-2 border-[#14121c]/15 bg-[#faf9f5]">
                {TOOLS.map(t => (
                  <button key={t.cmd} type="button" onClick={() => exec(t.cmd)} title={t.cmd}
                    className={`px-2.5 py-1 rounded-lg border border-[#14121c]/20 bg-white text-[12px] font-bold hover:bg-[#d6ff3f] ${t.cls}`}>{t.label}</button>
                ))}
                <button type="button" onClick={() => fileRef.current?.click()}
                  className="px-2.5 py-1 rounded-lg border border-[#14121c]/20 bg-white text-[12px] font-bold hover:bg-[#d6ff3f] flex items-center gap-1">
                  <I name="ph:image-fill" /> 插入图片
                </button>
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={insertImage} />
                <span className="ml-auto text-[10.5px] text-[#14121c]/40">大图自动压缩，无需手动处理</span>
              </div>
              <div ref={editorRef} contentEditable
                suppressContentEditableWarning
                onInput={() => setForm(f => ({ ...f, body: editorRef.current?.innerHTML || '' }))}
                onPaste={onPaste}
                className="min-h-[140px] p-3.5 text-[13.5px] leading-relaxed outline-none notice-rich"
                data-placeholder="输入通知正文，可加粗、列表、插入图片…" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-[12.5px] font-bold cursor-pointer">
            <input type="checkbox" className="w-4 h-4 accent-[#5b3df5]" checked={form.pinned} onChange={e => setForm({ ...form, pinned: e.target.checked })} />
            <I name="ph:push-pin-fill" className="text-[#5b3df5]" /> 置顶显示
            <span className="text-[11px] font-normal text-[#14121c]/45">置顶通知在首页和消息列表最上方展示</span>
          </label>
          <button disabled={busy} className="btn-hard bg-[#d6ff3f] px-5 py-2.5 text-[13px] font-bold disabled:opacity-60">
            {busy ? '处理中…' : editing ? '保存修改' : '发布通知'}
          </button>
        </form>
      </div>

      <div className="hard-card p-5">
        <h2 className="display text-[20px] mb-4">已发布通知（{items.length}）</h2>
        {items.length === 0 ? (
          <p className="text-[13px] text-[#14121c]/45 py-8 text-center">还没有发布过通知</p>
        ) : (
          <div className="space-y-3">
            {items.map(n => (
              <div key={n.id} className={`rounded-xl border-2 p-4 ${n.pinned ? 'border-[#5b3df5] bg-[#faf9ff]' : 'border-[#14121c]/15'}`}>
                <div className="flex items-center gap-2 flex-wrap">
                  {n.pinned && <span className="px-2 py-0.5 rounded-full bg-[#e2dbff] text-[10.5px] font-bold flex items-center gap-1"><I name="ph:push-pin-fill" /> 置顶</span>}
                  <b className="text-[14px]">{n.title}</b>
                  <span className="ml-auto text-[11px] text-[#14121c]/40">{n.time}</span>
                </div>
                <div className="notice-rich text-[12.5px] text-[#14121c]/60 mt-2" dangerouslySetInnerHTML={{ __html: n.body }} />
                <div className="mt-3 flex gap-2 flex-wrap">
                  <button onClick={() => togglePin(n)} className="btn-hard bg-white px-3 py-1.5 text-[11.5px] font-bold">{n.pinned ? '取消置顶' : '设为置顶'}</button>
                  <a href={`/notifications/${n.id}`} target="_blank" rel="noreferrer" className="btn-hard bg-white px-3 py-1.5 text-[11.5px] font-bold">查看详情</a>
                  <button onClick={() => startEdit(n)} className="btn-hard bg-white px-3 py-1.5 text-[11.5px] font-bold">编辑</button>
                  <button onClick={() => del(n)} className="btn-hard bg-white px-3 py-1.5 text-[11.5px] font-bold hover:!bg-[#ff5a5f] hover:!text-white">删除</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
