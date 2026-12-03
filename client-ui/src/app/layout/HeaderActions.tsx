import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import type { MeResponse } from '../../lib/api'
import { supabase } from '../../lib/supabase'
import { env } from '../../lib/config/env'
import { formatDate } from '../../lib/format'
import { useToast } from '../../components/shared/ToastProvider'
import { collapseNotifications } from '../../features/notifications/notificationCopy'
import { useNotifications } from '../../../../packages/client-core/useNotifications'
import { activeTenant } from '../../../../packages/tenant-config'
import { BottomSheet } from '../../../../packages/ui-kit/components/BottomSheet'
import { Button } from '../../../../packages/ui-kit/components/Button'
import { Icon } from '../../../../packages/ui-kit/components/Icon'
import { NotificationsBell } from '../../../../packages/ui-kit/components/NotificationsBell'

export function notificationsEnabled(): boolean {
  return env.VITE_ENABLE_NOTIFICATIONS === 'true' && activeTenant().features.inAppNotifications
}

/**
 * The bell, in client words (phase 5 §4.7). Rendered in the sidebar from 768px
 * and in the hub header on phones; both read the same cached query.
 */
export function ClientBell({ session }: { session: Session }) {
  const toast = useToast()
  const navigate = useNavigate()
  const enabled = notificationsEnabled()
  const { notifications, markRead } = useNotifications(session.access_token, session.user.id, {
    enabled,
    onMarkReadError: () => toast.push('Could not mark notification as read.', 'error'),
  })
  if (!enabled) return null
  const views = collapseNotifications(notifications)
  return (
    <NotificationsBell
      unread={notifications.length}
      items={views.map((v) => ({ key: v.ids.join(','), title: v.title, body: v.body, to: v.to, when: formatDate(v.createdAt) }))}
      onOpenItem={(item) => {
        // A collapsed row stands for several notifications: clear them all.
        const view = views.find((v) => v.ids.join(',') === item.key)
        view?.ids.forEach((id) => markRead(id))
        navigate(item.to)
      }}
    />
  )
}

function useSignOut() {
  const toast = useToast()
  return () => {
    supabase.auth.signOut().catch(() => toast.push('Sign out failed. Please retry.', 'error'))
  }
}

/** Name, email and Sign out: the sidebar footer, and the phone account sheet. */
export function AccountPanel({ session, me }: { session: Session; me: MeResponse }) {
  const signOut = useSignOut()
  const email = session.user.email ?? me.email ?? ''
  const name = me.fullName?.trim() || email
  return (
    <div className="ui-account">
      <p className="ui-account__name">{name}</p>
      {email && email !== name ? <p className="ui-account__email">{email}</p> : null}
      <Button variant="text" iconLeft="sign-out" onClick={signOut}>
        Sign out
      </Button>
    </div>
  )
}

/** Phone: an icon button opening the account sheet. */
export function AccountButton({ session, me }: { session: Session; me: MeResponse }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="ui-icon-button" aria-label="Your account" onClick={() => setOpen(true)}>
        <Icon name="user" />
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Your account">
        <AccountPanel session={session} me={me} />
      </BottomSheet>
    </>
  )
}
