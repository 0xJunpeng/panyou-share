import React, { useState } from 'react'
import { adminApi } from '../../api/admin'
import { errorMessage } from '../../api/client'
import AdminTable from '../../components/admin/AdminTable'
import { StatusBadge, fmtTime, Modal } from '../../components/admin/ui'
import { ActionButtons } from '../../components/admin/dialogs'
import { useStore } from '../../store'

export default function Reports() {
  const { showToast } = useStore()
  const [target, setTarget] = useState(null)
  const [action, setAction] = useState('resolve')
  const [refund, setRefund] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [tick, setTick] = useState(0)

  const open = (row, a) => { setTarget(row); setAction(a); setRefund(false); setReason(''); setErr('') }
  const submit = async () => {
    setBusy(true)
    try {
      await adminApi.resolveReport(target.id, { action, refund: action === 'resolve' ? refund : false, reason })
      showToast(action === 'resolve' ? '举报已处理' : '举报已忽略')
      setTarget(null)
      setTick(t => t + 1)
    } catch (e) { setErr(errorMessage(e)) } finally { setBusy(false) }
  }

  const columns = [
    { key: 'resourceTitle', label: '被举报资源', primary: true, render: r => <span className="font-bold">{r.resourceTitle}</span> },
    { key: 'reporterName', label: '举报人', render: r => r.reporterName },
    { key: 'reason', label: '举报原因', render: r => <span className="text-[11.5px]">{r.reason}</span> },
    { key: 'status', label: '状态', render: r => <StatusBadge status={r.status} /> },
    { key: 'createdAt', label: '时间', render: r => <span className="text-[11.5px] whitespace-nowrap">{fmtTime(r.createdAt)}</span> },
    { key: 'ops', label: '操作', stopClick: true, render: (r, reload) => (
      <ActionButtons items={r.status === 'OPEN' ? [
        { label: '处理', primary: true, onClick: () => open(r, 'resolve') },
        { label: '忽略', onClick: () => open(r, 'dismiss') },
      ] : [{ label: '已处理', onClick: () => showToast('该举报已处理') }]} />
    ) },
  ]

  return (
    <>
      <AdminTable
        title="举报处理"
        subtitle="核实资源失效可选择全额返还兑换积分，首个举报者额外 +10"
        endpoint={adminApi.reports}
        refreshKey={tick}
        columns={columns}
        placeholder="搜索举报原因 / 资源标题"
        filters={[{ key: 'status', label: '状态', options: [['OPEN', '待处理'], ['RESOLVED', '已处理'], ['DISMISSED', '已忽略']].map(([value, label]) => ({ value, label })) }]}
        sorts={[{ value: 'created_desc', label: '最新' }, { value: 'created_asc', label: '最早' }]}
      />
      {target && (
        <Modal title="处理举报" onClose={() => setTarget(null)}>
          <p className="text-[12.5px] leading-relaxed">
            资源：<b>{target.resourceTitle}</b><br />举报原因：{target.reason}
          </p>
          <div className="mt-4 flex gap-2">
            {[['resolve', '核实失效'], ['dismiss', '忽略举报']].map(([v, l]) => (
              <button key={v} onClick={() => setAction(v)} className={`px-3 py-2 rounded-xl border-2 border-[#14121c] text-[12px] font-bold ${action === v ? 'bg-[#14121c] text-white' : 'bg-white'}`}>{l}</button>
            ))}
          </div>
          {action === 'resolve' && (
            <label className="mt-4 flex items-center gap-2 text-[12.5px] font-bold">
              <input type="checkbox" checked={refund} onChange={e => setRefund(e.target.checked)} className="w-4 h-4" />
              全额返还该资源所有兑换积分（并奖励举报者 +10）
            </label>
          )}
          <label className="block mt-4 text-[12.5px] font-bold">处理说明
            <input value={reason} onChange={e => setReason(e.target.value)} placeholder="可选" className="w-full mt-1.5 px-3 py-2.5 rounded-xl border-2 border-[#14121c] bg-white text-[13px]" />
          </label>
          {err && <div className="mt-3 rounded-xl bg-[#ffd9da] border-2 border-[#ff5a5f] px-3 py-2 text-[12px] font-semibold text-[#c93136]">{err}</div>}
          <div className="mt-5 flex justify-end gap-2">
            <button onClick={() => setTarget(null)} className="px-4 py-2 rounded-xl border-2 border-[#14121c] bg-white text-[12.5px] font-bold">取消</button>
            <button onClick={submit} disabled={busy} className="btn-hard bg-[#d6ff3f] px-4 py-2 text-[12.5px] font-bold disabled:opacity-60">{busy ? '提交中…' : '确认处理'}</button>
          </div>
        </Modal>
      )}
    </>
  )
}
