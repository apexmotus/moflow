import type { LoanApplicationStatus, NotificationItem } from '../../lib/api'
import { CLIENT_STATUS_COPY } from '../../../../packages/domain/status'
import { getDocumentLabel } from '../../../../packages/domain/documents'

/**
 * What the bell says for each notification (client portal plan, phase 5 §4.7).
 *
 * Built from the payload, never the stored `message`: the API writes messages
 * like "Application status changed to DueDiligence.", which leak internal
 * status names (README B3). Pure, for test-hub.mjs.
 */

export type NotificationView = {
  /** Every notification this row stands for; opening it marks them all read. */
  ids: string[]
  title: string
  body: string
  to: string
  createdAt: string
}

type Payload = Record<string, unknown>

function payloadOf(item: NotificationItem): Payload {
  const raw = item.payload
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Payload) : {}
  } catch {
    return {}
  }
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

const statusCopy = (status: string | null) =>
  status && status in CLIENT_STATUS_COPY ? CLIENT_STATUS_COPY[status as LoanApplicationStatus] : null

/** The phase word a status change is shown under: "Assess", or "Decision". */
function phaseKey(item: NotificationItem): string | null {
  if (item.type !== 'ApplicationStatusChanged') return null
  const copy = statusCopy(str(payloadOf(item).status))
  return copy ? (copy.phase ?? 'Decision') : null
}

export function describeNotification(item: NotificationItem): Omit<NotificationView, 'ids' | 'createdAt'> {
  const p = payloadOf(item)
  const appId = str(p.applicationId)
  const hubLink = appId ? `/home?app=${encodeURIComponent(appId)}` : '/home'
  switch (item.type) {
    case 'ApplicationStatusChanged': {
      const copy = statusCopy(str(p.status))
      // Without a known status there's nothing safe to say but the generic line.
      if (!copy) return { title: 'Application update', body: 'Your application has been updated.', to: hubLink }
      return { title: copy.phase ?? 'Decision', body: copy.sentence, to: hubLink }
    }
    case 'DocumentRequested': {
      const name = str(p.customName) ?? (str(p.docType) ? getDocumentLabel(str(p.docType) as string) : 'A document')
      const details = str(p.details)
      return { title: 'We need a document', body: details ? `${name}: ${details}` : name, to: hubLink }
    }
    case 'TaskReminder':
      return { title: 'Reminder', body: 'You have something to do on your application.', to: '/home' }
    case 'StaleApplicationFollowUp':
      return { title: 'Finish your application', body: 'Your application is waiting for you.', to: '/apply' }
    case 'ArrearsReminder':
      return { title: 'Payment overdue', body: 'A repayment on your loan is overdue.', to: '/loans' }
    default:
      return { title: item.title, body: item.message, to: '/home' }
  }
}

/**
 * Newest first. Consecutive status changes for the same application in the
 * same phase become one row showing the newest, so Screening, DueDiligence and
 * Evaluation read as a single "Assess" update (BR-7: phase changes only).
 */
export function collapseNotifications(items: NotificationItem[]): NotificationView[] {
  const sorted = [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  const rows: (NotificationView & { key: string | null })[] = []
  for (const item of sorted) {
    const phase = phaseKey(item)
    const key = phase ? `${str(payloadOf(item).applicationId)}|${phase}` : null
    const prev = rows[rows.length - 1]
    if (key && prev?.key === key) {
      prev.ids.push(item.id)
      continue
    }
    rows.push({ ...describeNotification(item), ids: [item.id], createdAt: item.createdAt, key })
  }
  return rows.map(({ key: _key, ...view }) => view)
}
