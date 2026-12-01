import type { ReactNode } from 'react'

type StickyFooterProps = {
  /** The screen's main action (spec §5.3). */
  children: ReactNode
  /** Optional line under the button, e.g. "3 questions · about a minute". */
  note?: ReactNode
  className?: string
}

/** Pinned to the bottom on phones; a plain action row at 768px and up. */
export function StickyFooter({ children, note, className }: StickyFooterProps) {
  return (
    <div className={['ui-sticky-footer', className ?? ''].filter(Boolean).join(' ')}>
      <div className="ui-sticky-footer__inner">
        {children}
        {note ? <p className="ui-sticky-footer__note">{note}</p> : null}
      </div>
    </div>
  )
}
