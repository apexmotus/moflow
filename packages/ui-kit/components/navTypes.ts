import type { IconName } from './iconNames'

/** One entry in the signed-in navigation (Sidebar and TabBar share it). */
export type NavItem = {
  to: string
  label: string
  icon: IconName
}
