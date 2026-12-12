import React, { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { adminApi } from '../../api/admin'
import AdminTable from '../../components/admin/AdminTable'
import { fmtTime, Modal } from '../../components/admin/ui'
import I from '../../components/Icon'

const actionOptions = [
  'REDEEM_CODE', 'GRANT_VIP', 'REVIEW_RESOURCE', 'UPDATE_USER', 'SET_ROLE',
  'UPDATE_RESOURCE', 'DELETE_RESOURCE', 'RESTORE_RESOURCE', 'RESOLVE_REPORT',
  'REGISTER', 'LOGIN', 'CHANGE_PASSWORD', 'PUBLISH_RESOURCE', 'PUBLISH_REQUEST', 'CHECKIN',
].map(v => ({ value: v, label: v }))

export default function AuditLogs() {
  const [sp, setSp] = useSearchParams()
  const [meta, setMeta] = useState(null)
  const setRange = (k, v) => {
    const n = new URLSearchParams(sp)
    if (v) n.set(k, new Date(v + 'T00:00:00Z').toISOString())
    else n.delete(k)
    n.set('page', '1')
    setSp(n, { replace: true })
  }

  const columns = [
    { key: 'action', label: '操作', primary: true, render: r => <span className="font-bold text-[11.5px]">{r.action}</span> },
    { key: 'actorName', label: '操作人', render: r => r.actorName || '系统' },
    { key: 'targetType', label: '目标类型', render: r => r.targetType || '—' },
    { key: 'targetId', label: '目标 ID', hideOnMobile: true, render: r => <span className="text-[11px] font-mono">{r.targetId ? r.targetId.slice(0, 8) + '…' : '—'}</span> },
    { key: 'ip', label: 'IP', hideOnMobile: true, render: r => r.ip || '—' },
    { key: 'createdAt', label: '时间', render: r => <span className="text-[11.5px] whitespace-nowrap">{fmtTime(r.createdAt)}</span> },
    { key: 'ops', label: '详情', stopClick: true, render: r => (
      <button onClick={() => setMeta(r)} className="px-2 py-1 rounded-lg border-2 border-[#14121c] bg-white text-[11px] font-bold">展开</button>
    ) },
  ]

  return (
    <>
      <AdminTable
        title="审计日志"
        subtitle="兑换、审核、VIP 授予、用户变更、删除等操作全量留痕，只读不可篡改"
        endpoint={adminApi.auditLogs}
        columns={columns}
        placeholder="搜索操作名 / meta 内容"
        filters={[
          { key: 'action', label: '操作', options: actionOptions },
          { key: 'targetType', label: '目标类型', options: ['user', 'resource', 'request', 'report', 'reply', 'checkin'].map(v => ({ value: v, label: v })) },
        ]}
        sorts={[{ value: 'created_desc', label: '最新' }, { value: 'created_asc', label: '最早' }]}
        extraToolbar={
          <div className="flex flex-wrap gap-2 items-center text-[11.5px] font-semibold">
            <span><I name="ph:calendar-blank-fill" className="mr-1" />日期区间</span>
            <input type="date" value={sp.get('from')?.slice(0, 10) || ''} onChange={e => setRange('from', e.target.value)} className="px-2 py-1.5 rounded-lg border-2 border-[#14121c] bg-white" />
            <span>至</span>
            <input type="date" value={sp.get('to')?.slice(0, 10) || ''} onChange={e => setRange('to', e.target.value)} className="px-2 py-1.5 rounded-lg border-2 border-[#14121c] bg-white" />
          </div>
        }
        onRowClick={r => setMeta(r)}
      />
      {meta && (
        <Modal title="审计记录详情" onClose={() => setMeta(null)} wide>
          <div className="space-y-2 text-[12.5px]">
            {[['ID', meta.id], ['操作', meta.action], ['操作人', meta.actorName || '系统'], ['目标类型', meta.targetType || '—'], ['目标 ID', meta.targetId || '—'], ['IP', meta.ip || '—'], ['时间', fmtTime(meta.createdAt)]]
              .map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-[#14121c]/10 pb-1.5"><span className="text-[#14121c]/50 shrink-0">{k}</span><span className="font-semibold break-all text-right">{v}</span></div>)}
          </div>
          <h4 className="font-bold text-[12.5px] mt-4">meta</h4>
          <pre className="mt-1.5 p-3 rounded-xl bg-[#f8f7f2] border-2 border-[#14121c]/15 text-[11px] overflow-x-auto whitespace-pre-wrap break-all">{JSON.stringify(meta.meta ?? {}, null, 2)}</pre>
        </Modal>
      )}
    </>
  )
}
