import { useState } from 'react'
import type { ActivityRow } from './hubModel'

/** Newest three history rows, in client words; "See all" expands in place. */
export function LatestActivity({ rows }: { rows: ActivityRow[] }) {
  const [all, setAll] = useState(false)
  if (!rows.length) return null
  const shown = all ? rows : rows.slice(0, 3)
  return (
    <section className="hub-card" aria-labelledby="hub-activity">
      <h2 id="hub-activity" className="hub-card__title">
        Latest activity
      </h2>
      <ol id="hub-activity-list" className="hub-activity">
        {shown.map((r, i) => (
          <li key={`${r.label}-${i}`}>
            <span className="hub-activity__label">{r.label}</span>
            <span className="hub-activity__date">{r.date}</span>
          </li>
        ))}
      </ol>
      {rows.length > 3 ? (
        <button type="button" className="ui-link-button" aria-expanded={all} aria-controls="hub-activity-list" onClick={() => setAll((v) => !v)}>
          {all ? 'Show less' : `See all ${rows.length}`}
        </button>
      ) : null}
    </section>
  )
}
