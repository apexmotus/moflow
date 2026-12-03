import type { ReactNode } from 'react'

type RequestCardProps = {
  title: string
  note?: ReactNode
  /** The one action: a Button, a link, or nothing. */
  action?: ReactNode
}

/** One item in "What we need from you" (spec Screen 8). */
export function RequestCard({ title, note, action }: RequestCardProps) {
  return (
    <li className="ui-request-card">
      <div className="ui-request-card__body">
        <p className="ui-request-card__title">{title}</p>
        {note ? <p className="ui-request-card__note">{note}</p> : null}
      </div>
      {action ? <div className="ui-request-card__action">{action}</div> : null}
    </li>
  )
}
