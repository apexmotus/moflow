import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { BottomSheet } from './BottomSheet'
import { Icon } from './Icon'
import { useMediaQuery } from '../hooks/useMediaQuery'

export type BellItem = { key: string; title: string; body: string; to: string; when?: string }

type NotificationsBellProps = {
  items: BellItem[]
  /** Unread notifications (collapsed rows can stand for several). */
  unread: number
  /** Mark read and navigate; the caller owns both. */
  onOpenItem: (item: BellItem) => void
}

/**
 * The bell (spec §7.3): a popover from 768px, a full-height sheet on phones.
 * Every item is one link-like button; opening it marks it read.
 */
export function NotificationsBell({ items, unread, onOpenItem }: NotificationsBellProps) {
  const desktop = useMediaQuery('(min-width: 768px)')
  const [open, setOpen] = useState(false)
  // Fixed to the viewport beside the button: the sidebar it sits in clips overflow.
  const [place, setPlace] = useState<CSSProperties>({})
  const wrap = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  // Popover: close on Esc or a click outside, and hand focus back.
  useEffect(() => {
    if (!open || !desktop) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        button.current?.focus()
      }
    }
    const onClick = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [open, desktop])

  const list = items.length ? (
    <ul className="ui-bell__list">
      {items.map((item) => (
        <li key={item.key}>
          <button
            type="button"
            className="ui-bell__item"
            onClick={() => {
              setOpen(false)
              onOpenItem(item)
            }}
          >
            <span className="ui-bell__title">{item.title}</span>
            <span className="ui-bell__body">{item.body}</span>
            {item.when ? <span className="ui-bell__when">{item.when}</span> : null}
          </button>
        </li>
      ))}
    </ul>
  ) : (
    <p className="ui-bell__empty">You're all caught up.</p>
  )

  return (
    <div className="ui-bell" ref={wrap}>
      <button
        ref={button}
        type="button"
        className="ui-icon-button"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={desktop ? open : undefined}
        onClick={() => {
          const r = button.current?.getBoundingClientRect()
          if (r) {
            const width = 340
            const left = Math.min(r.right + 8, window.innerWidth - width - 8)
            setPlace({ left, bottom: Math.max(8, window.innerHeight - r.bottom) })
          }
          setOpen((v) => !v)
        }}
      >
        <Icon name="bell" />
        {unread > 0 ? (
          <span className="ui-badge" aria-hidden="true">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </button>
      {desktop ? (
        open ? (
          <div className="ui-bell__popover" role="dialog" aria-label="Notifications" style={place}>
            <p className="ui-bell__heading">Notifications</p>
            {list}
          </div>
        ) : null
      ) : (
        <BottomSheet open={open} onClose={() => setOpen(false)} title="Notifications" className="ui-sheet--full">
          {list}
        </BottomSheet>
      )}
    </div>
  )
}
