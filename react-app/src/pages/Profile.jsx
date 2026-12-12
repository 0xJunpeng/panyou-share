import React, { useState, useEffect, useRef } from 'react'
import { Link, useSearchParams, useNavigate } from 'react-router-dom'
import { useStore } from '../store'
import { CAT_NAMES, CHECKIN_REWARDS } from '../data'
import { authApi, meApi } from '../api/public'
import { avatarFileToDataUrl } from '../image'
import I from '../components/Icon'
import VipBadge from '../components/VipBadge'

// 根据真实收藏 id 列表逐个拉取资源详情；接口失败或资源已下架的自动剔除
function useFavoriteItems(ids) {
  const { publicApi } = useStore()
  const [items, setItems] = useState([])
  const key = ids.join(',')
  useEffect(() => {
    let alive = true
    setItems([])
    if (!key) return
    Promise.all(key.split(',').slice(0, 12).map(id => publicApi?.resource?.(id).catch(() => null)))
      .then(list => { if (alive) setItems(list.filter(Boolean)) })
    return () => { alive = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return items
}

const TABS = [
  { id: 'overview', label: '概览', icon: 'ph:squares-four-fill' },
  { id: 'favorites', label: '我的收藏', icon: 'ph:heart-fill' },
  { id: 'resources', label: '我发布的资源', icon: 'ph:cloud-arrow-up-fill' },
  { id: 'checkin', label: '签到日历', icon: 'ph:calendar-check-fill' },
  { id: 'history', label: '积分明细', icon: 'ph:receipt-fill' },
  { id: 'requests', label: '我的求资源', icon: 'ph:magnifying-glass-fill' },
  { id: 'redeemed', label: '兑换记录', icon: 'ph:link-fill' },
  { id: 'settings', label: '账号设置', icon: 'ph:gear-six-fill' },
]

export default function Profile() {
  const { state, updateName, checkin, toggleFavorite, showToast, authed, me } = useStore()
  const [params, setParams] = useSearchParams()
  const initial = params.get('tab') || 'overview'
  const [tab, setTab] = useState(initial)
  const [editing, setEditing] = useState(false)
  const [nameInput, setNameInput] = useState(state.user.name)
  // 每分钟重算一次 VIP 状态，会员到期后个人中心的徽标也会自动消失
  const [, setTick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setTick(x => x + 1), 60_000)
    return () => clearInterval(t)
  }, [])

  const go = (id) => { setTab(id); setParams(id === 'overview' ? {} : { tab: id }) }
  const doneCount = state.checkinDays.filter(Boolean).length
  const nextIdx = state.checkinDays.indexOf(false)
  const vipNow = state.isVip && (!state.vipUntil || new Date(state.vipUntil).getTime() > Date.now())

  return (
    <>
      {/* 面包屑 */}
      <div className="mt-6 flex items-center gap-2 text-[12px] text-[#14121c]/45">
        <Link className="hover:text-[#5b3df5]" to="/">首页</Link><I name="ph:caret-right" />
        <span className="text-[#14121c]/70">个人中心</span>
      </div>

      {!authed && (
        <div className="mt-4 hard-card p-4 sm:p-5 bg-[#fff9e6] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="font-bold text-[14px]">当前为游客模式，仅可浏览</div>
            <div className="text-[12px] text-[#14121c]/55 mt-0.5">登录后即可签到、兑换提取码、收藏、发布资源并查看个人数据</div>
          </div>
          <div className="flex gap-2">
            <Link to="/login" className="btn-hard bg-[#d6ff3f] px-4 py-2 text-[12.5px] font-bold">登录</Link>
            <Link to="/login?mode=register" className="btn-hard bg-white px-4 py-2 text-[12.5px] font-bold">注册</Link>
          </div>
        </div>
      )}
      {me?.role === 'ADMIN' && (
        <Link to="/admin" className="mt-4 hard-card-sm p-3 bg-[#d6ff3f] flex items-center justify-between text-[13px] font-bold">
          <span className="flex items-center gap-2"><I name="ph:shield-check-fill" /> 站点管理员 · 进入管理后台</span>
          <I name="ph:arrow-right-bold" />
        </Link>
      )}

      {/* 资料卡 */}
      <section className="mt-4 hard-card p-7 relative overflow-hidden">
        <div className="absolute -right-10 -top-14 w-64 h-64 rounded-full bg-[#d6ff3f]/30" />
        <div className="absolute right-40 bottom-[-60px] w-40 h-40 rounded-[32px] bg-[#e2dbff]/50 rotate-12" />
        <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-6">
          <img alt="头像" className="w-20 h-20 sm:w-24 sm:h-24 rounded-[24px] border-[3px] border-[#14121c] object-cover shadow-[5px_5px_0_0_#14121c] shrink-0" src={state.user.avatar} />
          <div className="w-full sm:flex-1 sm:min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="display text-[32px] leading-tight">
                {editing ? (
                  <input autoFocus value={nameInput} onChange={e => setNameInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { updateName(nameInput.trim() || state.user.name); setEditing(false) } }}
                    onBlur={() => { updateName(nameInput.trim() || state.user.name); setEditing(false) }}
                    className="border-b-4 border-[#5b3df5] bg-transparent outline-none w-64" />
                ) : state.user.name}
              </h1>
              <button onClick={() => { setNameInput(state.user.name); setEditing(true) }} title="修改昵称" className="w-8 h-8 rounded-full border-2 border-[#14121c] bg-white grid place-items-center hover:bg-[#d6ff3f]">
                <I name="ph:pencil-fill" className="text-sm" />
              </button>
              <span className="px-2.5 py-1 rounded-full bg-[#14121c] text-white text-[11px] font-bold flex items-center gap-1"><I name="ph:star-fill" className="text-[#d6ff3f]" /> Lv.{state.user.level} {state.user.title}</span>
              {vipNow && <VipBadge size="lg" />}
            </div>
            <p className="text-[13px] text-[#14121c]/55 mt-1.5">
              {me
                ? `加入于 ${new Date(me.createdAt).toLocaleDateString('zh-CN')} · 累计发布 ${state.myResources.length} 个资源 · ${state.myRequests.length} 条求助`
                : '登录后可查看完整的个人资料与积分数据'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-[#fff3cd] border border-[#14121c]/15 text-[11.5px] font-semibold flex items-center gap-1"><I name="ph:medal-fill" className="text-[#e0a100]" /> 分享达人</span>
              <span className="px-2.5 py-1 rounded-lg bg-[#e2dbff] border border-[#14121c]/15 text-[11.5px] font-semibold flex items-center gap-1"><I name="ph:fire-fill" className="text-[#5b3df5]" /> 连续签到 {doneCount} 天</span>
              <span className="px-2.5 py-1 rounded-lg bg-[#ffd9da] border border-[#14121c]/15 text-[11.5px] font-semibold flex items-center gap-1"><I name="ph:heart-fill" className="text-[#ff5a5f]" /> {state.favorites.length} 个收藏</span>
            </div>
          </div>
          <div className="w-full sm:w-auto shrink-0 sm:text-right">
            <div className="text-[11px] tracking-[0.16em] text-[#14121c]/45 font-bold">AVAILABLE POINTS</div>
            <div className="display text-[48px] leading-none mt-1 flex items-center sm:justify-end gap-2"><I name="ph:coin-fill" className="text-[#ffb020] text-3xl" />{state.points.toLocaleString()}</div>
            <div className="text-[11.5px] text-[#14121c]/50 mt-1">约可兑换 {Math.floor(state.points / 30)} 个热门资源</div>
            <div className="mt-3 flex flex-wrap gap-2 sm:justify-end">
              <button onClick={() => go('history')} className="btn-hard bg-white px-4 py-2 text-[12px] font-bold">积分明细</button>
              <Link to="/publish" className="btn-hard bg-white px-4 py-2 text-[12px] font-bold flex items-center gap-1"><I name="ph:cloud-arrow-up-fill" /> 发布资源</Link>
              {!state.isVip && <Link to="/vip" className="btn-hard bg-[#d6ff3f] px-4 py-2 text-[12px] font-bold flex items-center gap-1"><I name="ph:crown-simple-fill" /> 开通 VIP</Link>}
            </div>
          </div>
        </div>
      </section>

      {/* 概览数据 */}
      <section className="mt-5 grid grid-cols-4 gap-5">
        {[
          { label: '本月获得积分', value: String(state.myStats?.monthPoints ?? 0), note: `较上月 ${state.myStats?.lastMonthPoints >= 0 ? '+' : ''}${(state.myStats?.monthPoints ?? 0) - (state.myStats?.lastMonthPoints ?? 0)}`, icon: 'ph:trend-up-fill', bg: '#eef7d0' },
          { label: '累计兑换资源', value: String(state.myStats?.totalRedeems ?? 0), note: `本月 ${state.myStats?.monthRedeems ?? 0} 个`, icon: 'ph:arrow-circle-down-fill', bg: '#c9f0ff' },
          { label: '我发布 / 贡献的资源', value: String(state.myResources.length), note: `${state.myResources.filter(r => r.status === '已通过').length} 个已通过审核`, icon: 'ph:cloud-arrow-up-fill', bg: '#e2dbff' },
          { label: '已兑换提取码', value: String(state.redeemed.length), note: '永久有效', icon: 'ph:link-fill', bg: '#ffd9da' },
        ].map(s => (
          <div key={s.label} className="hard-card p-5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[#14121c]/55">{s.label}</span>
              <div className="w-9 h-9 rounded-xl border-2 border-[#14121c] grid place-items-center" style={{ background: s.bg }}><I name={s.icon} className="text-base" /></div>
            </div>
            <div className="display text-[34px] leading-tight mt-2">{s.value}</div>
            <div className="text-[11.5px] text-[#14121c]/45 mt-1">{s.note}</div>
          </div>
        ))}
      </section>

      {/* 主体：侧栏 + 内容 */}
      <div className="mt-7 grid grid-cols-1 lg:grid-cols-[230px_1fr] gap-4 lg:gap-6 items-start">
        <aside className="lg:sticky lg:top-[92px]">
          <div className="hard-card p-3">
            <div className="hidden lg:block text-[10px] tracking-[0.16em] text-[#14121c]/45 font-bold px-3 py-2">MY ACCOUNT</div>
            <nav className="flex flex-wrap lg:flex-col lg:flex-nowrap gap-1.5 lg:gap-1 lg:overflow-visible">
              {TABS.map(t => (
                <button key={t.id} onClick={() => go(t.id)} className={`shrink-0 lg:w-full flex items-center gap-2 px-3 lg:px-3 py-2 lg:py-2.5 rounded-xl text-[12.5px] lg:text-[13px] font-semibold text-left transition-colors whitespace-nowrap ${tab === t.id ? 'bg-[#14121c] text-white' : 'text-[#14121c]/70 hover:bg-[#f1f0ec]'}`}>
                  <I name={t.icon} className="text-base" /> {t.label}
                  {t.id === 'favorites' && <span className={`ml-1 text-[10.5px] px-1.5 py-0.5 rounded-full ${tab === t.id ? 'bg-white/20' : 'bg-[#d6ff3f]'}`}>{state.favorites.length}</span>}
                  {t.id === 'history' && <span className={`ml-1 text-[10.5px] px-1.5 py-0.5 rounded-full ${tab === t.id ? 'bg-white/20' : 'bg-[#d6ff3f]'}`}>{state.history.length}</span>}
                </button>
              ))}
            </nav>
          </div>
          <div className="hidden lg:block hard-card p-4 mt-4 bg-[#e2dbff]">
            <div className="flex items-center gap-2 text-[#5b3df5] font-bold text-[13px]"><I name="ph:lightbulb-fill" /> 积分小贴士</div>
            <p className="text-[11.5px] text-[#14121c]/65 mt-2 leading-relaxed">每天签到最多 +30 分，分享资源 +30 分，回答求片被采纳 +40 分。攒够 30 分即可兑换一个热门资源。</p>
          </div>
        </aside>

        <section className="min-w-0">
          {tab === 'overview' && <Overview go={go} />}
          {tab === 'favorites' && <Favorites />}
          {tab === 'resources' && <MyResources />}
          {tab === 'checkin' && <CheckinCalendar />}
          {tab === 'history' && <History />}
          {tab === 'requests' && <MyRequests />}
          {tab === 'redeemed' && <Redeemed />}
          {tab === 'settings' && <AccountSettings />}
          <div className="lg:hidden hard-card p-4 mt-4 bg-[#e2dbff]">
            <div className="flex items-center gap-2 text-[#5b3df5] font-bold text-[13px]"><I name="ph:lightbulb-fill" /> 积分小贴士</div>
            <p className="text-[11.5px] text-[#14121c]/65 mt-2 leading-relaxed">每天签到最多 +30 分，分享资源 +30 分，回答求片被采纳 +40 分。攒够 30 分即可兑换一个热门资源。</p>
          </div>
        </section>
      </div>
    </>
  )
}

/* ---------- 概览 ---------- */
function Overview({ go }) {
  const { state, checkin } = useStore()
  const nextIdx = state.checkinDays.indexOf(false)
  const favs = useFavoriteItems(state.favorites).slice(0, 3)
  return (
    <div className="space-y-6">
      <div className="hard-card p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="text-[11px] tracking-[0.16em] text-[#14121c]/45 font-bold">QUICK CHECK-IN</div>
            <h2 className="display text-[22px] mt-1">今日签到</h2>
          </div>
          <span className="px-3 py-1.5 rounded-full bg-[#fff3cd] border-2 border-[#14121c] text-[12px] font-bold">今日 +{nextIdx === -1 ? 30 : CHECKIN_REWARDS[nextIdx]}</span>
        </div>
        <div className="flex gap-1 sm:gap-2">
          {state.checkinDays.map((d, i) => (
            <div key={i} className={`flex-1 min-w-0 rounded-xl border-2 py-2 sm:py-2.5 text-center ${d ? 'bg-[#d6ff3f] border-[#14121c]' : 'bg-[#f5f3ec] border-[#14121c]/20'}`}>
              <div className="text-[10.5px] text-[#14121c]/55">D{i + 1}</div>
              <div className="text-[16px] my-0.5">{d ? <I name="ph:check-circle-fill" /> : <I name="ph:circle-fill" className="text-[#14121c]/20" />}</div>
              <div className="text-[10.5px] font-bold">+{CHECKIN_REWARDS[i]}</div>
            </div>
          ))}
        </div>
        <button onClick={checkin} disabled={nextIdx === -1} className="btn-hard mt-4 w-full bg-[#d6ff3f] py-3 text-[13px] font-bold flex items-center justify-center gap-2">
          <I name="ph:calendar-check-fill" /> {nextIdx === -1 ? '本周已签满' : `一键签到 +${CHECKIN_REWARDS[nextIdx]}`}
        </button>
      </div>

      <div className="hard-card p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="display text-[21px]">最近收藏</h2>
          <button onClick={() => go('favorites')} className="text-[12.5px] font-bold text-[#5b3df5] hover:underline">查看全部 →</button>
        </div>
        <div className="grid grid-cols-3 gap-4">
          {favs.map(r => (
            <Link key={r.id} to={`/resources/${r.id}`} className="hard-card-sm overflow-hidden block hover:-translate-y-1 transition-transform">
              <div className="h-[100px] overflow-hidden"><img alt={r.title} className="w-full h-full object-cover" src={r.cover} /></div>
              <div className="p-3">
                <h3 className="font-bold text-[12.5px] line-clamp-1">{r.title}</h3>
                <div className="text-[11px] text-[#14121c]/50 mt-1 flex items-center gap-1"><I name="ph:star-fill" className="text-[#e0a100]" /> {r.rating} · {r.disk}</div>
              </div>
            </Link>
          ))}
          {favs.length === 0 && <p className="col-span-3 text-[13px] text-[#14121c]/50 py-6 text-center">还没有收藏，去资源库挑几个吧</p>}
        </div>
      </div>

      <div className="hard-card p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="display text-[21px]">最近积分</h2>
          <button onClick={() => go('history')} className="text-[12.5px] font-bold text-[#5b3df5] hover:underline">查看明细 →</button>
        </div>
        <div className="space-y-1">
          {state.history.slice(0, 4).map(h => (
            <div key={h.id} className="flex items-center justify-between py-2.5 border-b border-dashed border-[#14121c]/15 last:border-0">
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold truncate">{h.title}</div>
                <div className="text-[11px] text-[#14121c]/40 mt-0.5">{h.date}</div>
              </div>
              <span className={`text-[14px] font-black ml-3 ${h.points > 0 ? 'text-[#3b8f2e]' : 'text-[#ff5a5f]'}`}>{h.points > 0 ? '+' : ''}{h.points}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/* ---------- 我的收藏 ---------- */
function Favorites() {
  const { state, toggleFavorite } = useStore()
  const list = useFavoriteItems(state.favorites)
  return (
    <div className="hard-card p-6">
      <div className="flex items-center justify-between mb-5">
        <div><h2 className="display text-[22px]">我的收藏</h2><p className="text-[12px] text-[#14121c]/50 mt-1">共 {list.length} 个资源 · 收藏后可在资源库「只看收藏」中筛选</p></div>
        <Link to="/resources" className="btn-hard bg-[#d6ff3f] px-4 py-2 text-[12.5px] font-bold flex items-center gap-1"><I name="ph:plus-bold" /> 添加收藏</Link>
      </div>
      {list.length === 0 ? (
        <Empty icon="ph:heart-fill" title="还没有收藏任何资源" desc="去资源库逛逛，把你喜欢的资源收藏起来" link="/resources" linkText="去资源库" />
      ) : (
        <div className="grid grid-cols-3 gap-4">
          {list.map(r => (
            <div key={r.id} className="hard-card-sm overflow-hidden">
              <Link to={`/resources/${r.id}`} className="block h-[140px] overflow-hidden relative">
                <img alt={r.title} className="w-full h-full object-cover" src={r.cover} />
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-[#d6ff3f] border-2 border-[#14121c] text-[10px] font-bold">{CAT_NAMES[r.cat]}</span>
              </Link>
              <div className="p-3">
                <Link to={`/resources/${r.id}`} className="font-bold text-[13px] line-clamp-1 hover:text-[#5b3df5]">{r.title}</Link>
                <div className="text-[11.5px] text-[#14121c]/50 mt-1 flex items-center gap-1"><I name="ph:star-fill" className="text-[#e0a100]" /> {r.rating} · {r.disk}</div>
                <div className="mt-3 flex items-center gap-2">
                  <Link to={`/resources/${r.id}`} className="btn-hard flex-1 bg-[#d6ff3f] py-1.5 text-[11.5px] font-bold block text-center">查看资源</Link>
                  <button onClick={() => toggleFavorite(r.id)} title="取消收藏" className="w-8 h-8 rounded-full border-2 border-[#14121c] bg-white grid place-items-center"><I name="ph:heart-fill" className="text-[#ff5a5f] text-sm" /></button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------- 我发布的资源 ---------- */
// 审核状态角标样式
const RES_STATUS_STYLE = {
  '已通过': 'bg-[#eef7d0] border-2 border-[#14121c]',
  '审核中': 'bg-[#fff3cd] border-2 border-[#14121c]',
  '已驳回': 'bg-[#ffd9da] border-2 border-[#ff5a5f] text-[#c93136]',
}

function MyResources() {
  const { showToast, publicApi } = useStore()
  const [items, setItems] = useState(null)
  const [statsMap, setStatsMap] = useState({})
  const [deleting, setDeleting] = useState('')
  const load = () => {
    meApi.myResources()
      .then(async (list) => {
        setItems(list)
        // 逐条拉详情补点击量/兑换数（列表接口 /me/resources 不含统计字段）
        const pairs = await Promise.all((list || []).map(async r => {
          try { const d = await publicApi.resource(r.id); return [r.id, { views: d.views, redeems: d.redeems }] }
          catch { return [r.id, {}] }
        }))
        setStatsMap(Object.fromEntries(pairs))
      })
      .catch(() => setItems([]))
  }
  useEffect(() => { load() }, [])
  const del = async (r) => {
    if (!window.confirm(`确定删除「${r.title}」吗？删除后前台不再展示。`)) return
    setDeleting(r.id)
    try {
      await publicApi.deleteResource(r.id)
      showToast('资源已删除')
      load()
    } catch (err) {
      showToast(err?.message || '删除失败')
    } finally {
      setDeleting('')
    }
  }
  return (
    <div className="hard-card p-6">
      <div className="flex items-center justify-between mb-5">
        <div><h2 className="display text-[22px]">我发布 / 贡献的资源</h2><p className="text-[12px] text-[#14121c]/50 mt-1">同一部片多人上传会自动合并，贡献链接同样 +30 积分</p></div>
        <Link to="/publish" className="btn-hard bg-[#d6ff3f] px-4 py-2 text-[12.5px] font-bold flex items-center gap-1"><I name="ph:plus-bold" /> 分享资源</Link>
      </div>
      {items === null ? (
        <p className="text-[12.5px] text-[#14121c]/45 py-8 text-center">正在加载…</p>
      ) : items.length === 0 ? (
        <p className="text-[12.5px] text-[#14121c]/45 py-8 text-center">还没有发布过资源，点右上角「分享资源」发布第一条吧</p>
      ) : (
        <div className="space-y-3">
          {items.map(r => (
            <div key={r.id} className="flex items-center gap-4 p-3 rounded-2xl border-2 border-[#14121c]/15">
              <div className="w-16 h-20 rounded-xl border-2 border-[#14121c] object-cover shrink-0 bg-[#e2dbff] grid place-items-center">
                <I name="ph:cloud-fill" className="text-2xl text-[#5b3df5]" />
              </div>
              <div className="flex-1 min-w-0">
                <Link to={`/resources/${r.id}`} className="font-bold text-[13.5px] truncate block hover:text-[#5b3df5]">{r.title}</Link>
                <div className="text-[11.5px] text-[#14121c]/50 mt-1 flex items-center gap-3">
                  <span>{r.role || '我发布的'}</span><span>{CAT_NAMES[r.cat] || r.cat}</span><span>发布于 {r.date}</span><span className="flex items-center gap-1"><I name="ph:cursor-fill" /> 点击 {Number(statsMap[r.id]?.views || 0).toLocaleString()}</span><span className="flex items-center gap-1"><I name="ph:arrow-circle-down-fill" /> 兑换 {Number(statsMap[r.id]?.redeems || 0).toLocaleString()}</span>
                </div>
              </div>
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${RES_STATUS_STYLE[r.status] || RES_STATUS_STYLE['审核中']}`}>{r.status}</span>
              {/* 编辑：跳转发布页编辑模式；删除：软删除，作者本人或管理员 */}
              <Link to={`/publish?edit=${encodeURIComponent(r.id)}`} className="btn-hard bg-white px-3 py-1.5 text-[11.5px] font-bold shrink-0">编辑</Link>
              {(r.role !== '我贡献的') && (
                <button onClick={() => del(r)} disabled={deleting === r.id}
                  className="btn-hard bg-white px-3 py-1.5 text-[11.5px] font-bold shrink-0 hover:!bg-[#ff5a5f] hover:!text-white disabled:opacity-50">删除</button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------- 签到日历 ---------- */
function CheckinCalendar() {
  const { state, checkin } = useStore()
  const nextIdx = state.checkinDays.indexOf(false)
  const doneCount = state.checkinDays.filter(Boolean).length
  return (
    <div className="space-y-5">
      <div className="hard-card p-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] tracking-[0.16em] text-[#14121c]/45 font-bold">CHECK-IN CALENDAR</div>
            <h2 className="display text-[24px] mt-1">本周签到进度</h2>
          </div>
          <div className="text-center rounded-xl bg-[#d6ff3f] border-2 border-[#14121c] px-4 py-2">
            <div className="display text-[26px] leading-none">{doneCount}<span className="text-[14px]">/7</span></div>
            <div className="text-[10.5px] text-[#14121c]/60 mt-0.5">已签到天数</div>
          </div>
        </div>
        <div className="mt-6 flex gap-1 sm:gap-2">
          {state.checkinDays.map((d, i) => (
            <div key={i} className={`flex-1 min-w-0 rounded-2xl border-2 p-1.5 sm:p-3 text-center ${d ? 'bg-[#d6ff3f] border-[#14121c]' : i === nextIdx ? 'bg-white border-[#14121c] border-dashed' : 'bg-[#f5f3ec] border-[#14121c]/20'}`}>
              <div className="text-[11px] text-[#14121c]/55">第 {i + 1} 天</div>
              <div className="text-[22px] my-2">{d ? <I name="ph:check-circle-fill" /> : i === 6 ? <I name="ph:gift-fill" className="text-[#ff5a5f]" /> : <I name="ph:circle-fill" className="text-[#14121c]/20" />}</div>
              <div className="text-[12px] font-bold">+{CHECKIN_REWARDS[i]}</div>
            </div>
          ))}
        </div>
        <button onClick={checkin} disabled={nextIdx === -1} className="btn-hard mt-5 w-full bg-[#d6ff3f] py-3.5 text-[13.5px] font-bold flex items-center justify-center gap-2">
          <I name="ph:calendar-check-fill" /> {nextIdx === -1 ? '本周全勤 · 明日开启新周期' : `签到领 +${CHECKIN_REWARDS[nextIdx]} 积分`}
        </button>
      </div>
      <div className="hard-card p-6">
        <h2 className="display text-[20px] mb-4">签到规则</h2>
        <div className="grid grid-cols-2 gap-4">
          {[
            ['递增奖励', '连续签到每天奖励递增，从第 1 天的 +5 到第 7 天的 +30，第七天额外获得宝箱。'],
            ['断签重置', '断签一天后连续天数归零，已从签到获得的积分不会扣除。'],
            ['补签卡', '断签后 24 小时内可使用补签卡恢复连续天数，补签卡可在任务中心兑换。'],
            ['周末双倍', '每周六、周日签到积分翻倍，是快速攒分的好时机。'],
          ].map(([t, d]) => (
            <div key={t} className="rounded-xl border-2 border-[#14121c]/15 p-4">
              <div className="font-bold text-[13px] flex items-center gap-1.5"><I name="ph:star-fill" className="text-[#e0a100]" /> {t}</div>
              <p className="text-[11.5px] text-[#14121c]/60 mt-1.5 leading-relaxed">{d}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/* ---------- 积分明细 ---------- */
function History() {
  const { state } = useStore()
  const plus = state.history.filter(h => h.points > 0).reduce((a, b) => a + b.points, 0)
  const minus = state.history.filter(h => h.points < 0).reduce((a, b) => a + Math.abs(b.points), 0)
  return (
    <div className="hard-card p-6">
      <div className="flex items-center justify-between mb-5">
        <div><h2 className="display text-[22px]">积分明细</h2><p className="text-[12px] text-[#14121c]/50 mt-1">共 {state.history.length} 条记录 · 累计获得 +{plus} / 支出 -{minus}</p></div>
      </div>
      <div className="grid grid-cols-3 gap-4 mb-5">
        <div className="rounded-xl bg-[#eef7d0] border-2 border-[#14121c] p-4"><div className="text-[11.5px] text-[#14121c]/55">累计获得</div><div className="display text-[26px] text-[#3b8f2e]">+{plus}</div></div>
        <div className="rounded-xl bg-[#ffd9da] border-2 border-[#14121c] p-4"><div className="text-[11.5px] text-[#14121c]/55">累计支出</div><div className="display text-[26px] text-[#ff5a5f]">-{minus}</div></div>
        <div className="rounded-xl bg-[#fff3cd] border-2 border-[#14121c] p-4"><div className="text-[11.5px] text-[#14121c]/55">当前余额</div><div className="display text-[26px]">{state.points.toLocaleString()}</div></div>
      </div>
      <div className="space-y-1">
        {state.history.map(h => (
          <div key={h.id} className="flex items-center gap-3 py-3 border-b border-dashed border-[#14121c]/15 last:border-0">
            <div className={`w-9 h-9 rounded-xl border-2 border-[#14121c] grid place-items-center shrink-0 ${h.points > 0 ? 'bg-[#eef7d0]' : 'bg-[#ffd9da]'}`}>
              <I name={h.points > 0 ? 'ph:arrow-down-left-fill' : 'ph:arrow-up-right-fill'} className="text-base" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[12.5px] font-semibold truncate">{h.title}</div>
              <div className="text-[11px] text-[#14121c]/40 mt-0.5">{h.date}</div>
            </div>
            <span className={`text-[15px] font-black ${h.points > 0 ? 'text-[#3b8f2e]' : 'text-[#ff5a5f]'}`}>{h.points > 0 ? '+' : ''}{h.points}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------- 我的求资源 ---------- */
function MyRequests() {
  const { state } = useStore()
  return (
    <div className="hard-card p-6">
      <div className="flex items-center justify-between mb-5">
        <div><h2 className="display text-[22px]">我的求资源</h2><p className="text-[12px] text-[#14121c]/50 mt-1">共发布 {state.myRequests.length} 个求助帖</p></div>
        <Link to="/wanted" className="btn-hard bg-[#d6ff3f] px-4 py-2 text-[12.5px] font-bold flex items-center gap-1"><I name="ph:plus-bold" /> 发布求助</Link>
      </div>
      <div className="space-y-3">
        {state.myRequests.map(r => (
          <div key={r.id} className="flex items-center gap-4 p-4 rounded-2xl border-2 border-[#14121c]/15">
            <div className="w-11 h-11 rounded-xl bg-[#d6ff3f] border-2 border-[#14121c] grid place-items-center shrink-0"><I name="ph:magnifying-glass-fill" className="text-lg" /></div>
            <div className="flex-1 min-w-0">
              <div className="font-bold text-[13.5px] truncate">{r.title}</div>
              <div className="text-[11.5px] text-[#14121c]/50 mt-1 flex items-center gap-3 flex-wrap">
                <span>发布于 {r.date}</span><span className="flex items-center gap-1"><I name="ph:chat-fill" /> {r.replies} 条回复</span><span className="flex items-center gap-1 text-[#e0a100] font-bold"><I name="ph:coin-fill" /> 悬赏 {r.reward}</span>
              </div>
            </div>
            <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${r.status === '已解决' ? 'bg-[#d6ff3f] border-2 border-[#14121c]' : 'bg-[#ff5a5f] text-white'}`}>{r.status}</span>
            <Link to="/wanted" className="btn-hard bg-white px-3 py-1.5 text-[11.5px] font-bold shrink-0">查看</Link>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------- 兑换记录 ---------- */
function Redeemed() {
  const { state, showToast } = useStore()
  return (
    <div className="hard-card p-6">
      <div className="flex items-center justify-between mb-5">
        <div><h2 className="display text-[22px]">兑换记录</h2><p className="text-[12px] text-[#14121c]/50 mt-1">兑换后永久解锁，重复查看不再扣分</p></div>
        <Link to="/resources" className="btn-hard bg-[#d6ff3f] px-4 py-2 text-[12.5px] font-bold flex items-center gap-1"><I name="ph:plus-bold" /> 兑换新资源</Link>
      </div>
      {state.redeemed.length === 0 ? (
        <Empty icon="ph:link-fill" title="还没有兑换记录" desc="在资源详情页消耗积分即可解锁提取码" link="/resources" linkText="去资源库" />
      ) : (
        <div className="space-y-3">
          {state.redeemed.map(r => (
            <div key={r.id} className="flex items-center gap-4 p-4 rounded-2xl border-2 border-[#14121c]/15">
              <div className="w-11 h-11 rounded-xl bg-[#e2dbff] border-2 border-[#14121c] grid place-items-center shrink-0"><I name="ph:link-fill" className="text-lg text-[#5b3df5]" /></div>
              <div className="flex-1 min-w-0">
                <div className="font-bold text-[13.5px] truncate">{r.title}</div>
                <div className="text-[11.5px] text-[#14121c]/50 mt-1 flex items-center gap-3 flex-wrap"><span>{r.disk}</span><span>{r.date}</span><span className="text-[#e0a100] font-bold">{r.cost === 0 ? '免费' : `消耗 ${r.cost} 积分`}</span></div>
              </div>
              <div className="text-center shrink-0">
                <div className="text-[10px] text-[#14121c]/45">提取码</div>
                <div className="font-mono text-[16px] font-bold tracking-widest">{r.code}</div>
              </div>
              <button onClick={() => { navigator.clipboard?.writeText(r.code); showToast('提取码已复制：' + r.code) }} className="btn-hard bg-[#d6ff3f] px-3 py-1.5 text-[11.5px] font-bold shrink-0 flex items-center gap-1"><I name="ph:copy-fill" /> 复制</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------- 账号设置：编辑资料 / 修改密码 / 自助注销 ---------- */
const inputCls = 'w-full border-2 border-[#14121c]/20 rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-[#5b3df5] bg-white'

function AccountSettings() {
  const { state, me, authed, showToast, refreshMe, changePassword, logout } = useStore()
  const navigate = useNavigate()
  const [nickname, setNickname] = useState(me?.nickname || state.user.name || '')
  const [avatar, setAvatar] = useState(me?.avatar || state.user.avatar || '')
  const [savingProfile, setSavingProfile] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const avatarInputRef = useRef(null)
  const [pwd, setPwd] = useState({ old: '', next: '', confirm: '' })
  const [changing, setChanging] = useState(false)
  // 注销弹窗
  const [showDelete, setShowDelete] = useState(false)
  const [delStep, setDelStep] = useState(1)
  const [delCode, setDelCode] = useState('')
  const [delEmail, setDelEmail] = useState('')
  const [delBusy, setDelBusy] = useState(false)
  const [cooldown, setCooldown] = useState(0)

  // 用户资料异步加载完成后同步输入框
  useEffect(() => {
    if (me) {
      setNickname(me.nickname || '')
      setAvatar(me.avatar || '')
    }
  }, [me?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown(c => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const errMsg = (e) => e?.message || e?.error?.message || '操作失败，请稍后再试'

  const saveProfile = async () => {
    if (!nickname.trim()) { showToast('昵称不能为空'); return }
    setSavingProfile(true)
    try {
      // 头像走独立的上传接口，这里只提交昵称
      await meApi.update({ nickname: nickname.trim() })
      await refreshMe()
      showToast('资料已保存')
    } catch (e) { showToast(errMsg(e)) }
    finally { setSavingProfile(false) }
  }

  // 选本地图片 → canvas 中心裁方 + 压到 256×256 → POST /me/avatar
  const pickAvatar = () => avatarInputRef.current?.click()

  const onAvatarChange = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // 允许连续选同一张
    if (!file) return
    setUploadingAvatar(true)
    try {
      const dataUrl = await avatarFileToDataUrl(file)
      const me2 = await meApi.uploadAvatar(dataUrl)
      setAvatar(me2?.avatar || dataUrl)
      await refreshMe()
      showToast('头像已更新')
    } catch (err) { showToast(errMsg(err)) }
    finally { setUploadingAvatar(false) }
  }

  const resetAvatar = async () => {
    setUploadingAvatar(true)
    try {
      await meApi.removeAvatar()
      setAvatar('')
      await refreshMe()
      showToast('已恢复默认头像')
    } catch (e) { showToast(errMsg(e)) }
    finally { setUploadingAvatar(false) }
  }

  const doChangePwd = async () => {
    if (!pwd.old || !pwd.next) { showToast('请填写原密码和新密码'); return }
    if (pwd.next.length < 8) { showToast('新密码至少 8 位'); return }
    if (pwd.next !== pwd.confirm) { showToast('两次输入的新密码不一致'); return }
    setChanging(true)
    const r = await changePassword(pwd.old, pwd.next)
    setChanging(false)
    if (r?.ok) navigate('/login')
    else showToast(r?.error || '修改失败')
  }

  const sendDeleteCode = async () => {
    setDelBusy(true)
    try {
      const d = await authApi.deleteAccountSendCode()
      setDelEmail(d?.email || '你的绑定邮箱')
      setDelStep(2)
      setCooldown(60)
      showToast('验证码已发送，请查收邮箱')
    } catch (e) { showToast(errMsg(e)) }
    finally { setDelBusy(false) }
  }

  const confirmDelete = async () => {
    if (!/^\d{6}$/.test(delCode.trim())) { showToast('请输入 6 位邮箱验证码'); return }
    setDelBusy(true)
    try {
      await authApi.deleteAccount(delCode.trim())
      await logout()
      showToast('账号已注销，感谢曾经的使用')
      navigate('/')
    } catch (e) { showToast(errMsg(e)) }
    finally { setDelBusy(false) }
  }

  const closeDelete = () => {
    setShowDelete(false); setDelStep(1); setDelCode(''); setDelEmail(''); setCooldown(0)
  }

  if (!authed) {
    return (
      <div className="hard-card p-8 text-center">
        <I name="ph:lock-fill" className="text-4xl text-[#14121c]/25" />
        <h2 className="display text-[20px] mt-3">登录后管理账号</h2>
        <p className="text-[12.5px] text-[#14121c]/55 mt-1.5">编辑资料、修改密码、注销账号均需先登录</p>
        <Link to="/login" className="btn-hard inline-block bg-[#d6ff3f] px-5 py-2.5 text-[13px] font-bold mt-5">去登录</Link>
      </div>
    )
  }

  const isStaff = me?.role && me.role !== 'USER'
  const emailVerified = me?.emailVerified ?? me?.email_verified

  return (
    <div className="space-y-5">
      {/* 编辑资料 */}
      <div className="hard-card p-6">
        <h2 className="display text-[21px] flex items-center gap-2"><I name="ph:user-circle-fill" className="text-[#5b3df5]" /> 编辑资料</h2>
        <p className="text-[12px] text-[#14121c]/50 mt-1">修改你的昵称与头像，保存后立即在全站生效</p>
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-[108px_1fr] gap-5 items-start">
          <div className="flex flex-col items-center gap-2">
            <div className="w-[88px] h-[88px] rounded-2xl border-2 border-[#14121c] overflow-hidden bg-[#e2dbff] grid place-items-center shrink-0">
              {avatar ? <img alt="头像预览" className="w-full h-full object-cover" src={avatar} onError={e => { e.currentTarget.style.display = 'none' }} />
                : <I name="ph:user-fill" className="text-3xl text-[#5b3df5]" />}
            </div>
            <button type="button" onClick={pickAvatar} disabled={uploadingAvatar}
              className="w-[88px] text-[11px] font-bold text-[#14121c] bg-white border-2 border-[#14121c] rounded-full py-1 flex items-center justify-center gap-1 hover:bg-[#f2eeff] disabled:opacity-50">
              <I name="ph:upload-simple-bold" /> {uploadingAvatar ? '上传中' : '更换头像'}
            </button>
            <input ref={avatarInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden" onChange={onAvatarChange} />
          </div>
          <div className="space-y-3">
            <label className="block text-[12.5px] font-bold">昵称
              <input className={inputCls + ' mt-1.5'} value={nickname} maxLength={32}
                onChange={e => setNickname(e.target.value)} placeholder="1–32 字" />
            </label>
            <div className="rounded-xl border-2 border-dashed border-[#14121c]/20 bg-[#faf9ff] p-3">
              <div className="text-[11.5px] text-[#14121c]/60 leading-relaxed">
                <b className="text-[#14121c]/80">本地头像上传</b>：支持 JPG / PNG / WebP / GIF，8 MB 以内；
                浏览器会自动居中裁成正方形并压缩到 256×256 再上传，无需填写图片链接。
              </div>
              <div className="flex items-center gap-2 mt-2.5">
                <button type="button" onClick={pickAvatar} disabled={uploadingAvatar}
                  className="btn-hard bg-white px-3 py-1.5 text-[11.5px] font-bold flex items-center gap-1 disabled:opacity-50">
                  <I name="ph:image-square-fill" /> 选择本地图片
                </button>
                {avatar && (
                  <button type="button" onClick={resetAvatar} disabled={uploadingAvatar}
                    className="px-3 py-1.5 text-[11.5px] font-bold text-[#14121c]/55 hover:text-[#c93136] disabled:opacity-50">
                    恢复默认头像
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-start gap-2 text-[11.5px] text-[#14121c]/50 bg-[#f7f5ef] rounded-xl p-3">
              <I name="ph:envelope-fill" className="shrink-0 mt-0.5" />
              <span>登录邮箱：<b className="text-[#14121c]/75">{me?.email || '未绑定'}</b>
                {emailVerified ? <span className="ml-1.5 text-[#3f7d20] font-bold">已验证 ✓</span> : <span className="ml-1.5 text-[#c93136]">未验证</span>}
                <br />邮箱是账号安全凭据（登录与注销验证均使用它），暂不支持自助更换，如需变更请联系管理员。
              </span>
            </div>
            <button onClick={saveProfile} disabled={savingProfile}
              className="btn-hard bg-[#d6ff3f] px-5 py-2.5 text-[12.5px] font-bold disabled:opacity-50">
              {savingProfile ? '保存中…' : '保存资料'}
            </button>
          </div>
        </div>
      </div>

      {/* 修改密码 */}
      <div className="hard-card p-6">
        <h2 className="display text-[21px] flex items-center gap-2"><I name="ph:key-fill" className="text-[#5b3df5]" /> 修改密码</h2>
        <p className="text-[12px] text-[#14121c]/50 mt-1">修改成功后会退出登录，请用新密码重新登录</p>
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block text-[12.5px] font-bold">原密码
            <input type="password" autoComplete="current-password" className={inputCls + ' mt-1.5'} value={pwd.old}
              onChange={e => setPwd(p => ({ ...p, old: e.target.value }))} placeholder="当前密码" />
          </label>
          <label className="block text-[12.5px] font-bold">新密码
            <input type="password" autoComplete="new-password" className={inputCls + ' mt-1.5'} value={pwd.next}
              onChange={e => setPwd(p => ({ ...p, next: e.target.value }))} placeholder="至少 8 位" />
          </label>
          <label className="block text-[12.5px] font-bold">确认新密码
            <input type="password" autoComplete="new-password" className={inputCls + ' mt-1.5'} value={pwd.confirm}
              onChange={e => setPwd(p => ({ ...p, confirm: e.target.value }))} placeholder="再输入一次" />
          </label>
        </div>
        <button onClick={doChangePwd} disabled={changing}
          className="btn-hard mt-4 bg-[#14121c] text-white px-5 py-2.5 text-[12.5px] font-bold disabled:opacity-50">
          {changing ? '修改中…' : '修改密码'}
        </button>
      </div>

      {/* 危险操作：注销账号 */}
      <div className="hard-card p-6 border-[#ff5a5f]">
        <h2 className="display text-[21px] flex items-center gap-2 text-[#c93136]"><I name="ph:warning-fill" /> 注销账号</h2>
        <p className="text-[12.5px] text-[#14121c]/60 mt-1.5 leading-relaxed">
          注销后账号将被匿名化并永久无法登录，历史发布内容与评论会保留但不再显示你的身份，积分与 VIP 权益同时清零。此操作不可撤销。
        </p>
        {isStaff
          ? <p className="mt-3 text-[12px] font-bold text-[#c93136]">管理员 / 版主账号不支持自助注销，请先移交管理权限。</p>
          : <button onClick={() => setShowDelete(true)} className="btn-hard mt-4 bg-white text-[#c93136] px-5 py-2.5 text-[12.5px] font-bold">注销我的账号</button>}
      </div>

      {/* 注销确认弹窗 */}
      {showDelete && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-[#14121c]/60 p-4" onClick={closeDelete}>
          <div className="hard-card w-full max-w-[440px] p-6 bg-white" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <h3 className="display text-[22px] text-[#c93136]">{delStep === 1 ? '确认注销账号？' : '输入邮箱验证码'}</h3>
              <button onClick={closeDelete} className="w-8 h-8 rounded-full border-2 border-[#14121c] grid place-items-center hover:bg-[#ff5a5f] hover:text-white"><I name="ph:x-bold" /></button>
            </div>
            {delStep === 1 ? (
              <>
                <p className="text-[13px] text-[#14121c]/65 mt-3 leading-relaxed">
                  为保障账号安全，注销前需通过 <b>绑定邮箱</b> 收取验证码确认。当前邮箱：<b>{me?.email || '未绑定'}</b>
                  {!emailVerified && <span className="text-[#c93136] font-bold">（未验证，请先完成邮箱验证）</span>}
                </p>
                <p className="text-[12.5px] text-[#14121c]/50 mt-2 leading-relaxed">注销后：无法再次登录、积分与 VIP 清零、历史内容匿名化。此操作不可撤销。</p>
                <button onClick={sendDeleteCode} disabled={delBusy || !emailVerified}
                  className="btn-hard w-full mt-5 bg-[#ff5a5f] text-white py-3 text-[13px] font-bold disabled:opacity-50">
                  {delBusy ? '发送中…' : '发送注销验证码'}
                </button>
              </>
            ) : (
              <>
                <p className="text-[13px] text-[#14121c]/65 mt-3 leading-relaxed">
                  验证码已发送至 <b>{delEmail}</b>，请在 5 分钟内输入。邮件主题为「盘友圈邮箱验证码」，若未收到请检查垃圾邮件。
                </p>
                <input value={delCode} onChange={e => setDelCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode="numeric" maxLength={6} placeholder="6 位数字验证码"
                  className="w-full mt-4 border-2 border-[#14121c] rounded-xl px-4 py-3 text-center font-mono text-[20px] tracking-[0.5em] outline-none focus:border-[#5b3df5]" />
                <div className="mt-4 flex gap-2">
                  <button onClick={sendDeleteCode} disabled={delBusy || cooldown > 0}
                    className="btn-hard bg-white px-4 py-3 text-[12.5px] font-bold disabled:opacity-50">
                    {cooldown > 0 ? `${cooldown}s 后重发` : '重新发送'}
                  </button>
                  <button onClick={confirmDelete} disabled={delBusy || delCode.length !== 6}
                    className="btn-hard flex-1 bg-[#ff5a5f] text-white py-3 text-[13px] font-bold disabled:opacity-50">
                    {delBusy ? '处理中…' : '确认永久注销'}
                  </button>
                </div>
                <p className="text-[11px] text-[#14121c]/40 mt-3 text-center">点击「确认永久注销」即表示你已知悉该操作不可撤销</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function Empty({ icon, title, desc, link, linkText }) {
  return (
    <div className="text-center py-14">
      <div className="w-16 h-16 mx-auto rounded-2xl bg-[#fff3cd] border-2 border-[#14121c] grid place-items-center"><I name={icon} className="text-3xl" /></div>
      <h3 className="display text-[20px] mt-4">{title}</h3>
      <p className="text-[12.5px] text-[#14121c]/55 mt-2">{desc}</p>
      <Link to={link} className="btn-hard inline-block bg-[#d6ff3f] px-5 py-2.5 text-[13px] font-bold mt-5">{linkText}</Link>
    </div>
  )
}
