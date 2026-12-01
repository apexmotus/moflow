import { NavLink } from 'react-router-dom'
import { Icon } from './Icon'
import type { NavItem } from './navTypes'

type TabBarProps = {
  items: readonly NavItem[]
  label?: string
}

/**
 * Phone navigation (spec §7.3): fixed to the bottom, 56px targets, icon +
 * label. NavLink sets aria-current="page" on the active item. Hidden from
 * 768px up by CSS; callers also skip rendering it inside /apply.
 */
export function TabBar({ items, label = 'Main' }: TabBarProps) {
  return (
    <nav className="ui-tabbar" aria-label={label}>
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} className="ui-tabbar__item">
          <Icon name={item.icon} />
          <span className="ui-tabbar__label">{item.label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
