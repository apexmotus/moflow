import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { Icon } from './Icon'
import type { NavItem } from './navTypes'

type SidebarProps = {
  items: readonly NavItem[]
  /** Logo or wordmark, rendered at the top. */
  brand: ReactNode
  /** User block, sign out, etc. */
  footer?: ReactNode
  /** admin: the admin console's 232px darker-sand version (admin plan). */
  variant?: 'client' | 'admin'
  label?: string
}

/** Desktop navigation (spec §7.3): light ground, active item as a white pill. */
export function Sidebar({ items, brand, footer, variant = 'client', label = 'Main' }: SidebarProps) {
  return (
    <aside className={`ui-sidebar ui-sidebar--${variant}`}>
      <div className="ui-sidebar__brand">{brand}</div>
      <nav className="ui-sidebar__nav" aria-label={label}>
        {items.map((item) => (
          <NavLink key={item.to} to={item.to} className="ui-sidebar__item">
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
      {footer ? <div className="ui-sidebar__footer">{footer}</div> : null}
    </aside>
  )
}
