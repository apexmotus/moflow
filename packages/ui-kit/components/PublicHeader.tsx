import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { activeTenant } from '../../tenant-config'
import { buttonClassName } from './Button'

type PublicHeaderProps = {
  logo: ReactNode
  /** Defaults to a "Sign in" text button to /login. */
  rightSlot?: ReactNode
}

/** Public screens (spec §7.3): logo left, one action right, nothing else. */
export function PublicHeader({ logo, rightSlot }: PublicHeaderProps) {
  const tenant = activeTenant()
  return (
    <header className="ui-public-header">
      <div className="ui-public-header__inner">
        <Link to="/" className="ui-public-header__brand" aria-label={`${tenant.displayName} home`}>
          {logo}
        </Link>
        <div className="ui-public-header__right">
          {rightSlot ?? (
            <Link to="/login" className={buttonClassName({ variant: 'text' })}>
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  )
}
