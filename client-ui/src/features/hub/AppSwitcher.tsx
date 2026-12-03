import type { ApplicationSummary } from '../../lib/api'
import { appLabel } from './hubModel'

/** One chip per application, newest first; the choice lives in ?app=. */
export function AppSwitcher({ apps, selectedId, onSelect }: { apps: ApplicationSummary[]; selectedId: string | undefined; onSelect: (id: string) => void }) {
  if (apps.length < 2) return null
  return (
    <div className="hub-switcher" role="group" aria-label="Your applications">
      {apps.map((a) => (
        <button
          key={a.id}
          type="button"
          className="ui-chip"
          aria-pressed={a.id === selectedId}
          onClick={() => onSelect(a.id)}
        >
          {appLabel(a)}
          {a.status === 'Draft' ? <span className="hub-switcher__tag"> · draft</span> : null}
        </button>
      ))}
    </div>
  )
}
