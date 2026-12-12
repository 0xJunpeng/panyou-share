import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../store'
import { CAT_NAMES } from '../data'
import { meApi } from '../api/public'
import Comments from '../components/Comments'
import I from '../components/Icon'
import VipBadge from '../components/VipBadge'
import { PAN_ICON } from '../netdisk'

// 剧集类分类：显示集数与播放状态（连载中/已完结）；电影等分类不显示集数
const SERIES_CATS = ['series', 'variety', 'anime']
const SERIES_STATUS_LABEL = { ONGOING: '连载中', COMPLETED: '已完结' }

export default function ResourceDetail() {
  const { id } = useParams()
  const { state, authed, toggleFavorite, redeem, showToast, publicApi } = useStore()
  // 仅展示后端真实数据：加载中 / 未找到，均不用演示数据兜底
  const [r, setR] = useState(null)
  const [notFound, setNotFound] = useState(false)
  // 相关推荐：同分类、按最新发布取候选，排除当前资源，最多 4 条；无候选时隐藏板块
  const [related, setRelated] = useState(null)
  // 举报弹窗
  const [showReport, setShowReport] = useState(false)
  const [reportReason, setReportReason] = useState('')
  const [reporting, setReporting] = useState(false)
  // 当前登录用户（作者删除自己的资源用）
  const [me, setMe] = useState(null)
  const navigate = useNavigate()

  useEffect(() => {
    meApi.get().then(setMe).catch(() => setMe(null))
  }, [])

  useEffect(() => {
    let alive = true
    setR(null); setNotFound(false); setRelated(null)
    publicApi?.resource?.(id)
      .then((d) => {
        if (!alive || !d?.id) { if (alive) setNotFound(true); return }
        setR(d)
        // 浏览上报（点击榜数据源；静默失败）
        publicApi.view?.(d.id).catch(() => {})
        publicApi.resources({ cat: d.cat, pageSize: 9, sort: 'created_desc' })
          .then(l => {
            if (alive) setRelated((l.items || []).filter(x => x.id !== d.id).slice(0, 4))
          })
          .catch(() => {})
      })
      .catch(() => { if (alive) setNotFound(true) })
    return () => { alive = false }
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  // r 为 null（加载中/未找到）时全部安全降级，避免提前访问属性导致白屏
  const unlocked = r ? state.redeemed.find(x => x.id === r.id) : undefined
  const owned = !!unlocked
  // 多网盘模式：兑换成功后按网盘分组展示每条链接；旧数据无 links 时走单链接展示
  const panLinks = unlocked?.links?.length ? unlocked.links : null
  const disks = r ? (r.disks?.length ? r.disks : [r.disk]).filter(Boolean) : []
  // 同一部片多人上传后合并：这里展示所有贡献者，兑换一次即可看全部链接
  const contributors = r?.contributors || []
  const uploaderCount = contributors.length || 1

  const copyText = (text, tip) => {
    if (!text) return
    navigator.clipboard?.writeText(text)
    showToast(tip)
  }

  // 删除权限：资源作者本人，或管理员/版主（详情 DTO 作者字段为 author_id）
  const authorId = r?.authorId || r?.author_id
  const isAuthor = !!me && (me.id === authorId)
  const canManage = !!me && (isAuthor || me.role === 'ADMIN' || me.role === 'MODERATOR')
  const deleteOwn = async () => {
    if (!window.confirm('确定删除这个资源吗？删除后前台不再展示。')) return
    try {
      await publicApi.deleteResource(r.id)
      showToast('资源已删除')
      navigate('/profile?tab=resources')
    } catch (err) {
      showToast(err?.message || '删除失败')
    }
  }

  const submitReport = async () => {
    const reason = reportReason.trim()
    if (!reason) { showToast('请填写举报原因'); return }
    if (!authed) { showToast('请先登录后再举报'); return }
    setReporting(true)
    try {
      await meApi.report(r.id, reason)
      showToast('举报已提交，核实后将全额返还兑换积分')
      setShowReport(false)
      setReportReason('')
    } catch (err) {
      showToast(err?.message || '举报失败，请稍后再试')
    } finally {
      setReporting(false)
    }
  }

  if (notFound) {
    return (
      <div className="hard-card p-14 text-center mt-10">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-[#fff3cd] border-2 border-[#14121c] grid place-items-center"><I name="ph:magnifying-glass-fill" className="text-3xl" /></div>
        <h2 className="display text-[22px] mt-4">没有找到这个资源</h2>
        <p className="text-[13px] text-[#14121c]/55 mt-2">它可能已被下架或链接输入有误，去资源库逛逛别的吧。</p>
        <Link className="btn-hard bg-[#d6ff3f] px-5 py-2.5 text-[13px] font-bold inline-block mt-5" to="/resources">返回资源库</Link>
      </div>
    )
  }
  if (!r) {
    return <div className="hard-card p-14 mt-10 text-center text-[13px] text-[#14121c]/45">正在加载资源…</div>
  }

  return (
    <>
      <div className="mt-6 flex items-center gap-2 text-[12px] text-[#14121c]/45">
        <Link className="hover:text-[#5b3df5]" to="/">首页</Link><I name="ph:caret-right" />
        <Link className="hover:text-[#5b3df5]" to="/resources">资源库</Link><I name="ph:caret-right" />
        <Link className="hover:text-[#5b3df5]" to={`/resources?cat=${r.cat}`}>{CAT_NAMES[r.cat]}</Link><I name="ph:caret-right" />
        <span className="text-[#14121c]/70">{(r.title || '').split(' · ')[0]}</span>
      </div>

      <section className="mt-4 hard-card p-6 grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-7">
        <div>
          <div className="relative rounded-[18px] border-2 border-[#14121c] overflow-hidden h-[372px] bg-[#5b3df5]">
            <img alt={r.title} className="w-full h-full object-cover" src={r.cover} />
            {r.quality && <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-[#d6ff3f] border-2 border-[#14121c] text-[11px] font-bold">{r.quality}</span>}
          </div>
          {r.detailCovers?.length > 0 && (
            <div className="grid grid-cols-3 gap-2 mt-3">
              {r.detailCovers.map((src, i) => (
                <div key={i} className="h-[62px] rounded-lg border-2 border-[#14121c] overflow-hidden">
                  <img alt="剧照" className="w-full h-full object-cover" src={src} />
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-[#fff3cd] border-2 border-[#14121c] py-2">
              <div className="display text-[19px]">{parseFloat(r.rating) > 0 ? r.rating : '--'}</div>
              <div className="text-[10.5px] text-[#14121c]/55">{parseFloat(r.rating) > 0 ? '豆瓣评分' : '暂无评分'}</div>
            </div>
            <div className="rounded-xl bg-[#e2dbff] border-2 border-[#14121c] py-2">
              <div className="display text-[19px]">{(Number(r.views) || 0).toLocaleString()}</div>
              <div className="text-[10.5px] text-[#14121c]/55">点击量</div>
            </div>
            <div className="rounded-xl bg-[#fff3cd] border-2 border-[#14121c] py-2">
              <div className="display text-[19px]">{(Number(r.redeems) || 0).toLocaleString()}</div>
              <div className="text-[10.5px] text-[#14121c]/55">兑换数</div>
            </div>
          </div>
        </div>
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-1 rounded-full bg-[#ffd9da] border-2 border-[#ff5a5f] text-[11px] font-bold text-[#c93136]">{CAT_NAMES[r.cat]}</span>
                {/* 剧集类：播放状态（连载中/已完结）与集数；电影不显示集数 */}
                {SERIES_CATS.includes(r.cat) && r.seriesStatus && (
                  <span className={`px-2.5 py-1 rounded-full border-2 text-[11px] font-bold ${r.seriesStatus === 'ONGOING' ? 'bg-[#fff3cd] border-[#e0a100] text-[#8a6200]' : 'bg-[#eef7d0] border-[#14121c]'}`}>
                    {SERIES_STATUS_LABEL[r.seriesStatus] || r.seriesStatus}
                  </span>
                )}
                {SERIES_CATS.includes(r.cat) && r.episodes && <span className="px-2.5 py-1 rounded-full bg-[#eef7d0] border-2 border-[#14121c] text-[11px] font-bold">{r.episodes}</span>}
                <span className="px-2.5 py-1 rounded-full bg-[#d6ff3f] border-2 border-[#14121c] text-[11px] font-bold">链接已验活</span>
                {/* 发布者 VIP 标：由后端按 vip_until 实时计算，过期后自动不再返回 */}
                {r.authorVip && <VipBadge size="lg" title="发布者是 VIP 会员" />}
              </div>
              <h1 className="display text-[34px] leading-tight mt-3">{(r.title || '').split(' · ')[0]}</h1>
              <p className="text-[14px] text-[#14121c]/55 mt-1">{(r.title || '').split(' · ').slice(1).join(' · ')}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button onClick={() => toggleFavorite(r.id)} title="收藏" className="w-10 h-10 rounded-full border-2 border-[#14121c] bg-white grid place-items-center hover:bg-[#d6ff3f]">
                <I name="ph:heart-fill" className={`text-lg ${state.favorites.includes(r.id) ? 'text-[#ff5a5f]' : ''}`} />
              </button>
              <button onClick={() => setShowReport(true)} title="报失效" className="w-10 h-10 rounded-full border-2 border-[#14121c] bg-white grid place-items-center hover:bg-[#d6ff3f]">
                <I name="ph:flag-fill" className="text-lg" />
              </button>
              {/* 作者本人或管理员可删除自己的资源 */}
              {canManage && (
                <button onClick={deleteOwn} title="删除资源" className="w-10 h-10 rounded-full border-2 border-[#14121c] bg-white grid place-items-center hover:bg-[#ff5a5f] hover:text-white">
                  <I name="ph:trash-fill" className="text-lg" />
                </button>
              )}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {(r.badges || []).map((b, i) => <span key={i} className="px-2.5 py-1 rounded-lg bg-[#f1f0ec] text-[12px] font-semibold">{b}</span>)}
          </div>

          <div className="mt-6">
            <h2 className="display text-[19px] flex items-center gap-2"><I name="ph:info-fill" className="text-[#5b3df5]" /> 资源说明</h2>
            {/* 软件分类支持富文本简介（可插图）；HTML 已由后端白名单清洗 */}
            {r.richDesc
              ? <div className="notice-rich text-[13.5px] text-[#14121c]/70 mt-2 leading-relaxed" dangerouslySetInnerHTML={{ __html: r.desc }} />
              : <p className="text-[13.5px] text-[#14121c]/65 mt-2 leading-relaxed whitespace-pre-line">{r.desc}</p>}
            <p className="text-[13.5px] text-[#14121c]/65 mt-2 leading-relaxed">
              本资源由网友 @{(r.user || '').split('@')[1] || r.user} {r.authorVip && <VipBadge />} 于 {r.time} 分享，已通过人工验活。若发现链接失效，欢迎点击右上角「报失效」，
              核实后将全额返还兑换积分，首个举报者额外奖励 +10 积分。
            </p>
          </div>

          {/* ---------- 下载区：按网盘分组 ---------- */}
          <div className="mt-6 rounded-[18px] border-2 border-[#14121c] bg-[#fff9e6] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-xl bg-[#d6ff3f] border-2 border-[#14121c] grid place-items-center">
                  <I name="ph:link-fill" className="text-lg" />
                </div>
                <div>
                  <div className="text-[11px] tracking-[0.14em] text-[#14121c]/45 font-bold">DOWNLOAD LINK</div>
                  <div className="font-bold text-[15px]">
                    {disks.length > 1 ? `${disks.length} 个网盘 · ${r.size}` : `${r.disk} · ${r.size}`}
                  </div>
                </div>
              </div>
              {r.priceType === 'vip' && <span className="px-2.5 py-1 rounded-full bg-[#d6ff3f] border-2 border-[#14121c] text-[11px] font-bold flex items-center gap-1"><I name="ph:crown-simple-fill" /> VIP 免费</span>}
              {r.priceType === 'free' && <span className="px-2.5 py-1 rounded-full bg-[#d6ff3f] border-2 border-[#14121c] text-[11px] font-bold flex items-center gap-1"><I name="ph:gift-fill" /> 免积分</span>}
              {r.priceType === 'coin' && !isAuthor && <span className="px-2.5 py-1 rounded-full bg-[#fff3cd] border-2 border-[#14121c] text-[11px] font-bold flex items-center gap-1"><I name="ph:coin-fill" className="text-[#e0a100]" /> {r.price} 积分</span>}
              {isAuthor && <span className="px-2.5 py-1 rounded-full bg-[#d6ff3f] border-2 border-[#14121c] text-[11px] font-bold flex items-center gap-1"><I name="ph:pencil-fill" /> 我发布的 · 免费查看</span>}
            </div>

            {/* 未解锁：提示包含哪些网盘 */}
            {!owned && (
              <div className="mt-4 rounded-xl border-2 border-dashed border-[#14121c]/30 bg-white p-4">
                <p className="text-[12.5px] font-bold flex items-center gap-1.5">
                  <I name="ph:lock-key-fill" className="text-[#5b3df5]" />
                  {uploaderCount > 1
                    ? `本资源已合并 ${uploaderCount} 位网友上传的链接`
                    : (disks.length > 1 ? `本资源包含 ${disks.length} 个网盘的分享链接` : '本资源包含 1 个网盘的分享链接')}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {disks.map((d, i) => (
                    <span key={i} className="px-2.5 py-1 rounded-lg bg-[#f1f0ec] border border-[#14121c]/15 text-[12px] font-semibold flex items-center gap-1.5">
                      <I name={PAN_ICON[d] || 'ph:hard-drives-fill'} className="text-[#5b3df5]" /> {d}
                    </span>
                  ))}
                </div>
                {contributors.length > 0 && (
                  <div className="mt-2 text-[11.5px] text-[#14121c]/55 flex flex-wrap items-center gap-1.5">
                    <I name="ph:users-three-fill" />
                    由 {contributors.map((n, i) => <span key={i} className="font-bold text-[#14121c]/75">@{n.replace(/^@/, '')}{i < contributors.length - 1 ? '、' : ''}</span>)} 上传
                  </div>
                )}
                <div className="mt-3 flex items-center justify-between">
                  <p className="text-[11.5px] text-[#14121c]/55">
                    兑换一次即可查看全部 {uploaderCount} 位上传者的链接、提取码与秒传链接。
                  </p>
                  <button onClick={() => redeem(r)}
                    className="btn-hard bg-[#d6ff3f] px-4 py-2 text-[12.5px] font-bold flex items-center gap-1.5 shrink-0">
                    <I name={r.priceType === 'vip' ? 'ph:crown-simple-fill' : 'ph:lock-key-fill'} />
                    {isAuthor
                      ? '免费查看我发布的资源'
                      : r.priceType === 'vip'
                      ? (state.isVip ? 'VIP 免积分解锁' : 'VIP 专享 · 联系管理员开通')
                      : r.priceType === 'free' ? '免积分查看'
                      : (state.isVip ? 'VIP 免积分查看' : `消耗 ${r.price} 积分查看`)}
                  </button>
                </div>
              </div>
            )}

            {/* 已解锁 · 多网盘模式：每个网盘一个分组卡片 */}
            {owned && panLinks && (
              <div className="mt-4 space-y-3">
                {panLinks.map((l, i) => (
                  <div key={i} className="rounded-xl border-2 border-[#14121c]/20 bg-white p-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-1 rounded-lg bg-[#eef7d0] border-2 border-[#14121c] text-[12px] font-bold flex items-center gap-1.5">
                          <I name={PAN_ICON[l.netdisk] || 'ph:hard-drives-fill'} className="text-[#5b3df5]" /> {l.netdisk}
                        </span>
                        <span className="text-[11.5px] text-[#14121c]/60 font-semibold flex items-center gap-1">
                          <I name="ph:user-circle-fill" className="text-[#5b3df5]" /> 由 {l.uploader || '@网友'} 上传
                        </span>
                      </div>
                      {l.shareUrl && (
                        <a href={l.shareUrl} target="_blank" rel="noreferrer"
                          className="btn-hard bg-[#14121c] text-white px-4 py-2 text-[12.5px] font-bold flex items-center gap-1.5">
                          <I name="ph:arrow-square-out-fill" /> 打开{ l.netdisk }
                        </a>
                      )}
                    </div>
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {l.extractCode && (
                        <div className="rounded-lg border-2 border-dashed border-[#14121c]/25 bg-[#fafafa] px-3 py-2 flex items-center justify-between">
                          <span className="text-[11.5px] text-[#14121c]/55">提取码</span>
                          <span className="flex items-center gap-2">
                            <span className="font-bold tracking-[0.3em] font-mono text-[15px]">{l.extractCode}</span>
                            <button onClick={() => copyText(l.extractCode, `${l.netdisk} 提取码已复制`)} title="复制提取码"
                              className="text-[#5b3df5] hover:opacity-70"><I name="ph:copy-fill" /></button>
                          </span>
                        </div>
                      )}
                      {l.quickLink && (
                        <div className="rounded-lg border-2 border-dashed border-[#14121c]/25 bg-[#fafafa] px-3 py-2 flex items-center justify-between">
                          <span className="text-[11.5px] text-[#14121c]/55 flex items-center gap-1">
                            <I name="ph:lightning-fill" className="text-[#e0a100]" /> 秒传链接
                          </span>
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-[11px] text-[#14121c]/60 truncate max-w-[180px]">{l.quickLink}</span>
                            <button onClick={() => copyText(l.quickLink, '秒传链接已复制，去 123 云盘粘贴即可秒传')} title="复制秒传链接"
                              className="text-[#5b3df5] hover:opacity-70 shrink-0"><I name="ph:copy-fill" /></button>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                <p className="text-[11.5px] text-[#14121c]/55 flex items-center gap-1.5">
                  <I name="ph:info-fill" className="text-[#e0a100]" />
                  共 {panLinks.length} 条链接可用（来自 {new Set(panLinks.map(l => l.uploaderId || l.uploader)).size} 位上传者），一次解锁全部；重复查看不再扣积分。
                </p>
              </div>
            )}

            {/* 已解锁 · 旧单链接数据兼容展示 */}
            {owned && !panLinks && (
              <div className="mt-4 rounded-xl border-2 border-dashed border-[#14121c]/30 bg-white p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-[12px] text-[#14121c]/55">提取码</span>
                  <span className="text-[22px] font-bold tracking-[0.3em] font-mono">{unlocked.code}</span>
                </div>
                <button onClick={() => {
                  navigator.clipboard?.writeText(unlocked.code)
                  showToast('提取码已复制：' + unlocked.code)
                  const url = unlocked.shareUrl
                  if (url) setTimeout(() => window.open(url, '_blank'), 400)
                }}
                  className="btn-hard bg-[#14121c] text-white px-4 py-2 text-[12.5px] font-bold flex items-center gap-1.5">
                  <I name="ph:arrow-square-out-fill" /> 复制并打开网盘
                </button>
              </div>
            )}
            {!owned && (
              <p className="mt-3 text-[11.5px] text-[#14121c]/55 flex items-center gap-1.5">
                <I name="ph:info-fill" className="text-[#e0a100]" />
                当前积分 {state.points.toLocaleString()}，兑换后永久解锁，重复查看不再扣分。
                <Link className="font-bold text-[#5b3df5] underline" to="/tasks">去赚积分</Link>
              </p>
            )}
            {state.isVip && <p className="mt-3 text-[11.5px] text-[#5b3df5] font-semibold flex items-center gap-1.5"><I name="ph:crown-simple-fill" /> VIP 会员专属：全站提取码免积分查看</p>}
          </div>
        </div>
      </section>

      {related && related.length > 0 && (
        <section className="mt-8 hard-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="display text-[22px] flex items-center gap-2"><I name="ph:sparkle-fill" className="text-[#ff5a5f]" /> 相关推荐</h2>
            <Link className="text-[13px] font-semibold flex items-center gap-1 hover:gap-2 transition-all" to={`/resources?cat=${r.cat}`}>更多同类 <I name="ph:arrow-right-bold" /></Link>
          </div>
          <div className="grid grid-cols-4 gap-4">
            {related.map(x => (
              <Link key={x.id} to={`/resources/${x.id}`} className="hard-card-sm overflow-hidden block hover:-translate-y-1 transition-transform">
                <div className="h-[110px] overflow-hidden bg-[#e2dbff]"><img alt={x.title} className="w-full h-full object-cover" src={x.cover} /></div>
                <div className="p-3">
                  <h3 className="font-bold text-[13px] line-clamp-1">{x.title}</h3>
                  <div className="text-[11.5px] text-[#14121c]/50 mt-1 flex items-center gap-1"><I name="ph:cursor-fill" /> {Number(x.views || 0).toLocaleString()} · {x.disk}</div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <Comments resourceId={r.id} />

      {/* 举报弹窗 */}
      {showReport && (
        <div className="fixed inset-0 z-50 bg-[#14121c]/50 flex items-center justify-center p-4" onClick={() => setShowReport(false)}>
          <div className="hard-card p-6 w-full max-w-md bg-white" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="display text-[21px] flex items-center gap-2"><I name="ph:flag-fill" className="text-[#ff5a5f]" /> 举报资源</h3>
              <button onClick={() => setShowReport(false)} className="text-[#14121c]/40 hover:text-[#14121c]"><I name="ph:x-bold" /></button>
            </div>
            <p className="text-[12.5px] text-[#14121c]/55 mt-2 leading-relaxed">举报链接失效 / 内容虚假 / 违规资源，核实后首个举报者可获得 +10 积分奖励。</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {['链接失效', '资源与描述不符', '含违规内容', '重复资源'].map(t => (
                <button key={t} type="button" onClick={() => setReportReason(t)}
                  className={`px-3 py-1.5 rounded-full border-2 text-[12px] font-bold ${reportReason === t ? 'bg-[#d6ff3f] border-[#14121c]' : 'border-[#14121c]/20 bg-white text-[#14121c]/60 hover:border-[#14121c]'}`}>{t}</button>
              ))}
            </div>
            <textarea value={reportReason} onChange={e => setReportReason(e.target.value)} rows="3"
              placeholder="补充说明举报原因（必填）"
              className="mt-3 w-full border-2 border-[#14121c]/20 rounded-xl px-3.5 py-2.5 text-[13px] outline-none focus:border-[#5b3df5] resize-none" />
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setShowReport(false)} className="btn-hard bg-white px-4 py-2.5 text-[12.5px] font-bold">取消</button>
              <button onClick={submitReport} disabled={reporting || !reportReason.trim()}
                className="btn-hard bg-[#ff5a5f] text-white px-5 py-2.5 text-[12.5px] font-bold disabled:opacity-40">
                {reporting ? '提交中…' : '提交举报'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
