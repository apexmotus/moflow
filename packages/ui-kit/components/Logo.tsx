import { useState } from 'react'
import { activeTenant } from '../../tenant-config'

/**
 * The tenant's logo, or a text wordmark when the file fails to load (moflow
 * has no logo file yet). The tenant name is always the accessible name.
 */
export function Logo({ className }: { className?: string }) {
  const tenant = activeTenant()
  const [failed, setFailed] = useState(false)
  return (
    <span className={['ui-logo', className ?? ''].filter(Boolean).join(' ')}>
      {failed ? (
        <span className="ui-logo__wordmark">{tenant.displayName}</span>
      ) : (
        <img src={tenant.logoPath} alt={tenant.displayName} className="ui-logo__img" onError={() => setFailed(true)} />
      )}
    </span>
  )
}
