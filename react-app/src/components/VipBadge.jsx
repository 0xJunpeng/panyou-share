import React from 'react'

/**
 * VIP 专属标识：钻石图形 + VIP 文字，站点统一的硬描边风格。
 * 是否显示完全由后端实时计算的 vip 字段决定（VIP 过期后接口返回 false，标识自动消失）。
 */
export default function VipBadge({ size = 'sm', title = 'VIP 会员' }) {
  return (
    <span className={`vip-badge ${size === 'lg' ? 'vip-badge-lg' : ''}`} title={title}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 3h12l4 6-10 12L2 9l4-6z" fill="#fff3c4" stroke="#7a4a00" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M6 3l3 6h6l3-6M2 9h20M9 9l3 12 3-12" fill="none" stroke="#7a4a00" strokeWidth="1.3" strokeLinejoin="round" />
      </svg>
      <span>VIP</span>
    </span>
  )
}
