import React from 'react'
import { Icon } from '@iconify-icon/react'

export default function I({ name, className = '', ...rest }) {
  return <Icon icon={name} className={className} {...rest} />
}
