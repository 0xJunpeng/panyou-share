import React, { useState } from 'react'
import { adminApi } from '../../api/admin'
import { errorMessage } from '../../api/client'
import { useStore } from '../../store'
import I from '../Icon'
import { Modal } from './ui'

const input = 'w-full mt-1.5 px-3 py-2.5 rounded-xl border-2 border-[#14121c] bg-white text-[13px] outline-none focus:bg-[#fffbe6]'
const btn = 'btn-hard px-4 py-2 text-[12.5px] font-bold'
const ghost = 'px-4 py-2 rounded-xl border-2 border-[#14121c] bg-white text-[12.5px] font-bold'

function isoLocal(v) {
  if (!v) return ''
  const d = new Date(v)
  return d.toLocaleString('zh-CN', { hour12: false })
}

export function VipGrantDialog({ user, onClose, onDone }) {
  const { showToast } = useStore()
  const [mode, setMode] = useState('grant')
  const [days, setDays] = useState(30)
  const [until, setUntil] = useState('')
  const [planSlug, setPlanSlug] = useState('month')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const modes = [
    ['grant', '按时长授予'], ['extend', '续期'], ['set_until', '指定到期日'],
    ['permanent', '永久'], ['revoke', '撤销'],
  ]
  const plans = [['month', 30, '月卡'], ['quarter', 90, '季卡'], ['year', 365, '年卡']]

  let preview = ''
  try {
    const now = new Date()
    const cur = user.vipUntil ? new Date(user.vipUntil) : null
    if (mode === 'grant') preview = isoLocal(new Date(now.getTime() + Number(days) * 86400000))
    else if (mode === 'extend') preview = isoLocal(new Date(Math.max(now.getTime(), cur ? cur.getTime() : now.getTime()) + Number(days) * 86400000))
    else if (mode === 'set_until') preview = until ? isoLocal(new Date(until)) : '请选择到期时间'
    else if (mode === 'permanent') preview = '永久有效（无到期时间）'
    else preview = '立即失效'
  } catch { preview = '—' }

  const submit = async () => {
    setErr('')
    if (!reason.trim()) { setErr('请填写授予原因（会写入审计）'); return }
    if ((mode === 'grant' || mode === 'extend') && Number(days) <= 0) { setErr('天数必须大于 0'); return }
    if (mode === 'set_until' && !until) { setErr('请选择到期时间'); return }
    setBusy(true)
    try {
      const payload = { mode, reason: reason.trim() }
      if (mode === 'grant' || mode === 'extend') { payload.days = Number(days); payload.planSlug = planSlug }
      if (mode === 'set_until') payload.until = new Date(until).toISOString()
      await adminApi.grantVip(user.id, payload)
      showToast('VIP 已更新，授予流水与审计已记录')
      onDone()
    } catch (e) { setErr(errorMessage(e)) } finally { setBusy(false) }
  }

  return (
    <Modal title={`VIP 管理 · ${user.nickname}`} onClose={onClose} wide>
      <div className="p-3 rounded-xl bg-[#fff9e6] border-2 border-[#14121c] text-[12px] leading-relaxed">
        <div><b>当前状态：</b>{user.vipPermanent ? '永久会员' : user.vipUntil ? `到期 ${isoLocal(user.vipUntil)}` : '非 VIP'}</div>
        <div className="mt-1"><b>操作后：</b><span className="text-[#5b3df5] font-bold">{preview}</span></div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {modes.map(([m, label]) => (
          <button key={m} onClick={() => setMode(m)}
            className={`px-3 py-1.5 rounded-lg border-2 border-[#14121c] text-[12px] font-bold ${mode === m ? 'bg-[#14121c] text-white' : 'bg-white'}`}>{label}</button>
        ))}
      </div>

      {(mode === 'grant' || mode === 'extend') && (
        <div className="mt-4">
          <label className="block text-[12.5px] font-bold">时长（天）
            <input type="number" min="1" value={days} onChange={e => setDays(e.target.value)} className={input} />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {plans.map(([slug, d, name]) => (
              <button key={slug} onClick={() => { setDays(d); setPlanSlug(slug) }}
                className="px-3 py-1.5 rounded-lg bg-[#e2dbff] border-2 border-[#14121c] text-[11.5px] font-bold">{name} · {d} 天</button>
            ))}
          </div>
        </div>
      )}
      {mode === 'set_until' && (
        <label className="block mt-4 text-[12.5px] font-bold">到期时间（必须晚于现在）
          <input type="datetime-local" value={until} onChange={e => setUntil(e.target.value)} className={input} />
        </label>
      )}
      <label className="block mt-4 text-[12.5px] font-bold">操作原因（必填，写入审计日志）
        <input value={reason} onChange={e => setReason(e.target.value)} placeholder="例如：活动补偿 / 用户购买年卡" className={input} maxLength={200} />
      </label>

      {err && <div className="mt-3 rounded-xl bg-[#ffd9da] border-2 border-[#ff5a5f] px-3 py-2 text-[12px] font-semibold text-[#c93136]">{err}</div>}
      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onClose} className={ghost}>取消</button>
        <button onClick={submit} disabled={busy} className={`${btn} bg-[#d6ff3f] disabled:opacity-60`}>{busy ? '提交中…' : '确认提交'}</button>
      </div>
    </Modal>
  )
}

export function UserActionDialog({ user, action, onClose, onDone }) {
  const { showToast } = useStore()
  const [reason, setReason] = useState('')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const cfg = {
    points: { title: '调整积分', label: '积分变动（可正可负）', type: 'number', placeholder: '例如 100 或 -30' },
    status: { title: '账号状态', label: '状态', type: 'select', options: [['ACTIVE', '正常'], ['SUSPENDED', '封禁']] },
    role: { title: '设置角色', label: '角色', type: 'select', options: [['USER', '普通用户'], ['MODERATOR', '审核员'], ['ADMIN', '管理员']] },
    profile: { title: '编辑资料', label: '昵称', type: 'text', placeholder: user.nickname },
  }[action]

  const submit = async () => {
    setErr('')
    if (!reason.trim()) { setErr('请填写变更原因'); return }
    if (value === '') { setErr('请填写变更内容'); return }
    setBusy(true)
    try {
      if (action === 'role') await adminApi.setRole(user.id, { role: value, reason })
      else if (action === 'points') await adminApi.updateUser(user.id, { pointsDelta: Number(value), reason })
      else if (action === 'status') await adminApi.updateUser(user.id, { status: value, reason })
      else await adminApi.updateUser(user.id, { nickname: value, reason })
      showToast('已保存，变更已写入审计日志')
      onDone()
    } catch (e) { setErr(errorMessage(e)) } finally { setBusy(false) }
  }

  return (
    <Modal title={`${cfg.title} · ${user.nickname}`} onClose={onClose}>
      <p className="text-[12px] text-[#14121c]/55">目标用户：{user.username}（{user.id.slice(0, 8)}…）</p>
      <label className="block mt-4 text-[12.5px] font-bold">{cfg.label}
        {cfg.type === 'select' ? (
          <select value={value} onChange={e => setValue(e.target.value)} className={input}>
            <option value="">请选择</option>
            {cfg.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        ) : (
          <input type={cfg.type} value={value} onChange={e => setValue(e.target.value)} placeholder={cfg.placeholder} className={input} />
        )}
      </label>
      <label className="block mt-4 text-[12.5px] font-bold">变更原因（必填）
        <input value={reason} onChange={e => setReason(e.target.value)} placeholder="例如：用户申诉补偿" className={input} maxLength={200} />
      </label>
      {err && <div className="mt-3 rounded-xl bg-[#ffd9da] border-2 border-[#ff5a5f] px-3 py-2 text-[12px] font-semibold text-[#c93136]">{err}</div>}
      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onClose} className={ghost}>取消</button>
        <button onClick={submit} disabled={busy} className={`${btn} bg-[#d6ff3f] disabled:opacity-60`}>{busy ? '提交中…' : '确认'}</button>
      </div>
    </Modal>
  )
}

export function ActionButtons({ items }) {
  return <div className="flex flex-wrap gap-1.5">{items.map((it, i) => (
    <button key={i} onClick={it.onClick} title={it.title}
      className={`px-2.5 py-1 rounded-lg border-2 border-[#14121c] text-[11px] font-bold whitespace-nowrap ${it.danger ? 'bg-[#ffd9da]' : it.primary ? 'bg-[#d6ff3f]' : 'bg-white'}`}>
      {it.icon && <I name={it.icon} className="mr-1" />}{it.label}
    </button>
  ))}</div>
}
