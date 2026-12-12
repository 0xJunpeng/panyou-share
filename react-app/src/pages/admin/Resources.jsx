import React, { useState, useEffect } from 'react'
import { adminApi } from '../../api/admin'
import { errorMessage } from '../../api/client'
import AdminTable from '../../components/admin/AdminTable'
import { StatusBadge, fmtTime, Modal } from '../../components/admin/ui'
import { ActionButtons } from '../../components/admin/dialogs'
import { useStore } from '../../store'
import { CAT_NAMES } from '../../data'
import I from '../../components/Icon'

const categories = Object.entries(CAT_NAMES).filter(([k]) => k !== 'all').map(([value, label]) => ({ value, label }))

export default function Resources() {
  const { showToast } = useStore()
  const [tick, setTick] = useState(0)
  const [edit, setEdit] = useState(null)
  const [review, setReview] = useState(null)
  const [needReview, setNeedReview] = useState(null) // null=加载中
  const reload = () => setTick(t => t + 1)

  useEffect(() => {
    adminApi.getSettings()
      .then(d => setNeedReview(!!d.resourceReviewRequired))
      .catch(() => setNeedReview(true))
  }, [])

  const toggleReview = async () => {
    const next = !needReview
    try {
      const d = await adminApi.updateSettings({ resourceReviewRequired: next })
      setNeedReview(!!d.resourceReviewRequired)
      showToast(next ? '已开启人工审核：新发布资源需审核后才展示' : '已开启免审核：新发布资源自动通过并上架')
    } catch (e) {
      showToast(errorMessage(e))
    }
  }

  const mutate = async (fn, msg) => {
    try { await fn(); showToast(msg); reload() } catch (e) { showToast(errorMessage(e)) }
  }

  const columns = [
    { key: 'title', label: '资源标题', primary: true, render: r => <span className="font-bold">{r.title}</span> },
    { key: 'cat', label: '分类', render: r => <span className="text-[11.5px] font-semibold">{CAT_NAMES[r.cat] || r.cat}</span> },
    { key: 'user', label: '发布者', render: r => <span className="text-[11.5px]">{r.user}</span> },
    { key: 'price', label: '定价', sort: 'price_desc', render: r => <span className="text-[11.5px] font-bold">{r.priceType === 'coin' ? `${r.price} 积分` : r.priceType === 'vip' ? 'VIP 专享' : '免积分'}</span> },
    { key: 'status', label: '状态', render: r => <div className="flex flex-col gap-1"><StatusBadge status={r.status} />{r.deletedAt && <span className="text-[10px] text-[#c93136] font-bold">已下架</span>}</div> },
    { key: 'createdAt', label: '发布时间', render: r => <span className="text-[11px] whitespace-nowrap">{fmtTime(r.createdAt).slice(0, 16)}</span> },
    { key: 'ops', label: '操作', stopClick: true, render: r => (
      <ActionButtons items={[
        { label: '编辑', onClick: () => setEdit(r) },
        ...(r.status === 'PENDING' ? [{ label: '审核', primary: true, onClick: () => setReview(r) }] : []),
        r.deletedAt
          ? { label: '恢复', onClick: () => mutate(() => adminApi.restoreResource(r.uuid), '资源已恢复') }
          : { label: '下架', danger: true, onClick: () => mutate(() => adminApi.deleteResource(r.uuid), '资源已下架（软删除）') },
        { label: '前台', onClick: () => window.open(`/resources/${r.id}`, '_blank') },
      ]} />
    ) },
  ]

  return (
    <>
      {/* 审核模式开关：免审核 = 发布后自动通过上架；人工审核 = 待管理员审核 */}
      {needReview !== null && (
        <div className="hard-card p-4 mb-4 flex items-center gap-4 flex-wrap">
          <div className="flex-1 min-w-[220px]">
            <h3 className="font-bold text-[14px] flex items-center gap-1.5">
              <I name={needReview ? 'ph:shield-check-fill' : 'ph:lightning-fill'} className={needReview ? 'text-[#5b3df5]' : 'text-[#e0a100]'} />
              {needReview ? '发布需人工审核' : '发布免审核（自动通过）'}
            </h3>
            <p className="text-[11.5px] text-[#14121c]/55 mt-1">
              {needReview
                ? '用户发布资源后进入待审核列表，审核通过才对外展示（推荐）'
                : '用户发布资源后立即上架，自动获得发布奖励积分；已存在的待审核资源仍需手动处理'}
            </p>
          </div>
          <button
            onClick={toggleReview}
            role="switch"
            aria-checked={!needReview}
            className={`relative w-12 h-7 rounded-full border-2 border-[#14121c] transition-colors shrink-0 ${needReview ? 'bg-[#14121c]/25' : 'bg-[#d6ff3f]'}`}
            title={needReview ? '切换为免审核' : '切换为需审核'}
          >
            <span className={`absolute top-[1px] w-[20px] h-[20px] rounded-full bg-white border-2 border-[#14121c] transition-all ${needReview ? 'left-[2px]' : 'left-[22px]'}`} />
          </button>
        </div>
      )}
      <AdminTable
        title="资源管理"
        subtitle="可检索全部资源（含已下架），支持审核、编辑提取码、下架与恢复"
        endpoint={adminApi.resources}
        refreshKey={tick}
        columns={columns}
        placeholder="搜索标题 / 简介"
        filters={[
          { key: 'category', label: '分类', options: categories },
          { key: 'status', label: '状态', options: [['PENDING', '待审核'], ['APPROVED', '已通过'], ['REJECTED', '已驳回']].map(([value, label]) => ({ value, label })) },
          { key: 'priceType', label: '定价', options: [['COIN', '积分'], ['VIP', 'VIP 专享'], ['FREE', '免积分']].map(([value, label]) => ({ value, label })) },
          { key: 'includeDeleted', label: '范围', options: [{ value: 'true', label: '含已下架' }] },
        ]}
        sorts={[
          { value: 'created_desc', label: '最新发布' }, { value: 'created_asc', label: '最早发布' },
          { value: 'price_desc', label: '积分最高' },
          { value: 'title_asc', label: '标题 A–Z' },
        ]}
      />
      {edit && <EditResourceDialog row={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload() }} />}
      {review && <ReviewDialog row={review} onClose={() => setReview(null)} onDone={() => { setReview(null); reload() }} />}
    </>
  )
}

const field = 'w-full mt-1.5 px-3 py-2.5 rounded-xl border-2 border-[#14121c] bg-white text-[13px] outline-none focus:bg-[#fffbe6]'

function EditResourceDialog({ row, onClose, onDone }) {
  const { showToast } = useStore()
  const [f, setF] = useState({
    title: row.title, description: row.desc, price: row.price,
    priceType: row.priceType, category: row.cat, extractCode: '', reason: '',
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const submit = async () => {
    if (!f.reason.trim()) { setErr('请填写变更原因'); return }
    setBusy(true)
    try {
      await adminApi.updateResource(row.uuid, {
        title: f.title, description: f.description, price: Number(f.price),
        priceType: f.priceType, category: f.category,
        extractCode: f.extractCode || undefined, reason: f.reason,
      })
      showToast('资源已更新，变更已写入审计'); onDone()
    } catch (e) { setErr(errorMessage(e)) } finally { setBusy(false) }
  }
  return (
    <Modal title="编辑资源" onClose={onClose} wide>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block text-[12.5px] font-bold sm:col-span-2">标题<input className={field} value={f.title} onChange={e => set('title', e.target.value)} /></label>
        <label className="block text-[12.5px] font-bold sm:col-span-2">简介<textarea rows={3} className={field} value={f.description} onChange={e => set('description', e.target.value)} /></label>
        <label className="block text-[12.5px] font-bold">积分价格<input type="number" min="0" className={field} value={f.price} onChange={e => set('price', e.target.value)} /></label>
        <label className="block text-[12.5px] font-bold">定价类型<select className={field} value={f.priceType} onChange={e => set('priceType', e.target.value)}>
          <option value="coin">积分兑换</option><option value="vip">VIP 专享</option><option value="free">免积分</option>
        </select></label>
        <label className="block text-[12.5px] font-bold">分类<select className={field} value={f.category} onChange={e => set('category', e.target.value)}>
          {categories.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select></label>
        <label className="block text-[12.5px] font-bold">重设提取码（留空不改）<input className={field} value={f.extractCode} onChange={e => set('extractCode', e.target.value)} placeholder="新的提取码，写入前会加密" /></label>
        <label className="block text-[12.5px] font-bold sm:col-span-2">变更原因（必填）<input className={field} value={f.reason} onChange={e => set('reason', e.target.value)} placeholder="例如：链接失效，更新提取码" /></label>
      </div>
      {err && <div className="mt-3 rounded-xl bg-[#ffd9da] border-2 border-[#ff5a5f] px-3 py-2 text-[12px] font-semibold text-[#c93136]">{err}</div>}
      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onClose} className="px-4 py-2 rounded-xl border-2 border-[#14121c] bg-white text-[12.5px] font-bold">取消</button>
        <button onClick={submit} disabled={busy} className="btn-hard bg-[#d6ff3f] px-4 py-2 text-[12.5px] font-bold disabled:opacity-60">{busy ? '保存中…' : '保存'}</button>
      </div>
    </Modal>
  )
}

function ReviewDialog({ row, onClose, onDone }) {
  const { showToast } = useStore()
  const [approve, setApprove] = useState(true)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const submit = async () => {
    if (!approve && !reason.trim()) { setErr('驳回需填写原因'); return }
    setBusy(true)
    try {
      await adminApi.reviewResource(row.uuid, { approve, reason: reason || undefined })
      showToast(approve ? '审核通过，作者已获得 +30 积分' : '已驳回'); onDone()
    } catch (e) { setErr(errorMessage(e)) } finally { setBusy(false) }
  }
  return (
    <Modal title="审核资源" onClose={onClose}>
      <p className="text-[12.5px] font-bold break-words">{row.title}</p>
      <p className="text-[11.5px] text-[#14121c]/55 mt-1">通过后资源对前台可见，并对作者发放 +30 积分（同一事务）。</p>
      <div className="mt-4 flex gap-2">
        {[[true, '通过'], [false, '驳回']].map(([v, l]) => (
          <button key={l} onClick={() => setApprove(v)} className={`px-3 py-2 rounded-xl border-2 border-[#14121c] text-[12px] font-bold ${approve === v ? 'bg-[#14121c] text-white' : 'bg-white'}`}>{l}</button>
        ))}
      </div>
      <label className="block mt-4 text-[12.5px] font-bold">审核说明<input className={field} value={reason} onChange={e => setReason(e.target.value)} placeholder={approve ? '可选' : '驳回原因（必填）'} /></label>
      {err && <div className="mt-3 rounded-xl bg-[#ffd9da] border-2 border-[#ff5a5f] px-3 py-2 text-[12px] font-semibold text-[#c93136]">{err}</div>}
      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onClose} className="px-4 py-2 rounded-xl border-2 border-[#14121c] bg-white text-[12.5px] font-bold">取消</button>
        <button onClick={submit} disabled={busy} className="btn-hard bg-[#d6ff3f] px-4 py-2 text-[12.5px] font-bold disabled:opacity-60">{busy ? '提交中…' : '确认'}</button>
      </div>
    </Modal>
  )
}
