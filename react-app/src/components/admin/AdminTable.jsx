import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { errorMessage } from '../../api/client'
import I from '../Icon'
import { Modal } from './ui'

export default function AdminTable({
  title, subtitle, endpoint, columns, filters = [], sorts = [],
  placeholder = '输入关键词检索', rowKey = 'id',
  selectable = false, bulkActions, extraToolbar, onRowClick, refreshKey = 0,
}) {
  const [sp, setSp] = useSearchParams()
  const key = sp.toString()
  const params = useMemo(() => Object.fromEntries(new URLSearchParams(key).entries()), [key])
  const [qInput, setQInput] = useState(params.q || '')
  const [data, setData] = useState({ items: [], total: 0, page: 1, pageSize: 20 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [showFilters, setShowFilters] = useState(false)
  const [tick, setTick] = useState(0)
  const endpointRef = useRef(endpoint)
  endpointRef.current = endpoint

  const update = (k, v) => {
    const next = new URLSearchParams(sp)
    if (v === '' || v === undefined || v === null) next.delete(k)
    else next.set(k, String(v))
    if (k !== 'page') next.set('page', '1')
    setSp(next, { replace: true })
  }

  // 防抖搜索
  useEffect(() => {
    const t = setTimeout(() => {
      if (qInput !== (params.q || '')) update('q', qInput)
    }, 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qInput])

  useEffect(() => { setQInput(params.q || '') }, [params.q])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    const p = {
      q: params.q || undefined,
      sort: params.sort || undefined,
      page: Number(params.page) || 1,
      pageSize: Number(params.pageSize) || 20,
    }
    // URL 上的任意筛选参数都透传给后端（含日期区间、作者 ID 等）
    Object.entries(params).forEach(([k, v]) => {
      if (!['q', 'sort', 'page', 'pageSize'].includes(k) && v) p[k] = v
    })
    endpointRef.current(p)
      .then(d => { if (!cancelled) { setData(d); setError('') } })
      .catch(e => { if (!cancelled) setError(errorMessage(e)) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick, refreshKey])

  const reload = () => setTick(t => t + 1)
  const page = data.page || 1
  const pageSize = data.pageSize || 20
  const totalPages = Math.max(1, Math.ceil((data.total || 0) / pageSize))
  const allSelected = data.items.length > 0 && data.items.every(r => selected.includes(String(r[rowKey])))
  const toggleAll = () => setSelected(allSelected ? [] : data.items.map(r => String(r[rowKey])))
  const toggleOne = (id) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id])

  const filterBar = (
    <div className="flex flex-wrap gap-2 items-center">
      {filters.map(f => (
        <select key={f.key} value={params[f.key] || ''} onChange={e => update(f.key, e.target.value)}
          className="px-3 py-2 rounded-xl border-2 border-[#14121c] bg-white text-[12px] font-semibold max-w-[150px]">
          <option value="">{f.label}：全部</option>
          {f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ))}
      {sorts.length > 0 && (
        <select value={params.sort || sorts[0].value} onChange={e => update('sort', e.target.value)}
          className="px-3 py-2 rounded-xl border-2 border-[#14121c] bg-white text-[12px] font-semibold max-w-[160px]">
          {sorts.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      )}
      <button onClick={() => { setQInput(''); setSp(new URLSearchParams(), { replace: true }) }}
        className="px-3 py-2 rounded-xl border-2 border-[#14121c] bg-white text-[12px] font-semibold hover:bg-[#fff3cd]">重置</button>
    </div>
  )

  return (
    <section className="mt-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="display text-[24px]">{title}</h2>
          {subtitle && <p className="text-[12px] text-[#14121c]/50 mt-1">{subtitle}</p>}
        </div>
        <div className="text-[12px] font-bold text-[#14121c]/50">共 {data.total ?? 0} 条</div>
      </div>

      <div className="mt-4 hard-card p-4">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="flex-1 relative min-w-0">
            <I name="ph:magnifying-glass-fill" className="absolute left-3 top-1/2 -translate-y-1/2 text-[#14121c]/40" />
            <input value={qInput} onChange={e => setQInput(e.target.value)} placeholder={placeholder}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border-2 border-[#14121c] bg-white text-[13px] outline-none focus:bg-[#fffbe6]" />
          </div>
          <button onClick={() => setShowFilters(v => !v)} className="lg:hidden px-3 py-2 rounded-xl border-2 border-[#14121c] bg-white text-[12px] font-bold">
            {showFilters ? '收起筛选' : '展开筛选'}
          </button>
          <div className="hidden lg:block">{filterBar}</div>
        </div>
        {showFilters && <div className="lg:hidden mt-3">{filterBar}</div>}
        {(extraToolbar || (selectable && bulkActions)) && (
          <div className="mt-3 flex flex-wrap gap-2 items-center">
            {extraToolbar}
            {selectable && selected.length > 0 && bulkActions?.(selected, reload, () => setSelected([]))}
          </div>
        )}
      </div>

      {error && <div className="mt-3 rounded-xl bg-[#ffd9da] border-2 border-[#ff5a5f] px-4 py-3 text-[12.5px] font-semibold text-[#c93136] flex items-center justify-between">
        <span>{error}</span><button onClick={reload} className="underline">重试</button>
      </div>}

      {/* 桌面表格 */}
      <div className="mt-4 hard-card overflow-hidden hidden lg:block">
        <div className="overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="bg-[#14121c] text-white">
                {selectable && <th className="px-3 py-3 w-10"><input type="checkbox" checked={allSelected} onChange={toggleAll} /></th>}
                {columns.map(c => (
                  <th key={c.key} className={`text-left px-3 py-3 font-bold whitespace-nowrap ${c.sort ? 'cursor-pointer select-none' : ''}`}
                    onClick={() => c.sort && update('sort', params.sort === c.sort ? (sorts[0]?.value || 'created_desc') : c.sort)}>
                    {c.label}{c.sort && params.sort === c.sort ? ' ↓' : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={columns.length + (selectable ? 1 : 0)} className="px-4 py-10 text-center text-[#14121c]/45">加载中…</td></tr>}
              {!loading && data.items.length === 0 && <tr><td colSpan={columns.length + (selectable ? 1 : 0)} className="px-4 py-10 text-center text-[#14121c]/45">没有符合条件的数据</td></tr>}
              {!loading && data.items.map((row, i) => (
                <tr key={String(row[rowKey]) || i} className={`border-t-2 border-[#14121c]/10 hover:bg-[#fffbe6] ${onRowClick ? 'cursor-pointer' : ''}`}
                  onClick={() => onRowClick?.(row)}>
                  {selectable && <td className="px-3 py-3" onClick={e => e.stopPropagation()}><input type="checkbox" checked={selected.includes(String(row[rowKey]))} onChange={() => toggleOne(String(row[rowKey]))} /></td>}
                  {columns.map(c => <td key={c.key} className="px-3 py-3 align-middle" onClick={c.stopClick ? e => e.stopPropagation() : undefined}>{c.render ? c.render(row, reload) : row[c.key]}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 手机端卡片 */}
      <div className="mt-4 lg:hidden space-y-3">
        {loading && <div className="hard-card p-8 text-center text-[13px] text-[#14121c]/45">加载中…</div>}
        {!loading && data.items.length === 0 && <div className="hard-card p-8 text-center text-[13px] text-[#14121c]/45">没有符合条件的数据</div>}
        {!loading && data.items.map((row, i) => {
          const primary = columns.find(c => c.primary) || columns[0]
          return (
            <div key={String(row[rowKey]) || i} className="hard-card-sm p-4">
              <div className="flex items-start gap-2">
                {selectable && <input type="checkbox" className="mt-1" checked={selected.includes(String(row[rowKey]))} onChange={() => toggleOne(String(row[rowKey]))} />}
                <div className="min-w-0 flex-1 font-bold text-[13.5px] break-words">{primary.render ? primary.render(row, reload) : row[primary.key]}</div>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5">
                {columns.filter(c => !c.primary && !c.hideOnMobile).map(c => (
                  <div key={c.key} className="min-w-0 text-[11.5px]">
                    <span className="text-[#14121c]/45">{c.label}：</span>
                    <span className="break-words">{c.render ? c.render(row, reload) : String(row[c.key] ?? '—')}</span>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>

      {/* 分页 */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[12px] font-semibold text-[#14121c]/55">
          每页
          <select value={pageSize} onChange={e => { const n = new URLSearchParams(sp); n.set('pageSize', e.target.value); n.set('page', '1'); setSp(n, { replace: true }) }}
            className="px-2 py-1.5 rounded-lg border-2 border-[#14121c] bg-white">
            {[10, 20, 50].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
          条
        </div>
        <div className="flex items-center gap-2">
          <button disabled={page <= 1} onClick={() => update('page', page - 1)} className="px-3 py-1.5 rounded-lg border-2 border-[#14121c] bg-white text-[12px] font-bold disabled:opacity-40">上一页</button>
          <span className="text-[12px] font-bold">第 {page} / {totalPages} 页</span>
          <button disabled={page >= totalPages} onClick={() => update('page', page + 1)} className="px-3 py-1.5 rounded-lg border-2 border-[#14121c] bg-white text-[12px] font-bold disabled:opacity-40">下一页</button>
        </div>
      </div>
    </section>
  )
}

export { Modal }
