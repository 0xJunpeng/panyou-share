import React, { useState } from 'react'
import { adminApi } from '../../api/admin'
import { publicApi } from '../../api/public'
import { errorMessage } from '../../api/client'
import AdminTable from '../../components/admin/AdminTable'
import { StatusBadge, fmtTime, Modal } from '../../components/admin/ui'
import { ActionButtons } from '../../components/admin/dialogs'
import { useStore } from '../../store'
import { CAT_NAMES } from '../../data'

const categories = Object.entries(CAT_NAMES).filter(([k]) => k !== 'all').map(([value, label]) => ({ value, label }))
const field = 'w-full mt-1.5 px-3 py-2.5 rounded-xl border-2 border-[#14121c] bg-white text-[13px] outline-none focus:bg-[#fffbe6]'

export default function Requests() {
  const { showToast } = useStore()
  const [tick, setTick] = useState(0)
  const [edit, setEdit] = useState(null)
  const [repliesFor, setRepliesFor] = useState(null)
  const reload = () => setTick(t => t + 1)

  const mutate = async (fn, msg) => {
    try { await fn(); showToast(msg); reload() } catch (e) { showToast(errorMessage(e)) }
  }

  const columns = [
    { key: 'title', label: '帖子标题', primary: true, render: r => <span className="font-bold">{r.title}</span> },
    { key: 'cat', label: '分类', render: r => <span className="text-[11.5px] font-semibold">{CAT_NAMES[r.cat] || r.cat}</span> },
    { key: 'user', label: '发帖人', render: r => <span className="text-[11.5px]">{r.user}</span> },
    { key: 'reward', label: '悬赏', sort: 'reward_desc', render: r => <span className="font-bold">{r.reward} 分</span> },
    { key: 'replies', label: '回答', render: r => r.replies },
    { key: 'status', label: '状态', render: r => <div className="flex flex-col gap-1"><StatusBadge status={r.status === '求片中' ? 'OPEN' : r.status === '已解决' ? 'SOLVED' : 'CLOSED'} />{r.deletedAt && <span className="text-[10px] text-[#c93136] font-bold">已删除</span>}</div> },
    { key: 'createdAt', label: '发布时间', render: r => <span className="text-[11px] whitespace-nowrap">{fmtTime(r.createdAt).slice(0, 16)}</span> },
    { key: 'ops', label: '操作', stopClick: true, render: r => (
      <ActionButtons items={[
        { label: '回答', onClick: () => setRepliesFor(r) },
        { label: '编辑', onClick: () => setEdit(r) },
        { label: '关闭', onClick: () => mutate(() => adminApi.closeRequest(r.uuid), '帖子已关闭') },
        r.deletedAt
          ? { label: '恢复', onClick: () => mutate(() => adminApi.restoreRequest(r.uuid), '帖子已恢复') }
          : { label: '删除', danger: true, onClick: () => mutate(() => adminApi.deleteRequest(r.uuid), '帖子已软删除') },
      ]} />
    ) },
  ]

  return (
    <>
      <AdminTable
        title="求资源帖子管理"
        subtitle="可检索全部帖子（含已删除），支持关闭、编辑、软删除与恢复，并查看 / 删除回答"
        endpoint={adminApi.requests}
        refreshKey={tick}
        columns={columns}
        placeholder="搜索标题 / 描述"
        filters={[
          { key: 'category', label: '分类', options: categories },
          { key: 'status', label: '状态', options: [['OPEN', '求片中'], ['SOLVED', '已解决'], ['CLOSED', '已关闭']].map(([value, label]) => ({ value, label })) },
          { key: 'includeDeleted', label: '范围', options: [{ value: 'true', label: '含已删除' }] },
        ]}
        sorts={[
          { value: 'created_desc', label: '最新' }, { value: 'created_asc', label: '最早' },
          { value: 'reward_desc', label: '悬赏最高' }, { value: 'title_asc', label: '标题 A–Z' },
        ]}
      />
      {edit && <EditDialog row={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload() }} />}
      {repliesFor && <RepliesDialog row={repliesFor} onClose={() => setRepliesFor(null)} onChanged={reload} />}
    </>
  )
}

function EditDialog({ row, onClose, onDone }) {
  const { showToast } = useStore()
  const [title, setTitle] = useState(row.title)
  const [description, setDescription] = useState(row.desc)
  const [status, setStatus] = useState(row.status === '求片中' ? 'OPEN' : row.status === '已解决' ? 'SOLVED' : 'CLOSED')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const submit = async () => {
    if (!reason.trim()) { setErr('请填写变更原因'); return }
    setBusy(true)
    try {
      await adminApi.updateRequest(row.uuid, { title, description, status, reason })
      showToast('帖子已更新'); onDone()
    } catch (e) { setErr(errorMessage(e)) } finally { setBusy(false) }
  }
  return (
    <Modal title="编辑帖子" onClose={onClose}>
      <label className="block text-[12.5px] font-bold">标题<input className={field} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label className="block mt-3 text-[12.5px] font-bold">描述<textarea rows={3} className={field} value={description} onChange={e => setDescription(e.target.value)} /></label>
      <label className="block mt-3 text-[12.5px] font-bold">状态<select className={field} value={status} onChange={e => setStatus(e.target.value)}>
        <option value="OPEN">求片中</option><option value="SOLVED">已解决</option><option value="CLOSED">已关闭</option>
      </select></label>
      <label className="block mt-3 text-[12.5px] font-bold">变更原因（必填）<input className={field} value={reason} onChange={e => setReason(e.target.value)} /></label>
      {err && <div className="mt-3 rounded-xl bg-[#ffd9da] border-2 border-[#ff5a5f] px-3 py-2 text-[12px] font-semibold text-[#c93136]">{err}</div>}
      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onClose} className="px-4 py-2 rounded-xl border-2 border-[#14121c] bg-white text-[12.5px] font-bold">取消</button>
        <button onClick={submit} disabled={busy} className="btn-hard bg-[#d6ff3f] px-4 py-2 text-[12.5px] font-bold disabled:opacity-60">{busy ? '保存中…' : '保存'}</button>
      </div>
    </Modal>
  )
}

function RepliesDialog({ row, onClose, onChanged }) {
  const { showToast } = useStore()
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const load = () => {
    setData(null)
    publicApi.request(row.id).then(setData).catch(e => setErr(errorMessage(e)))
  }
  React.useEffect(load, [row.id])
  const del = async (id) => {
    try { await adminApi.deleteReply(id); showToast('回答已删除'); load(); onChanged() } catch (e) { showToast(errorMessage(e)) }
  }
  return (
    <Modal title={`回答列表 · ${row.title}`} onClose={onClose} wide>
      {err && <div className="rounded-xl bg-[#ffd9da] border-2 border-[#ff5a5f] px-3 py-2 text-[12px] font-semibold text-[#c93136]">{err}</div>}
      {!data && !err && <div className="py-8 text-center text-[13px] text-[#14121c]/45">加载中…</div>}
      {data && (
        <div className="space-y-2">
          {data.replyList?.length === 0 && <div className="py-6 text-center text-[12.5px] text-[#14121c]/45">暂无回答</div>}
          {data.replyList?.map(x => (
            <div key={x.id} className="hard-card-sm p-3 bg-[#fff9e6]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[12px] font-bold">{x.authorName} {x.isAdopted && <span className="text-[#5b3df5]">· 已采纳</span>}</div>
                  <div className="text-[12px] mt-1 break-words">{x.body}</div>
                  <div className="text-[10.5px] text-[#14121c]/45 mt-1">{fmtTime(x.createdAt)} · {x.likes} 赞</div>
                </div>
                <button onClick={() => del(x.id)} className="shrink-0 px-2.5 py-1 rounded-lg border-2 border-[#14121c] bg-[#ffd9da] text-[11px] font-bold">删除</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}
