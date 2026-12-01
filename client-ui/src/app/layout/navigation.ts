import type { NavItem } from '../../../../packages/ui-kit/components/navTypes'

// Signed-in client navigation (redesign spec §7.3): three items, the same on
// the desktop sidebar and the phone tab bar. Role gating happens above the
// shell (RequireRole in App.tsx), so items carry no roles.
export const clientNavItems: readonly NavItem[] = [
  { to: '/home', label: 'My funding', icon: 'home' },
  { to: '/documents', label: 'Documents', icon: 'folder' },
  { to: '/loans', label: 'Loans', icon: 'wallet' },
]
