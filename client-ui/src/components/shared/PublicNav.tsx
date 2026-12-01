import { Link } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { PublicHeader } from '../../../../packages/ui-kit/components/PublicHeader'
import { Logo } from '../../../../packages/ui-kit/components/Logo'
import { buttonClassName } from '../../../../packages/ui-kit/components/Button'

type PublicNavProps = {
  session: Session | null
}

/**
 * Public screens' header (redesign spec §7.3): logo and one action. Kept
 * under its old name so LandingPage, EligibilityCheckPage and RegisterPage
 * don't change in phase 1.
 */
export function PublicNav({ session }: PublicNavProps) {
  return (
    <PublicHeader
      logo={<Logo />}
      rightSlot={
        session ? (
          <Link to="/home" className={buttonClassName({ variant: 'text' })}>
            My funding
          </Link>
        ) : undefined
      }
    />
  )
}
