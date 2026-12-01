// Semantic icon names → Font Awesome 6 classes (FA is loaded from cdnjs in
// both apps' index.html). A plain object with no React import, so
// packages/tenant-config/test-tenant-config.mjs can check every tenant's
// status icons against it.
export const ICON_NAMES = {
  check: 'fa-check',
  'check-circle': 'fa-circle-check',
  clock: 'fa-clock',
  'x-circle': 'fa-circle-xmark',
  upload: 'fa-upload',
  'file-check': 'fa-file-circle-check',
  file: 'fa-file',
  'file-alert': 'fa-file-circle-exclamation',
  bell: 'fa-bell',
  'chevron-left': 'fa-chevron-left',
  'chevron-right': 'fa-chevron-right',
  'chevron-down': 'fa-chevron-down',
  close: 'fa-xmark',
  home: 'fa-house',
  folder: 'fa-folder-open',
  wallet: 'fa-wallet',
  alert: 'fa-triangle-exclamation',
  info: 'fa-circle-info',
  eye: 'fa-eye',
  'eye-off': 'fa-eye-slash',
  spinner: 'fa-spinner',
  chat: 'fa-comment-dots',
  user: 'fa-circle-user',
  'sign-out': 'fa-arrow-right-from-bracket',
} as const

export type IconName = keyof typeof ICON_NAMES
