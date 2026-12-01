import type { ReactNode } from 'react'
import { activeTenant } from '../../tenant-config'
import { Icon } from './Icon'
import type { IconName } from './iconNames'

export type StatusTone = 'verified' | 'pending' | 'rejected' | 'missing'

type StatusPillProps = {
  tone: StatusTone
  /** The word. Colour + icon + word, never colour alone (spec §5.6). */
  children: ReactNode
  className?: string
}

export function StatusPill({ tone, children, className }: StatusPillProps) {
  // Icon names are checked against ICON_NAMES by test-tenant-config.mjs.
  const icon = activeTenant().color.status[tone].icon as IconName
  return (
    <span className={['ui-status-pill', `ui-status-pill--${tone}`, className ?? ''].filter(Boolean).join(' ')}>
      <Icon name={icon} />
      <span>{children}</span>
    </span>
  )
}
