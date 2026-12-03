import type { LoanScheduleItem, LoanStatus } from '../../lib/api'
import type { StatusTone } from '../../../../packages/ui-kit/components/StatusPill'

/**
 * Words and tones for the loans pages (client portal plan, phase 6 §2.1).
 * Pure, for test-hub.mjs.
 *
 * The API writes only 'Pending' and 'Paid' on schedule rows, so an overdue
 * instalment is derived here: unpaid with a due date before today.
 */

export type Pill = { tone: StatusTone; label: string }

export const LOAN_STATUS_PILL: Record<LoanStatus, Pill> = {
  PendingDisbursement: { tone: 'missing', label: 'Being paid out' },
  Disbursed: { tone: 'verified', label: 'Paid out' },
  InRepayment: { tone: 'verified', label: 'Active' },
  Closed: { tone: 'verified', label: 'Repaid' },
}

/** YYYY-MM-DD in local time, to compare with date-only due dates. */
function today(now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}

export function isOverdue(item: Pick<LoanScheduleItem, 'status' | 'dueDate'>, now = new Date()): boolean {
  return item.status !== 'Paid' && item.dueDate.slice(0, 10) < today(now)
}

export function instalmentPill(item: Pick<LoanScheduleItem, 'status' | 'dueDate'>, now = new Date()): Pill {
  if (item.status === 'Paid') return { tone: 'verified', label: 'Paid' }
  if (isOverdue(item, now)) return { tone: 'rejected', label: 'Overdue' }
  return { tone: 'missing', label: 'Pending' }
}

/** An overdue instalment outranks the loan's own status. */
export function loanPill(status: LoanStatus, schedule: LoanScheduleItem[] | undefined, now = new Date()): Pill {
  if (status !== 'Closed' && schedule?.some((s) => isOverdue(s, now))) return { tone: 'rejected', label: 'Payment overdue' }
  return LOAN_STATUS_PILL[status]
}

/** The first unpaid instalment and what's left on it, or null when nothing is due. */
export function nextPayment(schedule: LoanScheduleItem[] | undefined): { amount: number; dueDate: string } | null {
  const next = [...(schedule ?? [])].sort((a, b) => a.installmentNo - b.installmentNo).find((s) => s.status !== 'Paid')
  return next ? { amount: next.dueTotal - next.paidAmount, dueDate: next.dueDate } : null
}
