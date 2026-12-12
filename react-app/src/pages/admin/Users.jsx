import React, { useEffect, useState } from 'react'
import { adminApi } from '../../api/admin'
import { errorMessage } from '../../api/client'
import AdminTable from '../../components/admin/AdminTable'
import { RoleBadge, StatusBadge, VipBadge, fmtTime, Modal } from '../../components/admin/ui'
import { ActionButtons, VipGrantDialog, UserActionDialog } from '../../components/admin/dialogs'
import { useStore } from '../../store'

export default function Users() {
  const { showToast, me } = useStore()
  const [vipUser, setVipUser] = useState(null)
  const [action, setAction] = useState(null)
  const [bulk, setBulk] = useState(null)
  const [detail, setDetail] = useState(null)
  const [detailData, setDetailData] = useState(null)
  const [tick, setTick] = useState(0)
  const reload = () => setTick(t => t + 1)

  const openDetail = async (row) => {
    setDetail(row)
    setDetailData(null)
    try { setDetailData(await adminApi.user(row.id)) } catch (e) { showToast(errorMessage(e)) }
  }

  const columns = [
    { key: 'nickname', label: '用户', primary: true, render: r => (
      <div className="flex items-center gap-2 min-w-0">
        <img src={r.avatar || '/assets/img/32b235986aec4be58b4c7f26ee63c9d4.jpg'} alt="" className="w-8 h-8 rounded-lg border-2 border-[#14121c] object-cover shrink-0" />
        <div className="min-w-0">
          <div className="font-bold truncate flex items-center gap-1.5">
            {r.nickname}
            {me?.id === r.id && <span className="px-1.5 py-0.5 rounded-full bg-[#d6ff3f] border border-[#14121c] text-[10px] font-bold shrink-0">我</span>}
          </div>
          <div className="text-[10.5px] text-[#14121c]/45 truncate">@{r.username}</div>
        </div>
      </div>
    ) },
    { key: 'role', label: '角色', render: r => <RoleBadge role={r.role} /> },
    { key: 'points', label: '积分 / 等级', sort: 'points_desc', render: r => <span className="font-bold">{r.points.toLocaleString()} <span className="text-[10.5px] text-[#14121c]/45">Lv.{r.level}</span></span> },
    { key: 'vip', label: 'VIP', sort: 'vip_until_asc', render: r => <div className="flex flex-col gap-1"><VipBadge row={r} />{r.vipUntil && <span className="text-[10px] text-[#14121c]/45">{fmtTime(r.vipUntil).slice(0, 16)}</span>}</div> },
    { key: 'status', label: '状态', render: r => <StatusBadge status={r.status} /> },
    { key: 'createdAt', label: '注册时间', sort: 'created_desc', render: r => <span className="text-[11.5px] whitespace-nowrap">{fmtTime(r.createdAt).slice(0, 16)}</span> },
    { key: 'ops', label: '操作', stopClick: true, render: (r, reload) => (
      <ActionButtons items={[
        { label: 'VIP', primary: true, icon: 'ph:crown-simple-fill', onClick: () => setVipUser(r) },
        { label: '改积分', onClick: () => setAction({ user: r, action: 'points' }) },
        { label: '资料', onClick: () => setAction({ user: r, action: 'profile' }) },
        { label: r.status === 'ACTIVE' ? '封禁' : '解封', danger: r.status === 'ACTIVE', onClick: () => setAction({ user: r, action: 'status' }) },
        { label: '角色', onClick: () => setAction({ user: r, action: 'role' }) },
      ]} />
    ) },
  ]

  const bulkVip = async (payload) => {
    try {
      const d = await adminApi.bulkVip({ userIds: bulk, ...payload })
      showToast(`批量授予完成：成功 ${d.ok} 条，失败 ${d.failed?.length || 0} 条`)
      setBulk(null)
      reload()
    } catch (e) { showToast(errorMessage(e)) }
  }

  return (
    <>
      <AdminTable
        title="用户管理"
        subtitle="支持关键词、角色、状态、VIP 状态检索；VIP 授予、积分调整与角色变更均写审计"
        endpoint={adminApi.users}
        columns={columns}
        placeholder="搜索用户名 / 昵称"
        filters={[
          { key: 'role', label: '角色', options: [['USER', '普通用户'], ['MODERATOR', '审核员'], ['ADMIN', '管理员']].map(([value, label]) => ({ value, label })) },
          { key: 'status', label: '状态', options: [['ACTIVE', '正常'], ['SUSPENDED', '封禁']].map(([value, label]) => ({ value, label })) },
          { key: 'vip', label: 'VIP', options: [['active', '有效'], ['expiring', '即将到期'], ['permanent', '永久'], ['expired', '已过期'], ['none', '无']].map(([value, label]) => ({ value, label })) },
        ]}
        sorts={[
          { value: 'created_desc', label: '最新注册' }, { value: 'created_asc', label: '最早注册' },
          { value: 'points_desc', label: '积分最高' }, { value: 'points_asc', label: '积分最低' },
          { value: 'vip_until_asc', label: 'VIP 最早到期' }, { value: 'username_asc', label: '用户名 A–Z' },
        ]}
        selectable
        refreshKey={tick}
        bulkActions={(ids) => (
          <button onClick={() => setBulk(ids)} className="px-3 py-2 rounded-xl border-2 border-[#14121c] bg-[#d6ff3f] text-[12px] font-bold">
            已选 {ids.length} 人 · 批量授予 VIP
          </button>
        )}
        onRowClick={openDetail}
      />

      {vipUser && <VipGrantDialog user={vipUser} onClose={() => setVipUser(null)} onDone={() => { setVipUser(null); reload(); showToast('VIP 已更新，授予流水与审计已记录') }} />}
      {action && <UserActionDialog user={action.user} action={action.action} onClose={() => setAction(null)} onDone={() => { setAction(null); reload(); showToast('变更已保存') }} />}

      {bulk && <BulkVipDialog count={bulk.length} onClose={() => setBulk(null)} onSubmit={bulkVip} />}

      {detail && (
        <Modal title={`用户详情 · ${detail.nickname}`} onClose={() => { setDetail(null); setDetailData(null) }} wide>
          {!detailData ? <div className="py-8 text-center text-[13px] text-[#14121c]/45">加载中…</div> : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[['积分', detailData.user.points], ['等级', 'Lv.' + detailData.user.level], ['资源', detailData.resourceCount], ['求助', detailData.requestCount]].map(([k, v]) => (
                  <div key={k} className="hard-card-sm p-3 bg-[#fff9e6]"><div className="display text-[20px]">{v}</div><div className="text-[11px] text-[#14121c]/50">{k}</div></div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 text-[12px]">
                <RoleBadge role={detailData.user.role} /><StatusBadge status={detailData.user.status} />
                <VipBadge row={{ vipPermanent: detailData.user.vipPermanent, vipUntil: detailData.user.vipUntil, vipActive: detailData.user.vipActive }} />
                <span className="text-[#14121c]/50">注册 {fmtTime(detailData.user.createdAt)}</span>
              </div>
              {detailData.user.role !== 'ADMIN' && (
                <UserPermissionsPanel userId={detail.id} onSaved={() => showToast('权限已保存并写入审计日志')} />
              )}
              {detailData.user.role === 'ADMIN' && (
                <div className="rounded-xl bg-[#e2dbff] border-2 border-[#14121c] px-3 py-2 text-[11.5px] text-[#14121c]/60">
                  管理员默认拥有全部功能权限，无需单独设置。
                </div>
              )}
              <div>
                <h4 className="font-bold text-[13px] mb-2">积分流水（最近 {detailData.ledger.length} 条）</h4>
                <div className="max-h-[180px] overflow-y-auto space-y-1">
                  {detailData.ledger.length === 0 && <div className="text-[12px] text-[#14121c]/45">暂无流水</div>}
                  {detailData.ledger.map(x => (
                    <div key={x.id} className="flex justify-between gap-2 text-[11.5px] border-b border-[#14121c]/10 pb-1">
                      <span className="truncate">{x.memo || x.reason}</span>
                      <span className={`font-bold whitespace-nowrap ${x.delta >= 0 ? 'text-[#c93136]' : 'text-[#0a84b0]'}`}>{x.delta >= 0 ? '+' : ''}{x.delta}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <h4 className="font-bold text-[13px] mb-2">VIP 授予记录（最近 {detailData.grants.length} 条）</h4>
                <div className="max-h-[160px] overflow-y-auto space-y-1">
                  {detailData.grants.length === 0 && <div className="text-[12px] text-[#14121c]/45">暂无授予记录</div>}
                  {detailData.grants.map(x => (
                    <div key={x.id} className="flex justify-between gap-2 text-[11.5px] border-b border-[#14121c]/10 pb-1">
                      <span className="truncate">{x.action} · {x.reason}</span>
                      <span className="whitespace-nowrap text-[#14121c]/50">{fmtTime(x.createdAt).slice(0, 16)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  )
}

// 细粒度功能权限面板：管理员在用户详情里直接开关
const PERM_ITEMS = [
  ['canPublish', '发布资源', 'ph:cloud-arrow-up-fill'],
  ['canRequest', '发布求助', 'ph:magnifying-glass-fill'],
  ['canComment', '评论 / 回复', 'ph:chat-circle-fill'],
  ['canRedeem', '兑换提取码', 'ph:key-fill'],
  ['canFavorite', '收藏资源', 'ph:heart-fill'],
  ['canMessage', '站内私信', 'ph:envelope-fill'],
]

function UserPermissionsPanel({ userId, onSaved }) {
  const { showToast } = useStore()
  const [perms, setPerms] = useState(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    let alive = true
    adminApi.getPermissions(userId)
      .then(p => { if (alive) setPerms(p) })
      .catch(() => { if (alive) setPerms(null) })
    return () => { alive = false }
  }, [userId])

  const save = async () => {
    if (!perms) return
    setSaving(true)
    try { await adminApi.setPermissions(userId, perms); onSaved?.() }
    catch (e) { showToast(errorMessage(e)) }
    finally { setSaving(false) }
  }

  return (
    <div className="rounded-xl border-2 border-[#5b3df5] bg-[#faf9ff] p-4">
      <div className="flex items-center gap-2 mb-3">
        <I name="ph:sliders-horizontal-fill" className="text-[#5b3df5] text-lg" />
        <h4 className="font-bold text-[13px]">功能权限（细粒度控制）</h4>
        <span className="ml-auto text-[10.5px] text-[#14121c]/45">关闭后该用户对应操作会被拒绝</span>
      </div>
      {!perms ? <p className="text-[12px] text-[#14121c]/45 py-3">加载中…</p> : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {PERM_ITEMS.map(([key, label, icon]) => (
              <label key={key} className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border-2 cursor-pointer ${perms[key] ? 'bg-white border-[#14121c]/15' : 'bg-[#f1f0ec] border-[#14121c]/30'}`}>
                <input type="checkbox" className="w-3.5 h-3.5 accent-[#5b3df5]" checked={!!perms[key]}
                  onChange={e => setPerms(p => ({ ...p, [key]: e.target.checked }))} />
                <I name={icon} className="text-[#5b3df5] text-sm" />
                <span className={`text-[11.5px] font-bold ${perms[key] ? '' : 'text-[#14121c]/40 line-through'}`}>{label}</span>
              </label>
            ))}
          </div>
          <div className="mt-3 flex justify-end">
            <button onClick={save} disabled={saving}
              className="btn-hard bg-[#d6ff3f] px-3.5 py-1.5 text-[11.5px] font-bold disabled:opacity-60">
              {saving ? '保存中…' : '保存权限'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function BulkVipDialog({ count, onClose, onSubmit }) {
  const [days, setDays] = useState(30)
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  const submit = () => {
    if (!reason.trim()) { setErr('请填写授予原因'); return }
    onSubmit({ mode: 'grant', days: Number(days), planSlug: 'month', reason: reason.trim() })
  }
  return (
    <Modal title={`批量授予 VIP · ${count} 人`} onClose={onClose}>
      <p className="text-[12px] text-[#14121c]/55">将为选中的每位用户各写一条授予流水与审计记录。</p>
      <label className="block mt-4 text-[12.5px] font-bold">时长（天）
        <input type="number" min="1" value={days} onChange={e => setDays(e.target.value)} className="w-full mt-1.5 px-3 py-2.5 rounded-xl border-2 border-[#14121c] bg-white text-[13px]" />
      </label>
      <label className="block mt-4 text-[12.5px] font-bold">授予原因（必填）
        <input value={reason} onChange={e => setReason(e.target.value)} placeholder="例如：周年活动统一赠送" className="w-full mt-1.5 px-3 py-2.5 rounded-xl border-2 border-[#14121c] bg-white text-[13px]" />
      </label>
      {err && <div className="mt-3 rounded-xl bg-[#ffd9da] border-2 border-[#ff5a5f] px-3 py-2 text-[12px] font-semibold text-[#c93136]">{err}</div>}
      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onClose} className="px-4 py-2 rounded-xl border-2 border-[#14121c] bg-white text-[12.5px] font-bold">取消</button>
        <button onClick={submit} className="btn-hard bg-[#d6ff3f] px-4 py-2 text-[12.5px] font-bold">确认授予</button>
      </div>
    </Modal>
  )
}
