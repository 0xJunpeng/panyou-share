import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../store'
import { TASKS, CHECKIN_REWARDS } from '../data'
import I from '../components/Icon'

export default function Tasks() {
  const { state, checkin, showToast } = useStore()
  const [tab, setTab] = useState(0)
  const doneCount = state.checkinDays.filter(Boolean).length
  const nextIdx = state.checkinDays.indexOf(false)
  const streakDays = 3

  return (
    <>
      <div className="bg-[#14121c] text-[#fffaf0] -mx-6 px-6 py-2.5 flex items-center justify-between gap-4 text-[12px]">
        <div className="flex items-center gap-2 min-w-0"><I name="ph:info-fill" className="text-[#d6ff3f] shrink-0" /> <span className="truncate">连续签到奖励递增，断签一天从第 1 天重新开始计算</span></div>
        <div className="hidden sm:flex gap-4 shrink-0"><span>解答求片 +40 积分</span><span>VIP 全站免积分</span></div>
      </div>

      <section className="mt-7">
        <div className="flex items-center gap-2 text-[12px] text-[#14121c]/45">
          <Link className="hover:text-[#5b3df5]" to="/">首页</Link><I name="ph:caret-right" /><span className="text-[#14121c]/70">签到积分中心</span>
        </div>
        <h1 className="display text-[38px] mt-2 leading-tight">签到赚积分，链接随便拿</h1>
        <p className="text-[13.5px] text-[#14121c]/55 mt-2">签到、分享、解答、邀请四路积分并行，攒够 30 分就能兑换一个热门资源</p>
      </section>

      <div className="mt-6 flex items-center gap-2">
        {['签到 & 积分', '任务中心', '邀请推广'].map((t, i) => (
          <button key={t} onClick={() => setTab(i)} className={`btn-hard px-5 py-2.5 text-[13px] font-bold ${tab === i ? 'bg-[#14121c] text-white' : 'bg-white'}`}>{t}</button>
        ))}
      </div>

      {tab === 0 && (
        <>
          <div className="mt-5 grid grid-cols-4 gap-5">
            <div className="hard-card p-5 bg-[#14121c] text-white border-[#14121c] relative overflow-hidden">
              <div className="absolute -right-6 -bottom-6 w-24 h-24 rounded-full bg-[#d6ff3f]/20" />
              <div className="text-[11.5px] text-white/60 relative z-10">我的可用积分</div>
              <div className="display text-[40px] leading-tight relative z-10">{state.points.toLocaleString()}</div>
              <div className="text-[11.5px] text-[#d6ff3f] relative z-10">约可兑换 {Math.floor(state.points / 30)} 个热门资源</div>
            </div>
            <div className="hard-card p-5">
              <div className="text-[11.5px] text-[#14121c]/55 flex items-center justify-between">连续签到 <I name="ph:fire-fill" className="text-[#ff5a5f] text-lg" /></div>
              <div className="display text-[40px] leading-tight">{streakDays}<span className="text-[18px]">天</span></div>
              <div className="text-[11.5px] text-[#14121c]/45">最长为 7 天一个循环</div>
            </div>
            <div className="hard-card p-5">
              <div className="text-[11.5px] text-[#14121c]/55 flex items-center justify-between">本月累计获得 <I name="ph:chart-line-up-fill" className="text-[#5b3df5] text-lg" /></div>
              <div className="display text-[40px] leading-tight">{state.myStats?.monthPoints ?? 0}</div>
              <div className="text-[11.5px] text-[#14121c]/45">上月获得 {state.myStats?.lastMonthPoints ?? 0} 积分</div>
            </div>
            <div className="hard-card p-5">
              <div className="text-[11.5px] text-[#14121c]/55 flex items-center justify-between">可直接兑换 <I name="ph:gift-fill" className="text-[#ff5a5f] text-lg" /></div>
              <div className="display text-[40px] leading-tight">{state.myStats?.freeResources ?? 0}</div>
              <div className="text-[11.5px] text-[#14121c]/45">个资源无需积分</div>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-6 items-start">
            <div className="hard-card p-6">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-[11px] tracking-[0.16em] text-[#14121c]/45 font-bold">DAILY CHECK-IN</div>
                  <h2 className="display text-[28px] mt-1">连续签到第 {doneCount} 天</h2>
                  <p className="text-[12.5px] text-[#14121c]/55 mt-1">第 7 天可获得 30 积分宝箱，断签将从第 1 天重新计算</p>
                </div>
                <div className="text-center rounded-xl bg-[#fff3cd] border-2 border-[#14121c] px-3 py-2">
                  <div className="text-[10.5px] text-[#14121c]/55">今日可得</div>
                  <div className="display text-[20px] text-[#e0a100]">+{nextIdx === -1 ? 30 : CHECKIN_REWARDS[nextIdx]}</div>
                </div>
              </div>
              <div className="mt-6 flex gap-1 sm:gap-2">
                {state.checkinDays.map((done, i) => (
                  <div key={i} className={`flex-1 min-w-0 rounded-xl border-2 py-2 sm:py-3 text-center ${done ? 'bg-[#d6ff3f] border-[#14121c]' : i === nextIdx ? 'bg-white border-[#14121c] border-dashed' : 'bg-[#f5f3ec] border-[#14121c]/20'}`}>
                    <div className="text-[10.5px] text-[#14121c]/55">第{i + 1}天</div>
                    <div className="text-[18px] my-1">{done ? <I name="ph:check-circle-fill" /> : i === 6 ? <I name="ph:gift-fill" className="text-[#ff5a5f]" /> : <I name="ph:cloud-fill" className="text-[#14121c]/25" />}</div>
                    <div className="text-[11px] font-bold">+{CHECKIN_REWARDS[i]}</div>
                  </div>
                ))}
              </div>
              <button onClick={checkin} disabled={nextIdx === -1} className="btn-hard mt-5 w-full bg-[#d6ff3f] py-3.5 text-[14px] font-bold flex items-center justify-center gap-2">
                <I name="ph:calendar-check-fill" className="text-lg" />
                {nextIdx === -1 ? '本周已签满 · 明日再来' : `立即签到 · 领取 ${CHECKIN_REWARDS[nextIdx]} 积分`}
              </button>
              <button onClick={() => showToast('补签卡已使用，连续签到天数 +1')} className="btn-hard mt-3 w-full bg-white py-2.5 text-[12.5px] font-bold">模拟断签</button>
              <div className="mt-4 rounded-xl border-2 border-dashed border-[#14121c]/20 bg-[#fff9e6] px-4 py-3 flex items-start gap-2 text-[11.5px] text-[#14121c]/60 leading-relaxed">
                <I name="ph:info-fill" className="text-[#e0a100] text-base shrink-0 mt-0.5" />
                演示说明：点击「立即签到」可看到连续天数与积分变化。真实站点以每日 00:00 的服务器时间为准，补签卡可在任务中心兑换。
              </div>
              <div className="mt-4 rounded-xl bg-[#e2dbff] border-2 border-[#14121c] p-4 flex items-center justify-between">
                <div>
                  <div className="font-bold text-[13px] flex items-center gap-1.5"><I name="ph:ticket-fill" className="text-[#5b3df5]" /> 补签卡 × 2</div>
                  <div className="text-[11.5px] text-[#14121c]/55 mt-0.5">断签后 24 小时内使用，可恢复连续天数</div>
                </div>
                <button onClick={() => showToast('补签卡已使用')} className="btn-hard bg-white px-4 py-2 text-[12px] font-bold">使用一张</button>
              </div>
            </div>

            <div className="hard-card p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="display text-[22px]">积分明细</h2>
                <Link className="text-[12.5px] font-bold text-[#5b3df5] hover:underline" to="/profile?tab=history">查看全部 →</Link>
              </div>
              <div className="space-y-3">
                {state.history.slice(0, 6).map(h => (
                  <div key={h.id} className="flex items-center justify-between py-2.5 border-b border-dashed border-[#14121c]/15 last:border-0">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold truncate">{h.title}</div>
                      <div className="text-[11px] text-[#14121c]/40 mt-0.5">{h.date}</div>
                    </div>
                    <span className={`text-[14px] font-black shrink-0 ml-3 ${h.points > 0 ? 'text-[#3b8f2e]' : 'text-[#ff5a5f]'}`}>{h.points > 0 ? '+' : ''}{h.points}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {tab === 1 && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-6 items-start">
          <div className="hard-card p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="display text-[22px]">今日任务</h2>
              <span className="text-[12px] text-[#14121c]/45">今日签到 {state.checkedToday ? '已完成' : '未完成'}</span>
            </div>
            <div className="space-y-3">
              {TASKS.map(t => (
                <div key={t.id} className="flex items-center gap-4 p-4 rounded-2xl border-2 border-[#14121c]/15 hover:border-[#14121c] transition-colors">
                  <div className={`w-10 h-10 rounded-xl border-2 border-[#14121c] grid place-items-center shrink-0 ${t.done ? 'bg-[#f1f0ec]' : 'bg-[#d6ff3f]'}`}>
                    <I name={t.icon} className="text-lg" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-[13.5px]">{t.title}</div>
                    <div className="text-[11.5px] text-[#14121c]/50 mt-0.5">{t.desc}</div>
                  </div>
                  <span className="text-[12.5px] font-bold text-[#e0a100]">{t.points}</span>
                  <button onClick={() => t.done ? showToast('这个任务今天已经完成啦') : (t.id === 't1' ? checkin() : showToast('任务已完成，积分已到账'))}
                    className={`btn-hard px-4 py-2 text-[12px] font-bold shrink-0 ${t.done ? 'bg-[#f1f0ec] text-[#14121c]/40' : 'bg-[#d6ff3f]'}`}>{t.done ? '已完成' : t.action}</button>
                </div>
              ))}
            </div>
          </div>
          <div className="hard-card p-5 bg-[#d6ff3f]">
            <h3 className="font-bold text-[14.5px] flex items-center gap-1.5"><I name="ph:lightning-fill" /> 每日上限</h3>
            <p className="text-[12px] text-[#14121c]/70 mt-2 leading-relaxed">每日通过任务最多可获得 200 积分，签到积分不计入上限。连续完成全部任务额外奖励 +50。</p>
          </div>
        </div>
      )}

      {tab === 2 && (
        <>
          <section className="mt-6 rounded-[26px] border-2 border-[#14121c] bg-[#14121c] text-white p-6 sm:p-8 relative overflow-hidden">
            <div className="absolute -right-10 -top-12 w-48 h-48 rounded-full bg-[#d6ff3f]/20" />
            <div className="absolute -left-8 -bottom-12 w-40 h-40 rounded-full bg-[#5b3df5]/40" />
            <div className="relative z-10">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#d6ff3f] text-[#14121c] text-[11px] font-bold mb-4">
                <I name="ph:sparkle-fill" /> 邀请有礼 · 上不封顶
              </div>
              <h2 className="display text-[28px] sm:text-[34px] leading-tight">拉个朋友来<br/><span className="text-[#d6ff3f]">两人各得 50 积分</span></h2>
              <p className="text-[13px] text-white/70 mt-3 max-w-[460px]">好友通过你的专属链接注册，双方立刻各得 50 积分。好友每分享一个资源，你还能再拿 10 积分奖励。</p>
              <div className="mt-5 flex flex-wrap gap-3">
                <div className="rounded-xl bg-white/10 border border-white/20 px-4 py-2.5">
                  <div className="display text-[20px] text-[#d6ff3f]">50</div>
                  <div className="text-[10.5px] text-white/60">好友注册奖励</div>
                </div>
                <div className="rounded-xl bg-white/10 border border-white/20 px-4 py-2.5">
                  <div className="display text-[20px] text-[#d6ff3f]">10</div>
                  <div className="text-[10.5px] text-white/60">好友分享返佣</div>
                </div>
                <div className="rounded-xl bg-white/10 border border-white/20 px-4 py-2.5">
                  <div className="display text-[20px] text-[#d6ff3f]">∞</div>
                  <div className="text-[10.5px] text-white/60">邀请人数不限</div>
                </div>
              </div>
            </div>
          </section>

          <div className="mt-5 grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-5 items-start">
            <div className="hard-card p-5 sm:p-6">
              <h3 className="display text-[20px] flex items-center gap-2"><I name="ph:link-fill" className="text-[#5b3df5]" /> 你的专属邀请链接</h3>
              <p className="text-[12.5px] text-[#14121c]/55 mt-1.5">复制发给朋友，注册后奖励自动到账</p>
              <div className="mt-4 flex flex-col sm:flex-row gap-2">
                <div className="flex-1 min-w-0 rounded-xl border-2 border-dashed border-[#14121c]/30 bg-[#f5f3ec] px-3.5 py-3 flex items-center">
                  <span className="text-[12px] sm:text-[13px] font-mono truncate w-full">https://panyou.link/invite/PANYOU4</span>
                </div>
                <button onClick={() => { navigator.clipboard?.writeText('https://panyou.link/invite/PANYOU4'); showToast('邀请链接已复制，快发给朋友吧') }}
                  className="btn-hard bg-[#d6ff3f] px-5 py-3 text-[13px] font-bold flex items-center justify-center gap-2 shrink-0">
                  <I name="ph:copy-fill" /> 复制链接
                </button>
              </div>
              <div className="mt-4 rounded-xl bg-[#eef7d0] border-2 border-[#14121c] p-4 flex items-start gap-3">
                <I name="ph:info-fill" className="text-[#5b3df5] text-lg shrink-0 mt-0.5" />
                <p className="text-[12px] text-[#14121c]/70 leading-relaxed">小提示：把链接发到资源交流群或朋友圈，配上一句"这个站找片很全"，成功率更高哦。</p>
              </div>
            </div>

            <div className="hard-card p-5 sm:p-6">
              <h3 className="display text-[20px] flex items-center gap-2"><I name="ph:list-numbers-fill" className="text-[#ff5a5f]" /> 邀请三步走</h3>
              <div className="mt-4 space-y-4">
                {[
                  { n: '1', icon: 'ph:copy-fill', title: '复制专属链接', desc: '点击上方按钮复制你的邀请链接' },
                  { n: '2', icon: 'ph:share-network-fill', title: '分享给好友', desc: '发给想找资源的朋友，微信/QQ 均可' },
                  { n: '3', icon: 'ph:gift-fill', title: '坐等积分到账', desc: '好友注册成功，双方各得 50 积分' },
                ].map(s => (
                  <div key={s.n} className="flex items-start gap-3">
                    <div className="w-9 h-9 shrink-0 rounded-xl bg-[#d6ff3f] border-2 border-[#14121c] grid place-items-center text-[14px] font-black">{s.n}</div>
                    <div className="min-w-0">
                      <div className="font-bold text-[13px] flex items-center gap-1.5"><I name={s.icon} className="text-[#5b3df5]" /> {s.title}</div>
                      <div className="text-[11.5px] text-[#14121c]/55 mt-0.5">{s.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="hard-card p-5 sm:p-6 mt-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="display text-[20px] flex items-center gap-2"><I name="ph:users-three-fill" className="text-[#5b3df5]" /> 我的邀请记录</h3>
              <span className="text-[12px] text-[#14121c]/50">已邀请 <b className="text-[#14121c]">3</b> 位好友 · 累计 +180 积分</span>
            </div>
            <div className="space-y-2">
              {[
                { name: '@小饼干', date: '11-26 20:14', pts: 50, status: '已注册' },
                { name: '@夜航船', date: '11-24 15:30', pts: 50, status: '已注册' },
                { name: '@wanderer', date: '11-20 09:22', pts: 80, status: '已注册 · 含分享奖励' },
              ].map(f => (
                <div key={f.name} className="flex items-center gap-3 p-3 rounded-xl border-2 border-[#14121c]/15">
                  <div className="w-9 h-9 rounded-full bg-[#e2dbff] border-2 border-[#14121c] grid place-items-center text-[12px] font-bold shrink-0">{f.name.slice(1,2)}</div>
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-[13px] truncate">{f.name}</div>
                    <div className="text-[11px] text-[#14121c]/45 mt-0.5">{f.date} · {f.status}</div>
                  </div>
                  <span className="text-[13px] font-black text-[#3b8f2e] shrink-0">+{f.pts}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </>
  )
}
