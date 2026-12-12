import React, { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../store'
import { authApi } from '../api/public'
import { errorMessage } from '../api/client'
import I from '../components/Icon'

export default function Login() {
  const { login, register, changePassword, authed, showToast, logout } = useStore()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [mode, setMode] = useState(params.get('mode') === 'register' ? 'register' : 'login')
  const [form, setForm] = useState({
    username: '', password: '', confirm: '', nickname: '', inviteCode: '',
    oldPassword: '', newPassword: '', email: '', emailCode: '',
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [captcha, setCaptcha] = useState(null)
  const [captchaAnswer, setCaptchaAnswer] = useState('')
  const [sendingCode, setSendingCode] = useState(false)
  const [codeSent, setCodeSent] = useState(false)
  const [devCode, setDevCode] = useState('')
  const [outboxHint, setOutboxHint] = useState('')
  const [cooldown, setCooldown] = useState(0)
  // 登录方式：username（用户名）或 email（邮箱），二选一
  const [loginBy, setLoginBy] = useState('username')

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const loadCaptcha = useCallback(async () => {
    try {
      const d = await authApi.captcha()
      setCaptcha(d)
      setCaptchaAnswer('')
    } catch (e) {
      setErr('人机验证码加载失败：' + errorMessage(e))
    }
  }, [])

  useEffect(() => {
    if (mode === 'register') loadCaptcha()
  }, [mode, loadCaptcha])

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const t = setTimeout(() => setCooldown(c => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const sendEmailCode = async () => {
    setErr('')
    if (!form.email.trim()) { setErr('请先填写邮箱地址'); return }
    if (!captchaAnswer.trim()) { setErr('请先输入图中的人机验证码'); return }
    if (!captcha?.id) { await loadCaptcha(); return }
    setSendingCode(true)
    try {
      const d = await authApi.sendEmailCode({
        email: form.email.trim(),
        purpose: 'REGISTER',
        captchaId: captcha.id,
        captchaAnswer: captchaAnswer.trim(),
      })
      setCodeSent(true)
      setDevCode(d.devCode || '')
      setOutboxHint(d.outboxHint || '')
      setCooldown(60)
      if (d.devCode) set('emailCode', d.devCode)
      showToast('验证码已发送，请查收邮箱')
      await loadCaptcha()
    } catch (e) {
      setErr(errorMessage(e))
      await loadCaptcha()
    } finally {
      setSendingCode(false)
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      if (mode === 'login') {
        const ident = form.username.trim()
        if (loginBy === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ident)) {
          setErr('请输入正确的邮箱地址'); return
        }
        const r = await login(ident, form.password)
        if (!r.ok) { setErr(r.error); return }
        if (r.mustChangePassword) {
          setMode('password')
          setErr('首次登录需要修改密码')
          return
        }
        navigate(params.get('next') || '/profile')
      } else if (mode === 'register') {
        if (!form.email.trim()) { setErr('请填写邮箱地址'); return }
        if (!form.emailCode.trim()) { setErr('请填写邮箱验证码'); return }
        if (form.password !== form.confirm) { setErr('两次输入的密码不一致'); return }
        const r = await register({
          username: form.username.trim(),
          password: form.password,
          nickname: form.nickname.trim() || undefined,
          inviteCode: form.inviteCode.trim() || undefined,
          email: form.email.trim(),
          code: form.emailCode.trim(),
        })
        if (!r.ok) { setErr(r.error); return }
        navigate('/profile')
      } else {
        const r = await changePassword(form.oldPassword, form.newPassword)
        if (!r.ok) { setErr(r.error); return }
        setMode('login')
        setErr('密码已更新，请重新登录')
      }
    } finally { setBusy(false) }
  }

  const inputCls = 'w-full mt-1.5 px-4 py-3 rounded-xl border-2 border-[#14121c] bg-white text-[14px] outline-none focus:bg-[#fffbe6]'
  const captchaSrc = captcha?.svg
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(captcha.svg)}`
    : ''

  return (
    <div className="mt-8 grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-8 items-start">
      <section className="hard-card p-7 sm:p-10 bg-[#fff9e6]">
        <div className="text-[11px] tracking-[0.18em] font-bold text-[#14121c]/45">PANYOU CIRCLE</div>
        <h1 className="display text-[38px] sm:text-[46px] leading-tight mt-2">加入盘友圈<br />一起分享好资源</h1>
        <p className="mt-4 text-[14px] text-[#14121c]/60 leading-relaxed max-w-[520px]">
          登录后可签到赚积分、兑换提取码、收藏片单、发布资源与求资源。
          积分、签到、兑换全部由服务端事务结算，安全可靠。
        </p>
        <div className="mt-7 flex flex-wrap gap-2">
          {[['每日签到', '+5 ~ +30'], ['发布资源', '+30'], ['回答被采纳', '+40'], ['邀请好友', '+50']].map(([a, b]) => (
            <span key={a} className="px-3 py-2 rounded-xl bg-white border-2 border-[#14121c] text-[12px] font-bold flex items-center gap-2">
              {a} <span className="text-[#5b3df5]">{b}</span>
            </span>
          ))}
        </div>
        <div className="mt-8 p-4 rounded-xl bg-[#d6ff3f] border-2 border-[#14121c] text-[12.5px] font-semibold leading-relaxed">
          <I name="ph:shield-check-fill" className="mr-1.5" />
          注册需通过邮箱验证码 + 人机验证；提取码仅在服务端加密保存，兑换成功后才下发。
        </div>
      </section>

      <section className="hard-card p-6 sm:p-8">
        <div className="flex gap-2 mb-6">
          {[['login', '登录'], ['register', '注册']].map(([m, label]) => (
            <button key={m} onClick={() => { setMode(m); setErr('') }}
              className={`flex-1 py-2.5 rounded-xl border-2 border-[#14121c] text-[13px] font-bold ${mode === m ? 'bg-[#14121c] text-white' : 'bg-white'}`}>
              {label}
            </button>
          ))}
        </div>
        <h2 className="display text-[24px]">
          {mode === 'login' ? '欢迎回来' : mode === 'register' ? '创建账号' : '修改密码'}
        </h2>
        <p className="text-[12px] text-[#14121c]/50 mt-1">
          {mode === 'password' ? '首次登录必须修改初始密码'
            : mode === 'register' ? '邮箱验证码 + 人机验证，验证通过后才能建号'
            : '用户名或注册邮箱均可登录'}
        </p>

        <form onSubmit={submit} className="mt-5 space-y-4">
          {/* ---------------- 注册：邮箱与人机验证 ---------------- */}
          {mode === 'register' && (
            <>
              <label className="block text-[12.5px] font-bold">邮箱地址
                <input type="email" className={inputCls} value={form.email}
                  onChange={e => set('email', e.target.value)} placeholder="you@example.com"
                  autoComplete="email" required />
              </label>

              <div className="rounded-xl border-2 border-[#14121c] bg-white p-3">
                <div className="text-[12.5px] font-bold mb-2 flex items-center gap-1.5">
                  <I name="ph:robot-fill" /> 人机验证
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="border-2 border-[#14121c] rounded-lg overflow-hidden bg-white shrink-0">
                    {captchaSrc
                      ? <img src={captchaSrc} alt="人机验证码图形" className="block w-[210px] max-w-full h-[66px]" />
                      : <div className="w-[210px] max-w-full h-[66px] grid place-items-center text-[11px] text-[#14121c]/40">加载中…</div>}
                  </div>
                  <button type="button" onClick={loadCaptcha}
                    className="px-3 py-2 rounded-lg border-2 border-[#14121c] bg-[#fffbe6] text-[12px] font-bold hover:bg-[#d6ff3f]">
                    换一张
                  </button>
                </div>
                <input className="w-full mt-3 px-3 py-2.5 rounded-lg border-2 border-[#14121c] bg-white text-[14px] font-mono tracking-[0.2em] outline-none focus:bg-[#fffbe6]"
                  value={captchaAnswer} onChange={e => setCaptchaAnswer(e.target.value)}
                  placeholder="输入图中 5 位字符" maxLength={8} autoComplete="off" />
              </div>

              <button type="button" onClick={sendEmailCode} disabled={sendingCode || cooldown > 0}
                className="w-full py-2.5 rounded-xl border-2 border-[#14121c] bg-[#d6ff3f] text-[13px] font-bold disabled:opacity-60">
                {sendingCode ? '发送中…' : cooldown > 0 ? `重新发送（${cooldown}s）` : '发送邮箱验证码'}
              </button>

              {codeSent && (
                <div className="rounded-xl bg-[#e7f7cf] border-2 border-[#14121c] px-3 py-2.5 text-[12px] leading-relaxed">
                  <div className="font-bold">验证码已发送到 {form.email.trim()}</div>
                  {outboxHint && <div className="mt-1 text-[11px] text-[#14121c]/55">{outboxHint}</div>}
                </div>
              )}

              <label className="block text-[12.5px] font-bold">邮箱验证码
                <input className={inputCls + ' font-mono tracking-[0.3em]'} value={form.emailCode}
                  onChange={e => set('emailCode', e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6 位数字" inputMode="numeric" maxLength={6} required />
              </label>

              <div className="flex items-center gap-3 pt-1">
                <div className="h-[2px] flex-1 bg-[#14121c]/15" />
                <span className="text-[11px] font-bold text-[#14121c]/40">账号信息</span>
                <div className="h-[2px] flex-1 bg-[#14121c]/15" />
              </div>
            </>
          )}

          {mode === 'login' && (
            <div className="flex gap-2">
              {[['username', '用户名登录'], ['email', '邮箱登录']].map(([v, label]) => (
                <button key={v} type="button" onClick={() => { setLoginBy(v); set('username', ''); setErr('') }}
                  className={`flex-1 py-2 rounded-xl border-2 border-[#14121c] text-[12px] font-bold ${loginBy === v ? 'bg-[#14121c] text-white' : 'bg-white'}`}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {mode !== 'password' && (
            <label className="block text-[12.5px] font-bold">{mode === 'login' && loginBy === 'email' ? '邮箱地址' : '用户名'}
              <input className={inputCls} value={form.username} onChange={e => set('username', e.target.value)}
                type={mode === 'login' && loginBy === 'email' ? 'email' : 'text'}
                placeholder={mode === 'register' ? '3–20 位，中英文数字下划线' : loginBy === 'email' ? '注册时绑定的邮箱' : '用户名'}
                minLength={mode === 'register' ? 3 : undefined} maxLength={mode === 'register' ? 20 : undefined}
                required autoComplete="username" />
            </label>
          )}
          {mode === 'register' && (
            <label className="block text-[12.5px] font-bold">昵称（可选）
              <input className={inputCls} value={form.nickname} onChange={e => set('nickname', e.target.value)} placeholder="展示给其他盘友的名字" />
            </label>
          )}
          {mode === 'password' && (
            <label className="block text-[12.5px] font-bold">当前密码
              <input type="password" className={inputCls} value={form.oldPassword} onChange={e => set('oldPassword', e.target.value)} required />
            </label>
          )}
          <label className="block text-[12.5px] font-bold">{mode === 'password' ? '新密码' : '密码'}
            <input type="password" className={inputCls}
              value={mode === 'password' ? form.newPassword : form.password}
              onChange={e => set(mode === 'password' ? 'newPassword' : 'password', e.target.value)}
              placeholder="至少 8 位" minLength={8} required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </label>
          {mode === 'register' && (
            <>
              <label className="block text-[12.5px] font-bold">确认密码
                <input type="password" className={inputCls} value={form.confirm} onChange={e => set('confirm', e.target.value)} required />
              </label>
              <label className="block text-[12.5px] font-bold">邀请码（可选）
                <input className={inputCls} value={form.inviteCode} onChange={e => set('inviteCode', e.target.value)} placeholder="填写好友邀请码，双方都有奖励" />
              </label>
            </>
          )}

          {err && <div className="rounded-xl bg-[#ffd9da] border-2 border-[#ff5a5f] px-3 py-2 text-[12px] font-semibold text-[#c93136]">{err}</div>}

          <button disabled={busy} className="btn-hard w-full bg-[#d6ff3f] py-3 text-[14px] font-bold disabled:opacity-60">
            {busy ? '处理中…' : mode === 'login' ? '登录' : mode === 'register' ? '验证并注册' : '确认修改'}
          </button>
        </form>

        {authed && mode !== 'password' && (
          <button onClick={async () => { await logout(); showToast('已退出登录') }}
            className="mt-4 w-full text-[12px] font-semibold text-[#14121c]/50 hover:text-[#5b3df5]">
            已登录其它账号？点击退出
          </button>
        )}
        <Link to="/" className="block mt-5 text-center text-[12px] font-semibold text-[#14121c]/45 hover:text-[#5b3df5]">← 返回首页随便逛逛</Link>
      </section>
    </div>
  )
}
