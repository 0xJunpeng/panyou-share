import React, { useEffect, useRef } from 'react'
import I from './Icon'
import { imageFileToDataUrl } from '../image'

// 极简富文本编辑器：contentEditable + execCommand，无需引入重型依赖。
// 用于管理员发布通知、软件资源资料简介（可插入图片）。
// 图片在浏览器端缩放压缩后以 base64 随 HTML 提交（见 src/image.js），后端统一做白名单清洗。
const TOOLS = [
  { cmd: 'bold', label: 'B', cls: 'font-bold', title: '加粗' },
  { cmd: 'italic', label: 'I', cls: 'italic', title: '斜体' },
  { cmd: 'underline', label: 'U', cls: 'underline', title: '下划线' },
  { cmd: 'insertUnorderedList', label: '• 列表', cls: '', title: '无序列表' },
  { cmd: 'insertOrderedList', label: '1. 列表', cls: '', title: '有序列表' },
  { cmd: 'removeFormat', label: '清格式', cls: '', title: '清除格式' },
]

export default function RichTextEditor({
  initialHtml = '',
  onChange,
  onToast,
  placeholder = '在这里输入内容…',
  minHeight = 160,
  maxImageKB = 300, // 压缩后的目标体积，不是原图上限
  writing = false, // 知乎式写作模式：无外框、工具栏轻量化、正文字号更大
}) {
  const editorRef = useRef(null)
  const fileRef = useRef(null)
  const onChangeRef = useRef(onChange)
  const toastRef = useRef(onToast)
  onChangeRef.current = onChange
  toastRef.current = onToast

  // 外部种子变化（如编辑已有内容）时才写入，避免用户输入过程中光标跳动
  useEffect(() => {
    const el = editorRef.current
    if (el && el.innerHTML !== initialHtml) el.innerHTML = initialHtml || ''
  }, [initialHtml])

  const emit = () => onChangeRef.current?.(editorRef.current?.innerHTML || '')

  const exec = (cmd) => {
    editorRef.current?.focus()
    document.execCommand(cmd, false, null)
    emit()
  }

  const insertFile = async (file) => {
    if (!file) return
    if (!file.type.startsWith('image/')) { toastRef.current?.('请选择图片文件'); return }
    // 原图允许较大（手机照片常见 2–8 MB），这里自动缩放压缩到目标体积
    if (file.size > 10 * 1024 * 1024) { toastRef.current?.('图片请控制在 10 MB 以内'); return }
    try {
      toastRef.current?.('图片处理中…')
      const dataUrl = await imageFileToDataUrl(file, { maxBytes: maxImageKB * 1024 })
      const el = editorRef.current
      el?.focus()
      document.execCommand('insertImage', false, dataUrl)
      emit()
    } catch (err) {
      toastRef.current?.(err?.message || '图片插入失败')
    }
  }
  const insertImage = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    insertFile(file)
  }
  // 粘贴截图也先压缩，避免超大 data URL 导致提交失败
  const onPaste = (e) => {
    const items = Array.from(e.clipboardData?.items || [])
    const img = items.find(it => it.type.startsWith('image/'))
    if (!img) return
    e.preventDefault()
    insertFile(img.getAsFile())
  }

  const btnCls = writing
    ? 'h-8 min-w-8 px-2 rounded-md text-[12.5px] text-[#646464] hover:bg-[#f2f2f2] hover:text-[#14121c]'
    : `min-w-[30px] h-[30px] px-2 rounded-lg border-2 border-[#14121c] bg-white text-[12px] hover:bg-[#d6ff3f]`
  const imgBtnCls = writing
    ? 'h-8 px-2.5 rounded-md text-[12.5px] text-[#646464] hover:bg-[#f2f2f2] hover:text-[#14121c] flex items-center gap-1'
    : 'h-[30px] px-2.5 rounded-lg border-2 border-[#14121c] bg-[#e2dbff] text-[12px] font-bold flex items-center gap-1 hover:bg-[#d6ff3f]'

  return (
    <div className={writing ? 'rich-editor bg-white' : 'rich-editor border-2 border-[#14121c] rounded-xl overflow-hidden bg-white'}>
      <div className={writing
        ? 'sticky top-0 z-10 flex flex-wrap items-center gap-0.5 py-2 border-b border-[#14121c]/8 bg-white'
        : 'flex flex-wrap items-center gap-1 p-2 border-b-2 border-[#14121c] bg-[#f7f5ef]'}>
        {TOOLS.map(t => (
          <button key={t.cmd} type="button" title={t.title} onClick={() => exec(t.cmd)}
            className={`${btnCls} ${t.cls}`}>
            {t.label}
          </button>
        ))}
        <button type="button" title="插入图片" onClick={() => fileRef.current?.click()}
          className={imgBtnCls}>
          <I name="ph:image-fill" /> 插图
        </button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={insertImage} />
        <span className={writing
          ? 'ml-auto text-[11px] text-[#14121c]/35 pr-1'
          : 'ml-auto text-[10.5px] text-[#14121c]/40 pr-1'}>图片 ≤ {maxImageKB} KB</span>
      </div>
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
    </div>
  )
}
