import { useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Outlet, useLocation } from 'react-router-dom'
import type { MeResponse } from '../../lib/api'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../components/shared/ToastProvider'
import { clientNavItems } from './navigation'
import { useNotifications } from '../../../../packages/client-core/useNotifications'
import { activeTenant } from '../../../../packages/tenant-config'
import { Sidebar } from '../../../../packages/ui-kit/components/Sidebar'
import { TabBar } from '../../../../packages/ui-kit/components/TabBar'
import { BottomSheet } from '../../../../packages/ui-kit/components/BottomSheet'
import { Button } from '../../../../packages/ui-kit/components/Button'
import { Icon } from '../../../../packages/ui-kit/components/Icon'
import { Logo } from '../../../../packages/ui-kit/components/Logo'
import { NotificationsList } from '../../features/notifications/NotificationsList'
import { env } from '../../lib/config/env'

type AppShellProps = {
  session: Session
  me: MeResponse
}

type Sheet = 'account' | 'notifications' | null

/**
 * Signed-in client shell (redesign spec §7.3): a sidebar from 768px, a bottom
 * tab bar below it. The tab bar is hidden inside /apply, where the flow
 * screens carry their own header.
 *
 * Phone sign-out is a spec gap — the three tabs have no account entry. Until
 * the hub header exists (phase 5), a slim phone header carries the logo, the
 * bell and an account button that opens a sheet with Sign out.
 */
export function AppShell({ session, me }: AppShellProps) {
  const toast = useToast()
  const { pathname } = useLocation()
  const [sheet, setSheet] = useState<Sheet>(null)

  const inFlow = pathname.startsWith('/apply')
  const email = session.user.email ?? me.email ?? ''
  const name = me.fullName?.trim() || email

  const notificationsEnabled = env.VITE_ENABLE_NOTIFICATIONS === 'true' && activeTenant().features.inAppNotifications
  const { notifications, markRead, isMarkingRead } = useNotifications(session.access_token, session.user.id, {
    enabled: notificationsEnabled,
    onMarkReadError: () => {
      toast.push('Could not mark notification as read.', 'error')
    },
  })

  function signOut() {
    supabase.auth.signOut().catch(() => {
      toast.push('Sign out failed. Please retry.', 'error')
    })
  }

  const bell = notificationsEnabled ? (
    <button
      type="button"
      className="ui-icon-button"
      aria-label={`Notifications (${notifications.length} unread)`}
      onClick={() => setSheet('notifications')}
    >
      <Icon name="bell" />
      {notifications.length > 0 ? (
        <span className="ui-badge" aria-hidden="true">
          {notifications.length}
        </span>
      ) : null}
    </button>
  ) : null

  const account = (
    <div className="ui-account">
      <p className="ui-account__name">{name}</p>
      {email && email !== name ? <p className="ui-account__email">{email}</p> : null}
      <Button variant="text" iconLeft="sign-out" onClick={signOut}>
        Sign out
      </Button>
    </div>
  )

  return (
    <>
      <a className="ui-skip-link" href="#main">
        Skip to content
      </a>
      <div className={inFlow ? 'ui-shell ui-shell--no-tabbar' : 'ui-shell'}>
        <Sidebar
          items={clientNavItems}
          brand={<Logo />}
          footer={
            <div className="ui-sidebar__footer-row">
              {account}
              {bell}
            </div>
          }
        />
        <div className="ui-shell__body">
          {inFlow ? null : (
            <header className="ui-phone-header">
              <Logo />
              <div className="ui-phone-header__actions">
                {bell}
                <button
                  type="button"
                  className="ui-icon-button"
                  aria-label="Your account"
                  onClick={() => setSheet('account')}
                >
                  <Icon name="user" />
                </button>
              </div>
            </header>
          )}
          <main id="main" className={inFlow ? 'ui-main ui-main--flow' : 'ui-main'} tabIndex={-1}>
            <Outlet context={{ session, me }} />
          </main>
        </div>
      </div>
      {inFlow ? null : <TabBar items={clientNavItems} />}

      <BottomSheet open={sheet === 'account'} onClose={() => setSheet(null)} title="Your account">
        {account}
      </BottomSheet>
      <BottomSheet open={sheet === 'notifications'} onClose={() => setSheet(null)} title="Notifications">
        <NotificationsList
          notifications={notifications}
          onMarkRead={(id) => markRead(id)}
          isMarkingRead={isMarkingRead}
        />
      </BottomSheet>
    </>
  )
}
