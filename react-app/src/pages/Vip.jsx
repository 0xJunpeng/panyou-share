import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../store'
import { publicApi } from '../api/public'
import I from '../components/Icon'

// 套餐价格来自后端 vip_plans（管理员可在数据库调整）
const unitOf = (days) => days === 30 ? '/月' : days === 90 ? '/季' : days === 365 ? '/年' : '/永久'
const noteOf = (days) => days === 90 ? '平均 7 元/月' : days === 365 ? '平均 5 元/月' : days === 30 ? '按月灵活开通' : '一次买断'

export default function Vip() {
  const { state, setVip, showToast } = useStore()
  const [selected, setSelected] = useState('year')
  const [plans, setPlans] = useState([])
  const [resourceCount, setResourceCount] = useState(null)

  useEffect(() => {
    let alive = true
    publicApi.stats().then(d => { if (alive) setResourceCount(d?.resources ?? 0) }).catch(() => {})
    publicApi.plans()
      .then((list) => {
        if (!alive) return
        setPlans((list || []).filter(p => p.active !== false).map(p => ({
          id: p.slug, name: p.name, desc: p.description,
          price: p.price, unit: unitOf(p.days), note: noteOf(p.days),
          perks: p.perks || [], badge: p.badge || '', featured: !!p.featured,
        })))
      })
      .catch(() => { if (alive) showToast('会员方案加载失败，请稍后刷新') })
    return () => { alive = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const sel = plans.find(p => p.id === selected)

  return (
    <>
      <div className="bg-[#14121c] text-[#fffaf0] -mx-6 px-6 py-2.5 flex items-center justify-between gap-4 text-[12px]">
        <div className="flex items-center gap-2 min-w-0"><I name="ph:gift-fill" className="text-[#d6ff3f] shrink-0" /> <span className="truncate">年卡 ¥60，平均每月仅 5 元，全站资源免积分解锁</span></div>
        <div className="hidden sm:flex gap-4 shrink-0"><span>先签到攒积分</span><span>浏览全站资源</span></div>
      </div>

      <section className="mt-7">
        <div className="flex items-center gap-2 text-[12px] text-[#14121c]/45">
          <Link className="hover:text-[#5b3df5]" to="/">首页</Link><I name="ph:caret-right" /><span className="text-[#14121c]/70">VIP 会员</span>
        </div>
        <div className="mt-4 rounded-[30px] border-2 border-[#14121c] bg-[#14121c] text-white p-10 relative overflow-hidden">
          <div className="absolute -right-10 -top-16 w-72 h-72 rounded-full bg-[#5b3df5]/60" />
          <div className="absolute right-32 -bottom-20 w-48 h-48 rounded-full bg-[#ff5a5f]/40" />
          <div className="relative z-10 max-w-[620px]">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#d6ff3f] text-[#14121c] text-[12px] font-bold mb-5">
              <I name="ph:check-circle-fill" /> 全站资源免积分解锁
            </div>
            <h1 className="display text-[44px] leading-[1.08]">不再一积分一积分地攒<br /><span className="text-[#d6ff3f]">全站链接直接看。</span></h1>
            <p className="mt-4 text-[14px] text-white/70 leading-relaxed">站内全部资源免积分解锁，含剧集、电影、综艺、动漫、音乐、电子书、软件。支持高速通道，求片置顶与专属客服。</p>
            <div className="mt-7 flex items-center gap-3">
              <button onClick={() => document.getElementById('plans')?.scrollIntoView({ behavior: 'smooth' })} className="btn-hard bg-[#d6ff3f] text-[#14121c] px-6 py-3.5 text-[14px] font-bold flex items-center gap-2"><I name="ph:lightning-fill" className="text-lg" /> 查看会员方案</button>
              <button onClick={() => document.getElementById('compare')?.scrollIntoView({ behavior: 'smooth' })} className="btn-hard bg-transparent border-white text-white px-6 py-3.5 text-[14px] font-bold">权益对比</button>
            </div>
          </div>
          <div className="absolute right-16 top-1/2 -translate-y-1/2 hidden lg:block">
            <div className="w-48 h-48 rounded-[32px] bg-[#d6ff3f] border-4 border-white rotate-12 shadow-[10px_10px_0_0_#5b3df5] grid place-items-center">
              <div className="text-center -rotate-12">
                <I name="ph:crown-simple-fill" className="text-5xl" />
                <div className="display text-[22px] mt-2">VIP 年卡</div>
                <div className="text-[13px] font-bold mt-1">¥60 · 平均 5 元/月</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="plans" className="mt-12">
        <div className="flex items-end justify-between">
          <div>
            <div className="text-[11px] tracking-[0.16em] text-[#14121c]/45 font-bold">MEMBERSHIP PLANS</div>
            <h2 className="display text-[30px] mt-1">选择适合你的时长</h2>
          </div>
          <span className="text-[12.5px] text-[#14121c]/45">支持支付宝 / 微信 · 7 天无理由退款</span>
        </div>
        <div className="mt-6 grid grid-cols-4 gap-5">
          {plans.map(p => (
            <button key={p.id} onClick={() => setSelected(p.id)} className={`hard-card p-6 text-left relative hover:-translate-y-1 transition-transform ${p.featured ? 'bg-[#d6ff3f]' : 'bg-white'}`}>
              {p.badge && <span className={`absolute -top-3 right-4 px-2.5 py-1 rounded-full text-[10.5px] font-bold border-2 border-[#14121c] ${p.featured ? 'bg-[#14121c] text-white' : 'bg-[#ff5a5f] text-white'}`}>{p.badge}</span>}
              <div className="text-[11.5px] text-[#14121c]/50">{p.desc}</div>
              <div className="display text-[24px] mt-1">{p.name}</div>
              <div className="mt-4 flex items-end gap-1">
                <span className="text-[15px] font-bold mb-1">¥</span>
                <span className="display text-[42px] leading-none">{p.price}</span>
                <span className="text-[12px] text-[#14121c]/50 mb-1">{p.unit}</span>
              </div>
              <div className="mt-2 text-[11.5px] text-[#14121c]/50">{p.note || '—'}</div>
              <div className="mt-5 space-y-2.5">
                {p.perks.map(perk => (
                  <div key={perk} className="flex items-center gap-2 text-[12px]"><I name="ph:check-circle-fill" className="text-[#5b3df5] text-sm shrink-0" /> {perk}</div>
                ))}
              </div>
              <div className={`btn-hard mt-6 w-full py-2.5 text-[12.5px] font-bold block text-center ${p.featured ? 'bg-[#14121c] text-white' : 'bg-white'}`}>
                {state.isVip && selected === p.id ? '当前方案' : `选择${p.name}`}
              </div>
            </button>
          ))}
        </div>
        <div className="mt-6 hard-card p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#d6ff3f] border-2 border-[#14121c] grid place-items-center shrink-0"><I name="ph:shopping-cart-fill" className="text-xl" /></div>
            <div>
              <div className="font-bold text-[13.5px]">{sel ? `已选：${sel.name} · ¥${sel.price}` : '请先选择会员方案'}</div>
              <div className="text-[11.5px] text-[#14121c]/50 mt-0.5">开通后全站资源免积分查看，立即生效</div>
            </div>
          </div>
          <button onClick={() => setVip()} className="btn-hard bg-[#14121c] text-white px-6 py-3 text-[13.5px] font-bold flex items-center gap-2">
            <I name="ph:crown-simple-fill" className="text-[#d6ff3f]" /> {state.isVip ? 'VIP 生效中' : 'VIP 由管理员授予'}
          </button>
          <p className="mt-3 text-[11.5px] text-[#14121c]/55">本站不接在线支付，VIP 由管理员在后台授予，可设置到期时间 / 续期 / 永久</p>
        </div>
        {state.isVip && <p className="mt-3 text-[12px] text-[#5b3df5] font-bold flex items-center gap-1.5"><I name="ph:check-circle-fill" /> VIP 已生效，资源详情页点击「查看链接」即可免积分获取提取码。<Link className="underline" to="/resources">立即体验 →</Link></p>}
      </section>

      <section id="compare" className="mt-12">
        <h2 className="display text-[30px]">会员权益对比</h2>
        <div className="mt-5 hard-card overflow-hidden">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="bg-[#14121c] text-white">
                <th className="text-left px-6 py-4 font-bold">权益项</th>
                <th className="px-6 py-4 font-bold w-40">普通用户</th>
                <th className="px-6 py-4 font-bold w-40 bg-[#d6ff3f] text-[#14121c]">VIP 会员</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['查看资源提取码', '需消耗积分', '全站免费'],
                ['每日高速下载', '10 次', '无限次'],
                ['求资源发帖', '普通排队', '优先展示'],
                ['签到积分', '5-30 / 天', '×2 倍'],
                ['专属客服', '—', '1v1 找片'],
                ['补签卡', '任务兑换', '每月 2 张'],
              ].map((row, i) => (
                <tr key={i} className="border-b border-[#14121c]/10 last:border-0">
                  <td className="px-6 py-3.5 font-semibold">{row[0]}</td>
                  <td className="px-6 py-3.5 text-center text-[#14121c]/55">{row[1]}</td>
                  <td className="px-6 py-3.5 text-center bg-[#f8ffe8] font-bold">{row[2]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-12 hard-card p-6 bg-[#e2dbff]">
        <h2 className="display text-[22px] flex items-center gap-2"><I name="ph:question-fill" className="text-[#5b3df5]" /> 常见问题</h2>
        <div className="mt-4 grid grid-cols-2 gap-5">
          {[
            ['开通后还需要积分吗？', `不需要。VIP 期间全站${resourceCount === null ? '' : ` ${Number(resourceCount).toLocaleString()} 个`}资源的提取码都可以直接查看，无需消耗积分。`],
            ['可以随时退款吗？', '支持 7 天无理由退款，退款后 VIP 权益立即失效，已兑换的提取码不受影响。'],
            ['年卡到期后怎么办？', '年卡有效期一年，到期后可续期或重新开通；开通期间权益不打折。'],
            ['VIP 求片真的更快吗？', 'VIP 的求助帖会置顶展示并带专属标识，通常响应时间比普通用户快 2-3 倍。'],
          ].map(([q, a]) => (
            <div key={q} className="rounded-xl bg-white border-2 border-[#14121c] p-4">
              <div className="font-bold text-[13px] flex items-center gap-1.5"><I name="ph:caret-right-fill" className="text-[#5b3df5]" /> {q}</div>
              <p className="text-[12px] text-[#14121c]/60 mt-2 leading-relaxed">{a}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
