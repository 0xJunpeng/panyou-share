import React, { useState, useEffect } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../store'
import { publicApi, meApi } from '../api/public'
import I from '../components/Icon'

// 与 /links/categories 保持一致；详情页只做展示，接口失败也不影响可读性
const CAT_NAMES = {
  tools: '实用工具', learn: '学习资源', video: '影音娱乐', read: '阅读写作',
  dev: '开发技术', community: '社区论坛', news: '资讯情报', other: '其他好站',
}

export default function LinksDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { showToast } = useStore()
  const [d, setD] = useState(null)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    let alive = true
    setD(null); setNotFound(false)
    publicApi.link(id)
      .then(x => { if (alive) setD(x) })
      .catch(() => { if (alive) setNotFound(true) })
    return () => { alive = false }
  }, [id])

  if (notFound) {
    return (
      <div className="hard-card p-14 text-center mt-10">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-[#fff3cd] border-2 border-[#14121c] grid place-items-center">
          <I name="ph:link-break" className="text-3xl" />
        </div>
        <h2 className="display text-[22px] mt-4">没有找到这个网站</h2>
        <p className="text-[13px] text-[#14121c]/55 mt-2">它可能已被站长下架，去列表里逛逛别的吧。</p>
        <Link className="btn-hard bg-[#d6ff3f] px-5 py-2.5 text-[13px] font-bold inline-block mt-5" to="/links">返回网站分享</Link>
      </div>
    )
  }
  if (!d) {
    return <div className="hard-card p-14 mt-10 text-center text-[13px] text-[#14121c]/45">正在加载网站…</div>
  }

  const host = d.url
    ? String(d.url).replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]
    : ''

  const remove = async () => {
    if (!window.confirm(`确定下架「${d.title}」吗？该网址之后可以重新分享。`)) return
    try {
      await meApi.deleteLink(d.id)
      showToast('已下架')
      navigate('/links')
    } catch (err) {
      showToast(err?.message || '删除失败')
    }
  }

  return (
    <>
      <div className="mt-6 flex items-center gap-2 text-[12px] text-[#14121c]/45">
        <Link className="hover:text-[#5b3df5]" to="/">首页</Link><I name="ph:caret-right" />
        <Link className="hover:text-[#5b3df5]" to="/links">网站分享</Link><I name="ph:caret-right" />
        <span className="text-[#14121c]/70 truncate">{d.title}</span>
      </div>

      <section className="mt-4 hard-card p-6">
        <div className="flex flex-wrap items-start gap-4">
          <div className="w-16 h-16 rounded-2xl border-2 border-[#14121c] grid place-items-center shrink-0"
            style={{ background: d.color }}>
            <I name={d.icon} className="text-3xl" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-full bg-[#e2dbff] border-2 border-[#14121c] text-[11px] font-bold">
                {CAT_NAMES[d.cat] || d.cat}
              </span>
              <span className="text-[11.5px] text-[#14121c]/45 flex items-center gap-1">
                <I name="ph:cursor-fill" /> {d.clicks} 次访问
              </span>
            </div>
            <h1 className="display text-[30px] leading-tight mt-2 break-words">{d.title}</h1>
            {d.url ? (
              <a href={d.url} target="_blank" rel="noopener noreferrer"
                onClick={() => publicApi.clickLink(d.id).catch(() => {})}
                className="text-[13px] text-[#5b3df5] hover:underline inline-flex items-center gap-1 mt-1.5 break-all">
                <I name="ph:link-fill" className="shrink-0" /> {host}
              </a>
            ) : (
              <div className="text-[12.5px] text-[#14121c]/45 mt-1.5 flex items-center gap-1">
                <I name="ph:article-fill" /> 本条只有图文介绍，没有外链
              </div>
            )}
            <div className="text-[11.5px] text-[#14121c]/45 mt-2">
              由 {d.user} 分享 · {d.time}
              {(d.tags || []).length > 0 && <> · {d.tags.map(t => `#${t}`).join(' ')}</>}
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            {d.canEdit && (
              <>
                <button onClick={() => navigate(`/links/write?edit=${encodeURIComponent(d.id)}`)}
                  className="btn-hard bg-white px-3.5 py-2.5 text-[12.5px] font-bold flex items-center gap-1">
                  <I name="ph:pencil-fill" /> 编辑
                </button>
                <button onClick={remove}
                  className="btn-hard bg-white px-3.5 py-2.5 text-[12.5px] font-bold flex items-center gap-1 hover:!bg-[#ff5a5f] hover:!text-white">
                  <I name="ph:trash-fill" /> 下架
                </button>
              </>
            )}
            {d.url && (
              <a href={d.url} target="_blank" rel="noopener noreferrer"
                onClick={() => publicApi.clickLink(d.id).catch(() => {})}
                className="btn-hard bg-[#d6ff3f] px-4 py-2.5 text-[12.5px] font-bold flex items-center gap-1.5 ml-auto sm:ml-0">
                <I name="ph:arrow-up-right-bold" /> 访问网站
              </a>
            )}
          </div>
        </div>
      </section>

      <section className="mt-5 hard-card p-6">
        <h2 className="display text-[20px] flex items-center gap-2">
          <I name="ph:article-fill" className="text-[#5b3df5]" /> 站长推荐
        </h2>
        {/* 内容已由服务端 sanitize_html 白名单清洗，才允许直接渲染 */}
        {d.desc ? (
          <div className="notice-rich text-[13.5px] leading-relaxed text-[#14121c]/75 mt-4"
            dangerouslySetInnerHTML={{ __html: d.desc }} />
        ) : (
          <p className="text-[13px] text-[#14121c]/45 mt-4">
            {d.url ? '站长还没写详细介绍，点「访问网站」亲自看看吧。' : '站点信息比较简略，作者暂时没有补充更多介绍。'}
          </p>
        )}
      </section>

      <div className="mt-5">
        <Link to="/links" className="text-[13px] font-semibold flex items-center gap-1 hover:gap-2 transition-all w-fit">
          <I name="ph:arrow-left-bold" /> 返回网站分享
        </Link>
      </div>
    </>
  )
}
