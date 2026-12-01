import type { NotificationItem } from '../../lib/api'
import { Button } from '../../../../packages/ui-kit/components/Button'

type NotificationsListProps = {
  notifications: NotificationItem[]
  onMarkRead: (id: string) => void
  isMarkingRead: boolean
}

/**
 * The unread list from the old Topbar popover, unchanged in behaviour.
 * Temporary: phase 5 replaces it with NotificationsBell and its own copy.
 */
export function NotificationsList({ notifications, onMarkRead, isMarkingRead }: NotificationsListProps) {
  if (!notifications.length) return <p className="ui-notifications__empty">No unread notifications.</p>
  return (
    <ul className="ui-notifications">
      {notifications.slice(0, 6).map((item) => (
        <li key={item.id}>
          <p className="ui-notifications__title">{item.title}</p>
          <p className="ui-notifications__message">{item.message}</p>
          <Button variant="text" onClick={() => onMarkRead(item.id)} disabled={isMarkingRead}>
            Mark read
          </Button>
        </li>
      ))}
    </ul>
  )
}
