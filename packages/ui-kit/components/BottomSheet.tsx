import { useEffect, useId, useRef, type ReactNode } from 'react'
import { Icon } from './Icon'

type BottomSheetProps = {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  className?: string
}

/**
 * A sheet from the bottom on phones, a centred dialog from 768px (CSS only).
 *
 * Built on the native <dialog> with showModal(): focus trapping, the inert
 * background and Esc come from the browser. What it doesn't do for us is put
 * focus back where it was, so the opener is remembered on open.
 */
export function BottomSheet({ open, onClose, title, children, footer, className }: BottomSheetProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      opener.current = document.activeElement as HTMLElement | null
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  // Unmounting while open (route change) must not strand focus on <body>.
  useEffect(() => () => opener.current?.focus(), [])

  return (
    <dialog
      ref={ref}
      className={['ui-sheet', className ?? ''].filter(Boolean).join(' ')}
      aria-labelledby={titleId}
      // Esc fires `cancel`; keep React state the source of truth.
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClose={() => {
        opener.current?.focus()
        opener.current = null
      }}
      // A click on the ::backdrop targets the <dialog> itself.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="ui-sheet__panel">
        <div className="ui-sheet__handle" aria-hidden="true" />
        <div className="ui-sheet__header">
          <h2 id={titleId} className="ui-sheet__title">
            {title}
          </h2>
          <button type="button" className="ui-icon-button" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        <div className="ui-sheet__body">{children}</div>
        {footer ? <div className="ui-sheet__footer">{footer}</div> : null}
      </div>
    </dialog>
  )
}
