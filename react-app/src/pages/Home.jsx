import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../store'
import { CATEGORIES } from '../data'
import { publicApi } from '../api/public'
import I from '../components/Icon'

const REC_TABS = ['最新上架', '点击最多', '积分最低']

// 资源说明在软件分类下是富文本（含插图），列表卡片只展示纯文本摘要
const stripTags = (s) => String(s || '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ').trim()

function MiniCheckin() {
  const { state, checkin } = useStore()
  const doneCount = state.checkinDays.filter(Boolean).length
  const nextIdx = state.checkinDays.indexOf(false)
  const rewards = [5, 8, 10, 15, 20, 25, 30]
  return (
    <div className="hard-card p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-start justify-between">
          <div>
            <div className="text-[11px] tracking-[0.16em] text-[#14121c]/45 font-bold">DAILY CHECK-IN</div>
            <h2 className="display text-[24px] mt-1">今天签到了吗？</h2>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-[#ff5a5f] border-2 border-[#14121c] grid place-items-center">
            <I name="ph:calendar-check-fill" className="text-white text-2xl" />
          </div>
        </div>
        <div className="mt-5 flex gap-1 sm:gap-1.5">
          {state.checkinDays.map((done, i) => (
            <div key={i} className={`flex-1 min-w-0 rounded-lg border-2 py-1.5 text-center ${done ? 'border-[#14121c] bg-[#d6ff3f] text-[#14121c]' : 'border-[#14121c]/25 bg-white text-[#14121c]/35'}`}>
              <div className="text-[10px] leading-none">D{i + 1}</div>
              <div className="text-[10.5px] font-bold mt-0.5 leading-none">{done ? '✓' : '+' + rewards[i]}</div>
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between text-[12px]">
          <span className="text-[#14121c]/55">已连续签到 <b className="text-[#14121c]">{doneCount}</b> 天</span>
          <span className="text-[#ff5a5f] font-semibold">{nextIdx === -1 ? '本周全勤 +30' : `今天可得 +${rewards[nextIdx]} 积分`}</span>
        </div>
      </div>
      <div className="mt-5">
        <button className="btn-hard w-full bg-[#d6ff3f] py-3.5 text-[14px] font-bold flex items-center justify-center gap-2"
          onClick={checkin} disabled={nextIdx === -1}>
          <I name="ph:check-circle-fill" className="text-lg" />
          {nextIdx === -1 ? '本周已签满 · 明日再来' : `一键签到 +${rewards[nextIdx]}`}
        </button>
        <div className="mt-3 flex items-center justify-center gap-3 text-[12px] text-[#14121c]/55">
          <Link className="hover:text-[#5b3df5] underline underline-offset-2" to="/profile?tab=history">积分明细</Link>
          <span>·</span>
          <Link className="hover:text-[#5b3df5] underline underline-offset-2" to="/tasks">做任务再赚 200</Link>
        </div>
      </div>
    </div>
  )
}

function ResourceCard({ r }) {
  return (
    <Link className="hard-card overflow-hidden block hover:-translate-y-1 transition-transform" to={`/resources/${r.id}`}>
      <div className="relative h-[172px] border-b-2 border-[#14121c] overflow-hidden bg-[#5b3df5]">
        <img alt={r.title} className="w-full h-full object-cover" src={r.cover} />
        {r.badges?.[0] && <span className="absolute top-3 left-3 px-2 py-1 rounded-full bg-[#d6ff3f] border-2 border-[#14121c] text-[11px] font-bold">{r.badges[0]}</span>}
        {r.tag && <span className="absolute top-3 right-3 px-2 py-1 rounded-full bg-[#14121c] text-white text-[11px] font-bold">{r.tag}</span>}
      </div>
      <div className="p-4">
        <h3 className="font-bold text-[15.5px] leading-snug line-clamp-1">{r.title}</h3>
        <p className="text-[12px] text-[#14121c]/50 mt-1.5 line-clamp-1">{stripTags(r.desc)}</p>
        <div className="mt-3 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 text-[11px] sm:text-[12px] text-[#14121c]/60 whitespace-nowrap shrink-0">
            <I name="ph:cloud-fill" className="text-[#0a84b0] shrink-0" /> {r.disk}
          </div>
          <div className={`flex items-center gap-0.5 px-1.5 sm:px-2 py-1 rounded-full border border-[#14121c]/20 text-[10.5px] sm:text-[11.5px] font-bold whitespace-nowrap shrink-0 ${r.priceType === 'vip' ? 'bg-[#d6ff3f]' : r.priceType === 'free' ? 'bg-[#d6ff3f]' : 'bg-[#fff3cd] text-[#a06a00]'}`}>
            <I name={r.priceType === 'vip' ? 'ph:crown-simple-fill' : r.priceType === 'free' ? 'ph:gift-fill' : 'ph:coin-fill'} className="shrink-0" />
            {r.priceType === 'vip' ? 'VIP 免费' : r.priceType === 'free' ? '免积分' : `${r.price} 积分`}
          </div>
        </div>
      </div>
    </Link>
  )
}

export default function Home() {
  const { state, checkin, publicApi, me, authed } = useStore()
  const [recTab, setRecTab] = useState(0)
  // 全部为后端真实数据：库空就显示空态，不再用演示数据兜底
  const [cats, setCats] = useState(CATEGORIES)
  const [resList, setResList] = useState([])
  const [reqList, setReqList] = useState([])
  const [siteLinks, setSiteLinks] = useState([])
  const [leaders, setLeaders] = useState([])
  const [stats, setStats] = useState(null)
  // 排行：热搜词 + 资源点击榜（period = day | month）
  const [rankPeriod, setRankPeriod] = useState('day')
  const [hotKeywords, setHotKeywords] = useState([])
  const [hotResources, setHotResources] = useState([])
  // VIP 最低月价：来自后端套餐，不写死
  const [vipMinPrice, setVipMinPrice] = useState(null)
  // 管理员发布的站务通知（公开接口，首页展示）
  const [notices, setNotices] = useState([])
  // 通知条数较多时默认只平铺 2 条，其余折叠，避免首页被公告挤满
  const [noticeExpanded, setNoticeExpanded] = useState(false)

  useEffect(() => {
    let alive = true
    const toCount = (cs) => CATEGORIES.map(c => c.id === 'all'
      ? c
      : { ...c, count: (cs.find(x => x.slug === c.id)?.count ?? 0).toLocaleString() })
    publicApi.categories()
      .then(cs => { if (alive && cs.length) setCats(toCount(cs)) }).catch(() => {})
    publicApi.resources({ pageSize: 12 })
      .then(d => { if (alive) setResList(d.items || []) }).catch(() => {})
    publicApi.requests({ pageSize: 6 })
      .then(d => { if (alive) { const items = Array.isArray(d) ? d : (d.items || []); setReqList(items) } }).catch(() => {})
    publicApi.links({ pageSize: 6, sort: 'clicks_desc' })
      .then(d => { if (alive) setSiteLinks(d?.items || []) }).catch(() => {})
    publicApi.leaderboard()
      .then(d => { if (alive) setLeaders(d || []) }).catch(() => {})
    publicApi.stats()
      .then(d => { if (alive && d) setStats(d) }).catch(() => {})
    publicApi.plans()
      .then(list => {
        if (!alive) return
        const active = (list || []).filter(p => p.active !== false && p.price > 0)
        if (active.length) {
          // 换算成月均价取最低（季 21/3=7，年 60/12=5，月 8）
          const mins = active.map(p => p.price / (p.days ? p.days / 30 : 1))
          setVipMinPrice(Math.round(Math.min(...mins)))
        }
      }).catch(() => {})
    return () => { alive = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // 通知：登录用户走带已读状态的接口，只把「未读」摆在首页；游客看公开列表
  useEffect(() => {
    let alive = true
    const req = authed ? publicApi.notifications() : publicApi.publicNotifications()
    req.then(list => { if (alive) setNotices(Array.isArray(list) ? list : []) }).catch(() => {})
    return () => { alive = false }
  }, [authed]) // eslint-disable-line react-hooks/exhaustive-deps

  const unreadNotices = notices.filter(n => !n.read)
  // 首页通知流：登录看未读、游客看全部（置顶由后端排在最前）
  const noticeFeed = authed ? unreadNotices : notices
  const noticeShown = noticeExpanded ? noticeFeed : noticeFeed.slice(0, 2)
  const noticeMore = Math.max(0, noticeFeed.length - noticeShown.length)
  const markAllNoticesRead = async () => {
    try {
      await publicApi.markAllNotificationsRead()
      setNotices(xs => xs.map(x => ({ ...x, read: true })))
      window.dispatchEvent(new Event('panyou:notifications-read'))
    } catch { /* 静默 */ }
  }

  useEffect(() => {
    let alive = true
    publicApi.trending(rankPeriod, 8)
      .then(d => { if (alive) setHotKeywords(d || []) }).catch(() => {})
    publicApi.viewRank(rankPeriod, 5)
      .then(d => { if (alive) setHotResources(d || []) }).catch(() => {})
    return () => { alive = false }
  }, [rankPeriod]) // eslint-disable-line react-hooks/exhaustive-deps

  const sorted = [...resList]
  if (recTab === 1) sorted.sort((a, b) => (Number(b.views) || 0) - (Number(a.views) || 0))
  if (recTab === 2) sorted.sort((a, b) => (a.price ?? 0) - (b.price ?? 0))

  return (
    <>
      {/* 站务通知：常驻模块。登录用户首页只列未读，读完自动让位；
          历史公告仍可在「查看全部」里翻。仅管理员可发布 / 置顶。 */}
      <section className="mt-5">
        <div className="flex items-center justify-between gap-3 mb-2.5 flex-wrap">
          <h2 className="display text-[18px] flex items-center gap-2">
            <I name="ph:megaphone-fill" className="text-[#5b3df5]" /> 站务通知
            {authed && unreadNotices.length > 0 && <span className="px-2 py-0.5 rounded-full bg-[#ff5a5f] text-white text-[11px] font-bold border-2 border-[#14121c]">{unreadNotices.length} 条未读</span>}
          </h2>
          <div className="flex items-center gap-3 text-[12px] font-bold">
            {me?.role === 'ADMIN' && (
              <Link to="/admin/notifications" className="flex items-center gap-1 text-[#5b3df5] hover:underline">
                <I name="ph:plus-bold" /> 发布通知
              </Link>
            )}
            {authed && unreadNotices.length > 0 && (
              <button onClick={markAllNoticesRead} className="flex items-center gap-1 text-[#14121c]/50 hover:text-[#5b3df5]">
                <I name="ph:checks-bold" /> 全部已读
              </button>
            )}
            <Link to="/notifications" className="flex items-center gap-0.5 hover:text-[#5b3df5]">
              查看全部 <I name="ph:caret-right-bold" />
            </Link>
          </div>
        </div>
        {noticeFeed.length > 0 ? (
          // 每条通知占满整行（与下方签到卡右边界对齐）；默认最多平铺 2 条，多的折叠
          <div className="space-y-2.5">
            {noticeShown.map(n => (
              <Link key={n.id} to={`/notifications/${n.id}`}
                className={`hard-card p-4 flex items-center gap-3 hover:-translate-y-0.5 transition-transform ${n.pinned ? 'border-[#5b3df5] bg-[#faf9ff]' : ''}`}>
                <div className="w-9 h-9 rounded-xl border-2 border-[#14121c] bg-[#e2dbff] grid place-items-center shrink-0">
                  <I name={n.pinned ? 'ph:push-pin-fill' : 'ph:megaphone-fill'} className="text-[#5b3df5]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {n.pinned && <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-[#e2dbff] text-[10px] font-bold">置顶</span>}
                    <span className="font-bold text-[13.5px] truncate">{n.title}</span>
                  </div>
                  <div className="text-[11.5px] text-[#14121c]/50 mt-0.5 line-clamp-1">{stripTags(n.body).slice(0, 120)}</div>
                </div>
                <I name="ph:caret-right-fill" className="text-[#14121c]/30 shrink-0" />
              </Link>
            ))}
            {noticeMore > 0 && (
              <button onClick={() => setNoticeExpanded(true)}
                className="w-full rounded-[14px] border-2 border-dashed border-[#5b3df5]/45 bg-[#faf9ff] px-4 py-2 text-[12px] font-bold text-[#5b3df5] flex items-center justify-center gap-1.5 hover:bg-[#f2eeff]">
                <I name="ph:caret-down-bold" /> 还有 {noticeMore} 条通知，展开查看
              </button>
            )}
            {noticeExpanded && noticeFeed.length > 2 && (
              <button onClick={() => setNoticeExpanded(false)}
                className="w-full py-1 text-[11.5px] font-bold text-[#14121c]/45 hover:text-[#5b3df5] flex items-center justify-center gap-1">
                <I name="ph:caret-up-bold" /> 收起
              </button>
            )}
          </div>
        ) : notices.length > 0 ? (
          // 未读清空后不再占位堆叠，只留一条极简状态条
          <div className="rounded-[14px] border-2 border-dashed border-[#14121c]/20 bg-white px-4 py-2.5 flex items-center gap-2 text-[12px] text-[#14121c]/55">
            <I name="ph:check-circle-fill" className="text-[#2ea44f]" />
            通知都看完啦
            <span className="text-[#14121c]/35">·</span>
            <span className="text-[#14121c]/45">历史公告共 {notices.length} 条</span>
            <Link to="/notifications" className="ml-auto font-bold text-[#5b3df5] hover:underline shrink-0">查看历史 →</Link>
          </div>
        ) : (
          <div className="hard-card p-4 flex items-center gap-3 bg-[#faf9ff]">
            <div className="w-10 h-10 rounded-xl border-2 border-[#14121c] bg-[#e2dbff] grid place-items-center shrink-0">
              <I name="ph:bell-ringing-fill" className="text-[#5b3df5] text-lg" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-[13.5px]">暂无站务通知</div>
              <div className="text-[11.5px] text-[#14121c]/50 mt-0.5">管理员发布的公告与活动会展示在这里，敬请关注</div>
            </div>
          </div>
        )}
      </section>

      <section className="mt-7 grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-5">
        <div className="relative overflow-hidden rounded-[30px] border-2 border-[#14121c] bg-[#5b3df5] text-white p-9 min-h-[340px]">
          <div className="absolute -right-10 -top-12 w-56 h-56 rounded-full bg-[#d6ff3f] opacity-90" />
          <div className="absolute right-24 bottom-[-30px] w-32 h-32 rounded-[28px] bg-[#ff5a5f] rotate-12" />
          <div className="absolute left-[46%] top-10 w-6 h-6 rounded-full border-2 border-white/60" />
          <div className="relative z-10 max-w-[520px]">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 border border-white/40 text-[12px] mb-5">
              <I name="ph:sparkle-fill" className="text-[#d6ff3f]" />
              {stats ? `已收录 ${Number(stats.resources).toLocaleString()} 个资源` : '每日人工清查失效链接'}
            </div>
            <h1 className="display text-[46px] leading-[1.06]">
              找片不求人<br /><span className="text-[#d6ff3f]">链接伸手就拿。</span>
            </h1>
            <p className="mt-4 text-[14px] leading-relaxed text-white/85">
              剧集、电影、综艺、动漫、音乐、电子书、软件，七大类资源每日人工清查。
              积分兑换提取码，或开通 VIP 一次看全站。
            </p>
            <div className="mt-7 flex items-center gap-3">
              <Link className="btn-hard bg-[#d6ff3f] text-[#14121c] px-6 py-3.5 text-[14px] font-bold flex items-center gap-2" to="/resources">
                <I name="ph:compass-fill" className="text-lg" /> 逛逛资源库
              </Link>
              <Link className="btn-hard bg-white text-[#14121c] px-6 py-3.5 text-[14px] font-bold flex items-center gap-2" to="/wanted">
                <I name="ph:hand-waving-fill" className="text-lg text-[#ff5a5f]" /> 发帖求资源
              </Link>
            </div>
          </div>
          {hotKeywords.length > 0 && (
            <div className="absolute right-8 bottom-8 hidden md:flex items-center gap-2 bg-[#14121c] border-2 border-[#d6ff3f] rounded-2xl px-4 py-3 rotate-[-4deg]">
              <I name="ph:fire-fill" className="text-[#ff5a5f] text-xl" />
              <div className="leading-tight">
                <div className="text-[11px] text-white/60">今日热搜第一</div>
                <Link to={`/resources?q=${encodeURIComponent(hotKeywords[0].keyword)}`} className="text-[13px] font-bold hover:text-[#d6ff3f]">{hotKeywords[0].keyword}</Link>
              </div>
            </div>
          )}
        </div>
        <MiniCheckin />
      </section>

      <section className="mt-12">
        <div className="flex items-end justify-between mb-5">
          <div>
            <div className="text-[11px] tracking-[0.16em] text-[#14121c]/45 font-bold">BROWSE BY CATEGORY</div>
            <h2 className="display text-[30px] mt-1">七大类，总有一款你需要</h2>
          </div>
          <Link className="text-[13px] font-semibold flex items-center gap-1 hover:gap-2 transition-all" to="/resources">
            全部资源 <I name="ph:arrow-right-bold" />
          </Link>
        </div>
        {/* 手机/平板：全部展示的紧凑胶囊（自动换行，无需横滑）；桌面：7 列大卡片 */}
        <div className="flex lg:hidden flex-wrap gap-1.5 sm:gap-2">
          {cats.filter(c => c.id !== 'all').map(c => (
            <Link key={c.id} className="flex items-center gap-1.5 rounded-full border-2 border-[#14121c] bg-white py-1.5 pl-1 pr-3 sm:gap-2 sm:pl-1.5 sm:pr-3.5 shadow-[3px_3px_0_0_#14121c] active:translate-x-0.5 active:translate-y-0.5" to={`/resources?cat=${c.id}`}>
              <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 border-[#14121c] grid place-items-center shrink-0" style={{ background: c.bg }}>
                <I name={c.icon} className={`text-sm sm:text-base ${c.color}`} />
              </span>
              <span className="leading-tight whitespace-nowrap">
                <span className="block font-bold text-[12px] sm:text-[12.5px]">{c.name}</span>
                <span className="hidden sm:block text-[10px] text-[#14121c]/50">{c.count}</span>
              </span>
            </Link>
          ))}
        </div>
        <div className="hidden lg:grid grid-cols-7 gap-3.5">
          {cats.filter(c => c.id !== 'all').map(c => (
            <Link key={c.id} className="hard-card-sm p-4 hover:-translate-y-1 transition-transform" to={`/resources?cat=${c.id}`}>
              <div className="w-11 h-11 rounded-xl border-2 border-[#14121c] grid place-items-center mb-3" style={{ background: c.bg }}>
                <I name={c.icon} className={`text-[22px] ${c.color}`} />
              </div>
              <div className="font-bold text-[14.5px]">{c.name}</div>
              <div className="text-[11.5px] text-[#14121c]/50 mt-0.5">{c.count} 部</div>
            </Link>
          ))}
        </div>
      </section>

      <section className="mt-12">
        <div className="flex items-end justify-between mb-5">
          <div>
            <div className="text-[11px] tracking-[0.16em] text-[#14121c]/45 font-bold">FRESH TODAY</div>
            <h2 className="display text-[30px] mt-1">今日上新</h2>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-full border-2 border-[#14121c] bg-white text-[12.5px] font-semibold">
            {REC_TABS.map((t, i) => (
              <button key={t} onClick={() => setRecTab(i)} className={`px-3.5 py-1.5 rounded-full ${recTab === i ? 'tab-on' : ''}`}>{t}</button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-4 gap-5">
          {sorted.slice(0, 4).map(r => <ResourceCard key={r.id} r={r} />)}
          {sorted.length === 0 && (
            <div className="col-span-4 hard-card p-10 text-center">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#e2dbff] border-2 border-[#14121c] grid place-items-center"><I name="ph:cloud-arrow-up-fill" className="text-2xl text-[#5b3df5]" /></div>
              <h3 className="display text-[20px] mt-3">资源库还是空的</h3>
              <p className="text-[13px] text-[#14121c]/55 mt-1.5">成为第一个分享资源的人，过审即得 30 积分。</p>
              <Link className="btn-hard bg-[#d6ff3f] px-5 py-2.5 text-[13px] font-bold inline-block mt-4" to="/publish">去发布资源</Link>
            </div>
          )}
        </div>
      </section>

      <section className="mt-12">
        <div className="flex items-end justify-between mb-5">
          <div>
            <div className="text-[11px] tracking-[0.16em] text-[#14121c]/45 font-bold">GOOD SITES</div>
            <h2 className="display text-[30px] mt-1">网友收藏的好网站</h2>
          </div>
          <Link className="text-[13px] font-semibold flex items-center gap-1 hover:gap-2 transition-all" to="/links">
            全部网站 <I name="ph:arrow-right-bold" />
          </Link>
        </div>
        {siteLinks.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {siteLinks.map(x => (
              <Link key={x.id} to="/links" className="hard-card-sm p-4 block hover:-translate-y-1 transition-transform">
                <div className="w-11 h-11 rounded-xl border-2 border-[#14121c] grid place-items-center mb-3" style={{ background: x.color }}>
                  <I name={x.icon} className="text-[22px]" />
                </div>
                <div className="font-bold text-[13.5px] truncate">{x.title}</div>
                <div className="text-[10.5px] text-[#14121c]/50 truncate mt-0.5">
                  {x.url
                    ? String(x.url).replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]
                    : '图文介绍'}
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="hard-card p-6 flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl border-2 border-[#14121c] bg-[#e2dbff] grid place-items-center shrink-0">
              <I name="ph:link-fill" className="text-xl text-[#5b3df5]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-bold text-[14px]">还没有人分享网站</div>
              <div className="text-[12px] text-[#14121c]/50 mt-0.5">发现好站别私藏，丢进来大家一起用</div>
            </div>
            <Link to="/links" className="btn-hard bg-[#d6ff3f] px-4 py-2 text-[12.5px] font-bold shrink-0">去分享</Link>
          </div>
        )}
      </section>

      <section className="mt-12 grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-5">
        <div className="hard-card p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <div className="text-[11px] tracking-[0.16em] text-[#14121c]/45 font-bold">RESOURCE REQUESTS</div>
              <h2 className="display text-[26px] mt-1">大家在找什么</h2>
            </div>
            <Link className="btn-hard px-4 py-2 bg-[#14121c] text-white text-[12.5px] font-bold flex items-center gap-1.5" to="/wanted">
              <I name="ph:plus-bold" /> 我要发帖
            </Link>
          </div>
          <div className="divide-y-2 divide-dashed divide-[#14121c]/12">
            {reqList.slice(0, 3).map(q => (
              <Link key={q.id} className="flex items-start gap-4 py-3.5 group" to={`/wanted/${q.id}`}>
                <div className="w-10 h-10 shrink-0 rounded-xl border-2 border-[#14121c] grid place-items-center mt-0.5 bg-[#d6ff3f]">
                  <I name={q.cat === 'movie' ? 'ph:film-strip-fill' : q.cat === 'music' ? 'ph:music-notes-fill' : 'ph:app-window-fill'} className="text-lg" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-[14.5px] truncate group-hover:text-[#5b3df5]">{q.title}</h3>
                    <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-bold ${q.status === '已解决' ? 'bg-[#d6ff3f] border border-[#14121c]' : 'bg-[#ff5a5f] text-white'}`}>{q.status}</span>
                  </div>
                  <p className="text-[12.5px] text-[#14121c]/55 mt-1 truncate">{q.desc}</p>
                  <div className="mt-1.5 flex items-center gap-3 text-[11.5px] text-[#14121c]/40">
                    <span>{q.user}</span><span>{q.time}</span><span>{q.status === '已解决' ? q.adopted : q.replies + ' 条回复'}</span>
                  </div>
                </div>
                <I name="ph:caret-right" className="text-[#14121c]/30 text-lg mt-3" />
              </Link>
            ))}
            {reqList.length === 0 && (
              <p className="py-6 text-center text-[13px] text-[#14121c]/45">还没有求助帖，发第一条让大家帮你找。</p>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-5">
          <div className="hard-card p-6 bg-[#14121c] text-white border-[#14121c]">
            <div className="flex items-center justify-between">
              <h2 className="display text-[22px]">本周分享榜</h2>
              <I name="ph:trophy-fill" className="text-[#d6ff3f] text-2xl" />
            </div>
            <div className="mt-4 space-y-3">
              {leaders.map((p, i) => (
                <div key={p.name} className="flex items-center gap-3">
                  <span className={`w-6 h-6 rounded-lg grid place-items-center text-[12px] font-black ${i === 0 ? 'bg-[#d6ff3f] text-[#14121c]' : 'bg-white/15'}`}>{i + 1}</span>
                  <div className="flex-1 text-[13.5px] font-semibold">{p.name}</div>
                  <span className={`text-[12px] font-bold ${i === 0 ? 'text-[#d6ff3f]' : 'text-white/70'}`}>{p.points}</span>
                </div>
              ))}
              {leaders.length === 0 && (
                <p className="py-4 text-[12.5px] text-white/50 leading-relaxed">榜单虚位以待 —— 发布资源、回答求助就能上榜，每周一 00:00 结算。</p>
              )}
            </div>
            <p className="mt-4 text-[11.5px] text-white/45 leading-relaxed">榜单每周一 00:00 结算，前 3 名额外获得 500 / 300 / 200 积分与专属徽章。</p>
          </div>
          <Link className="hard-card p-6 bg-[#d6ff3f] block hover:-translate-y-1 transition-transform" to="/vip">
            <div className="flex items-center justify-between">
              <div className="text-[11px] tracking-[0.16em] font-bold text-[#14121c]/60">VIP MEMBERSHIP</div>
              <I name="ph:crown-simple-fill" className="text-2xl" />
            </div>
            <h3 className="display text-[24px] mt-2 leading-tight">{vipMinPrice === null ? '开通 VIP' : `${vipMinPrice} 元/月起`}<br />全站链接随便拿</h3>
            <p className="text-[12.5px] mt-2 text-[#14121c]/70">免积分兑换 · 高速通道 · 优先求片</p>
            <div className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-bold border-b-2 border-[#14121c] pb-0.5">
              去看看 <I name="ph:arrow-up-right-bold" />
            </div>
          </Link>
        </div>
      </section>

      <section className="mt-12">
        <div className="flex items-end justify-between mb-5">
          <div>
            <div className="text-[11px] tracking-[0.16em] text-[#14121c]/45 font-bold">TRENDING NOW</div>
            <h2 className="display text-[30px] mt-1">大家都在搜什么</h2>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-full border-2 border-[#14121c] bg-white text-[12.5px] font-semibold">
            {[['day', '今日'], ['month', '本月']].map(([v, t]) => (
              <button key={v} onClick={() => setRankPeriod(v)} className={`px-3.5 py-1.5 rounded-full ${rankPeriod === v ? 'tab-on' : ''}`}>{t}排行</button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          {/* 搜索热搜榜 */}
          <div className="hard-card p-6">
            <h3 className="font-bold text-[15px] flex items-center gap-2"><I name="ph:magnifying-glass-fill" className="text-[#5b3df5]" /> 搜索热搜榜</h3>
            {hotKeywords.length > 0 ? (
              <div className="mt-4 space-y-2">
                {hotKeywords.map((k, i) => (
                  <Link key={k.keyword} to={`/resources?q=${encodeURIComponent(k.keyword)}`}
                    className="flex items-center gap-3 py-1.5 px-2 rounded-xl hover:bg-[#f5f3ec] group">
                    <span className={`w-6 h-6 shrink-0 rounded-lg grid place-items-center text-[11.5px] font-black ${i < 3 ? 'bg-[#ff5a5f] text-white' : 'bg-[#14121c]/8 text-[#14121c]/50'}`}>{i + 1}</span>
                    <span className="flex-1 text-[13.5px] font-semibold truncate group-hover:text-[#5b3df5]">{k.keyword}</span>
                    <span className="text-[11px] text-[#14121c]/40 shrink-0">{k.count} 次搜索</span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border-2 border-dashed border-[#14121c]/20 py-8 text-center">
                <p className="text-[13px] text-[#14121c]/45">暂无{rankPeriod === 'day' ? '今日' : '本月'}搜索数据</p>
                <p className="text-[11.5px] text-[#14121c]/35 mt-1">去资源库搜索一下，这里就会出现热搜词</p>
                <Link className="btn-hard bg-[#d6ff3f] px-4 py-2 text-[12px] font-bold inline-block mt-3" to="/resources">去搜索</Link>
              </div>
            )}
          </div>
          {/* 资源点击榜 */}
          <div className="hard-card p-6">
            <h3 className="font-bold text-[15px] flex items-center gap-2"><I name="ph:eye-fill" className="text-[#ff5a5f]" /> 资源点击榜</h3>
            {hotResources.length > 0 ? (
              <div className="mt-4 space-y-2">
                {hotResources.map((r, i) => (
                  <Link key={r.id} to={`/resources/${r.id}`}
                    className="flex items-center gap-3 py-1.5 px-2 rounded-xl hover:bg-[#f5f3ec] group">
                    <span className={`w-6 h-6 shrink-0 rounded-lg grid place-items-center text-[11.5px] font-black ${i < 3 ? 'bg-[#5b3df5] text-white' : 'bg-[#14121c]/8 text-[#14121c]/50'}`}>{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <div className="text-[13.5px] font-semibold truncate group-hover:text-[#5b3df5]">{r.title}</div>
                      <div className="text-[11px] text-[#14121c]/40">{r.cat}</div>
                    </div>
                    <span className="text-[11px] text-[#14121c]/40 shrink-0 flex items-center gap-1"><I name="ph:eye-fill" className="text-[12px]" /> {r.views}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border-2 border-dashed border-[#14121c]/20 py-8 text-center">
                <p className="text-[13px] text-[#14121c]/45">暂无{rankPeriod === 'day' ? '今日' : '本月'}点击数据</p>
                <p className="text-[11.5px] text-[#14121c]/35 mt-1">浏览资源详情页即可贡献点击量</p>
                <Link className="btn-hard bg-[#d6ff3f] px-4 py-2 text-[12px] font-bold inline-block mt-3" to="/resources">去逛逛</Link>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="mt-12 hard-card p-7 grid grid-cols-3 gap-7">
        {[
          { icon: 'ph:shield-check-fill', bg: '#eef7d0', title: '链接每日人工清查', desc: '失效链接 12 小时内下架，举报经核实返还全部积分。' },
          { icon: 'ph:hand-heart-fill', bg: '#ffe1e2', title: '分享就能赚积分', desc: '资源过审 +30，求片区回答被采纳 +40，签到与任务另有奖励。', color: 'text-[#ff5a5f]' },
          { icon: 'ph:cloud-check-fill', bg: '#e2dbff', title: '支持 11 家主流网盘', desc: '123 云盘、夸克、阿里、百度、115、光鸭、迅雷、移动、天翼、UC、蓝奏，规范标注提取码。', color: 'text-[#5b3df5]' },
        ].map(f => (
          <div key={f.title} className="flex gap-3.5">
            <div className="w-11 h-11 shrink-0 rounded-xl border-2 border-[#14121c] grid place-items-center" style={{ background: f.bg }}>
              <I name={f.icon} className={`text-lg ${f.color || ''}`} />
            </div>
            <div>
              <h4 className="font-bold text-[14px]">{f.title}</h4>
              <p className="text-[12.5px] text-[#14121c]/55 mt-1 leading-relaxed">{f.desc}</p>
            </div>
          </div>
        ))}
      </section>
    </>
  )
}
