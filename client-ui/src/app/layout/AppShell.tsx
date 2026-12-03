import type { Session } from '@supabase/supabase-js'
import { Outlet, useLocation } from 'react-router-dom'
import type { MeResponse } from '../../lib/api'
import { clientNavItems } from './navigation'
import { AccountPanel, ClientBell } from './HeaderActions'
import { Sidebar } from '../../../../packages/ui-kit/components/Sidebar'
import { TabBar } from '../../../../packages/ui-kit/components/TabBar'
import { Logo } from '../../../../packages/ui-kit/components/Logo'
import { useMediaQuery } from '../../../../packages/ui-kit/hooks/useMediaQuery'

type AppShellProps = {
  session: Session
  me: MeResponse
}

/**
 * Signed-in client shell (redesign spec §7.3): a sidebar from 768px, a bottom
 * tab bar below it. The tab bar is hidden inside /apply, where the flow
 * screens carry their own header. On phones the hub has its own header with
 * the bell and account (phase 5); the sidebar carries both from 768px.
 */
export function AppShell({ session, me }: AppShellProps) {
  const { pathname } = useLocation()
  const inFlow = pathname.startsWith('/apply')
  // The sidebar is hidden below 768px; don't mount a second bell there.
  const desktop = useMediaQuery('(min-width: 768px)')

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
              <AccountPanel session={session} me={me} />
              {desktop ? <ClientBell session={session} /> : null}
            </div>
          }
        />
        <div className="ui-shell__body">
          <main id="main" className={inFlow ? 'ui-main ui-main--flow' : 'ui-main'} tabIndex={-1}>
            <Outlet context={{ session, me }} />
          </main>
        </div>
      </div>
      {inFlow ? null : <TabBar items={clientNavItems} />}
    </>
  )
}
