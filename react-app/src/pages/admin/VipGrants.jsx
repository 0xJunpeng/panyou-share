import React, { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { adminApi } from '../../api/admin'
import { errorMessage } from '../../api/client'
import AdminTable from '../../components/admin/AdminTable'
import { fmtTime, Modal } from '../../components/admin/ui'
import { useStore } from '../../store'
import I from '../../components/Icon'

const actions = ['GRANT', 'EXTEND', 'SET_UNTIL', 'PERMANENT', 'REVOKE', 'EXPIRE'].map(v => ({ value: v, label: v }))

export default function VipGrants() {
  const { showToast } = useStore()
  const [sp, setSp] = useSearchParams()
  const [meta, setMeta] = useState(null)
  const [busy, setBusy] = useState(false)

  const setRange = (k, v) => {
    const n = new URLSearchParams(sp)
    if (v) n.set(k, new Date(v + 'T00:00:00Z').toISOString())
    else n.delete(k)
    n.set('page', '1')
    setSp(n, { replace: true })
  }

  const exportCsv = async () => {
    setBusy(true)
    try {
      const d = await adminApi.grants({ q: sp.get('q') || undefined, pageSize: 50 })
      const head = ['时间', '目标用户', '管理员', '操作', '天数', '变更前', '变更后', '原因']
      const rows = (d.items || []).map(x => [
        fmtTime(x.createdAt), x.userName, x.adminName, x.action, x.days ?? '',
        x.beforeUntil ? fmtTime(x.beforeUntil) : '', x.afterUntil ? fmtTime(x.afterUntil) : '', x.reason,
      ])
      const csv = [head, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
      const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
      const a = document.createElement('a'); a.href = url; a.download = 'vip-grants.csv'; a.click()
      URL.revokeObjectURL(url)
      showToast('已导出当前检索结果（最多 50 条）')
    } catch (e) { showToast(errorMessage(e)) } finally { setBusy(false) }
  }

  const columns = [
    { key: 'userName', label: '目标用户', primary: true, render: r => <span className="font-bold">{r.userName}</span> },
    { key: 'adminName', label: '操作管理员', render: r => r.adminName },
    { key: 'action', label: '操作', render: r => <span className="px-2 py-0.5 rounded-lg bg-[#e2dbff] border-2 border-[#14121c] text-[10.5px] font-bold">{r.action}</span> },
    { key: 'days', label: '天数', hideOnMobile: true, render: r => r.days ?? '—' },
    { key: 'beforeUntil', label: '变更前', hideOnMobile: true, render: r => r.beforeUntil ? fmtTime(r.beforeUntil) : '—' },
    { key: 'afterUntil', label: '变更后', render: r => r.afterUntil ? fmtTime(r.afterUntil) : (r.afterPerm ? '永久' : '无') },
    { key: 'reason', label: '原因', render: r => <span className="text-[11.5px]">{r.reason}</span> },
    { key: 'createdAt', label: '时间', render: r => <span className="text-[11.5px] whitespace-nowrap">{fmtTime(r.createdAt)}</span> },
    { key: 'ops', label: '详情', stopClick: true, render: r => (
      <button onClick={() => setMeta(r)} className="px-2 py-1 rounded-lg border-2 border-[#14121c] bg-white text-[11px] font-bold">查看</button>
    ) },
  ]

  return (
    <>
      <AdminTable
        title="VIP 授予流水"
        subtitle="每次授予 / 续期 / 撤销都会留痕，append-only 不可篡改"
        endpoint={adminApi.grants}
        columns={columns}
        placeholder="搜索原因 / 用户 / 管理员"
        filters={[{ key: 'action', label: '操作类型', options: actions }]}
        sorts={[{ value: 'created_desc', label: '最新操作' }, { value: 'created_asc', label: '最早操作' }]}
        extraToolbar={
          <>
            <div className="flex flex-wrap gap-2 items-center text-[11.5px] font-semibold">
              <span>日期区间</span>
              <input type="date" value={sp.get('from')?.slice(0, 10) || ''} onChange={e => setRange('from', e.target.value)}
                className="px-2 py-1.5 rounded-lg border-2 border-[#14121c] bg-white" />
              <span>至</span>
              <input type="date" value={sp.get('to')?.slice(0, 10) || ''} onChange={e => setRange('to', e.target.value)}
                className="px-2 py-1.5 rounded-lg border-2 border-[#14121c] bg-white" />
            </div>
            <button onClick={exportCsv} disabled={busy} className="px-3 py-2 rounded-xl border-2 border-[#14121c] bg-[#d6ff3f] text-[12px] font-bold disabled:opacity-60">
              <I name="ph:export-fill" className="mr-1" />导出 CSV
            </button>
          </>
        }
        onRowClick={r => setMeta(r)}
      />
      {meta && (
        <Modal title="授予记录详情" onClose={() => setMeta(null)}>
          <div className="space-y-2 text-[12.5px]">
            {[
              ['记录 ID', meta.id], ['目标用户', meta.userName], ['操作管理员', meta.adminName],
              ['操作', meta.action], ['套餐', meta.planSlug || '—'], ['天数', meta.days ?? '—'],
              ['变更前到期', meta.beforeUntil ? fmtTime(meta.beforeUntil) : '—'],
              ['变更后到期', meta.afterUntil ? fmtTime(meta.afterUntil) : '—'],
              ['变更前永久', String(meta.beforePerm ?? '—')], ['变更后永久', String(meta.afterPerm ?? '—')],
              ['原因', meta.reason], ['时间', fmtTime(meta.createdAt)],
            ].map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-[#14121c]/10 pb-1.5"><span className="text-[#14121c]/50 shrink-0">{k}</span><span className="font-semibold break-all text-right">{v}</span></div>)}
          </div>
        </Modal>
      )}
    </>
  )
}
