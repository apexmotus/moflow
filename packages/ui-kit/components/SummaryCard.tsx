import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

type SummaryCardProps = {
  title: string
  /** Where "Edit" goes; omitted in read-only review. */
  editTo?: string
  rows: { label: string; value: ReactNode }[]
  children?: ReactNode
}

/** One chapter's answers on Review (spec Screen 7). */
export function SummaryCard({ title, editTo, rows, children }: SummaryCardProps) {
  return (
    <section className="ui-summary-card">
      <div className="ui-summary-card__head">
        <h2>{title}</h2>
        {editTo ? (
          <Link to={editTo} className="ui-summary-card__edit">
            Edit<span className="ui-visually-hidden"> {title.toLowerCase()}</span>
          </Link>
        ) : null}
      </div>
      {rows.length ? (
        <dl className="ui-summary-card__rows">
          {rows.map((row) => (
            <div key={row.label} className="ui-summary-card__row">
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {children}
    </section>
  )
}
