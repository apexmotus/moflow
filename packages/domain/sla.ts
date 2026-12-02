// The 5-business-day clock (client portal redesign spec BR-4; plan README §6.1).
//
// Computed in the browser from GET /api/applications/:id/history, because the
// API has no SLA of its own (plan README §4, B2). Framework-free and pure:
// `now` is a parameter, so every case is testable without faking the clock.
//
// The rules, in one place:
//   - Dates are calendar dates in Africa/Johannesburg (UTC+2, no DST).
//   - Business day = Mon–Fri and not a public holiday (holidays.ts).
//   - businessDaysBetween(a, b) counts d with a < d <= b: the start date never
//     counts, so a Saturday submission is "day 1" on Monday.
//   - Time in InfoRequested (waiting on the client) or Approved (waiting for
//     the board) pauses the clock and pushes dueAt out by the same amount.
//   - The clock stops at the first Disbursed.

import { addDaysIso, dayOfWeek, isPublicHoliday, type IsoDate } from './holidays'
import type { LoanApplicationStatus } from './status'

export const SLA_TARGET_BUSINESS_DAYS = 5
export const SLA_PAUSED_STATUSES: readonly LoanApplicationStatus[] = ['InfoRequested', 'Approved']

export type SlaState = 'running' | 'paused' | 'met' | 'missed' | 'overdue' | 'n/a'
export type SlaHistoryRow = { toStatus: LoanApplicationStatus | string; changedAt: string }
export type SlaClock = {
  /** Timestamp of the first transition into Submitted. */
  startedAt: string | null
  elapsedBusinessDays: number
  pausedBusinessDays: number
  dueAt: IsoDate | null
  state: SlaState
  pauseReason: 'client' | 'board' | null
  /** > 0 only when state is overdue or missed. */
  daysOver: number
  /** Business days from today to dueAt (0 on the due date); running only. */
  daysLeft: number
}

const SAST_OFFSET_MS = 2 * 60 * 60 * 1000

/** Calendar date in Africa/Johannesburg (UTC+2, no DST). */
export function toSastDate(ts: string | Date): IsoDate {
  const ms = (typeof ts === 'string' ? Date.parse(ts) : ts.getTime()) + SAST_OFFSET_MS
  return new Date(ms).toISOString().slice(0, 10)
}

export function isBusinessDay(d: IsoDate): boolean {
  const w = dayOfWeek(d)
  return w !== 0 && w !== 6 && !isPublicHoliday(d)
}

/** Business days d with a < d <= b. 0 when b <= a. */
export function businessDaysBetween(a: IsoDate, b: IsoDate): number {
  let n = 0
  for (let d = addDaysIso(a, 1); d <= b; d = addDaysIso(d, 1)) if (isBusinessDay(d)) n++
  return n
}

/** The n-th business day after `from` (from itself never counts). */
export function addBusinessDays(from: IsoDate, n: number): IsoDate {
  let d = from
  let left = n
  while (left > 0) {
    d = addDaysIso(d, 1)
    if (isBusinessDay(d)) left--
  }
  return d
}

const NOT_APPLICABLE: SlaClock = {
  startedAt: null,
  elapsedBusinessDays: 0,
  pausedBusinessDays: 0,
  dueAt: null,
  state: 'n/a',
  pauseReason: null,
  daysOver: 0,
  daysLeft: 0,
}

const minDate = (a: IsoDate, b: IsoDate) => (a < b ? a : b)

export function slaClock(history: readonly SlaHistoryRow[], now: Date = new Date()): SlaClock {
  // Don't trust the server's order, and skip rows we can't date.
  const rows = history
    .filter((r) => r && typeof r.changedAt === 'string' && !Number.isNaN(Date.parse(r.changedAt)))
    .slice()
    .sort((a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt))

  const startIdx = rows.findIndex((r) => r.toStatus === 'Submitted')
  if (startIdx < 0) return { ...NOT_APPLICABLE }

  const startedAt = rows[startIdx].changedAt
  const current = rows[rows.length - 1].toStatus
  // The spec hides the line for these.
  if (current === 'Draft' || current === 'Rejected') return { ...NOT_APPLICABLE, startedAt }

  const disbursedIdx = rows.findIndex((r, i) => i > startIdx && r.toStatus === 'Disbursed')
  if (disbursedIdx < 0 && (current === 'InRepayment' || current === 'Closed')) {
    // Legacy data with no payout row: there's no honest number to show.
    return { ...NOT_APPLICABLE, startedAt }
  }

  const today = toSastDate(now)
  const startDate = toSastDate(startedAt)
  const disbursedDate = disbursedIdx >= 0 ? toSastDate(rows[disbursedIdx].changedAt) : null
  const endDate = disbursedDate ?? today

  // Pauses after the payout are ignored: the clock has stopped.
  const lastIdx = disbursedIdx >= 0 ? disbursedIdx : rows.length - 1
  let paused = 0
  for (let i = startIdx; i <= lastIdx; i++) {
    if (!SLA_PAUSED_STATUSES.includes(rows[i].toStatus as LoanApplicationStatus)) continue
    const enter = toSastDate(rows[i].changedAt)
    const exit = i + 1 < rows.length ? toSastDate(rows[i + 1].changedAt) : endDate
    paused += businessDaysBetween(enter, minDate(exit, endDate))
  }

  const elapsed = Math.max(0, businessDaysBetween(startDate, endDate) - paused)
  const dueAt = addBusinessDays(startDate, SLA_TARGET_BUSINESS_DAYS + paused)
  const base = { ...NOT_APPLICABLE, startedAt, elapsedBusinessDays: elapsed, pausedBusinessDays: paused, dueAt }

  if (disbursedDate) {
    return disbursedDate <= dueAt
      ? { ...base, state: 'met' }
      : { ...base, state: 'missed', daysOver: businessDaysBetween(dueAt, disbursedDate) }
  }
  if (SLA_PAUSED_STATUSES.includes(current as LoanApplicationStatus)) {
    return { ...base, state: 'paused', pauseReason: current === 'InfoRequested' ? 'client' : 'board' }
  }
  if (today > dueAt) return { ...base, state: 'overdue', daysOver: businessDaysBetween(dueAt, today) }
  return { ...base, state: 'running', daysLeft: businessDaysBetween(today, dueAt) }
}

export type SlaTone = 'verified' | 'pending' | 'rejected' | 'missing'

/** running → verified; ≤ 1 business day left → pending; overdue/missed → rejected; paused → missing (admin spec §5). */
export function slaTone(c: SlaClock): SlaTone | null {
  switch (c.state) {
    case 'running':
      return c.daysLeft <= 1 ? 'pending' : 'verified'
    case 'met':
      return 'verified'
    case 'overdue':
    case 'missed':
      return 'rejected'
    case 'paused':
      return 'missing'
    default:
      return null
  }
}

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

/** Admin pill text: "Day 3 of 5", "2 days over", "Paused · waiting on client", "Paused · waiting for board". */
export function slaLabel(c: SlaClock): string | null {
  switch (c.state) {
    case 'running':
      return `Day ${c.elapsedBusinessDays} of ${SLA_TARGET_BUSINESS_DAYS}`
    case 'met':
      return `Paid out on day ${c.elapsedBusinessDays}`
    case 'overdue':
    case 'missed':
      return `${days(c.daysOver)} over`
    case 'paused':
      return c.pauseReason === 'client' ? 'Paused · waiting on client' : 'Paused · waiting for board'
    default:
      return null
  }
}

/** DD/MM/YYYY for the client line (spec §6). */
export function formatDueDate(d: IsoDate): string {
  const [y, m, day] = d.split('-')
  return `${day}/${m}/${y}`
}
