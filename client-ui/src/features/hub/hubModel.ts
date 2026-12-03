import type {
  ApplicationDetails,
  ApplicationDocument,
  ApplicationSummary,
  DocumentRequest,
  LoanApplicationStatus,
  StatusHistoryItem,
  TaskItem,
} from '../../lib/api'
import type { DocumentRequirement } from '../../../../packages/client-core/useLoanProduct'
import { CLIENT_STATUS_COPY, CLIENT_STATUS_HEADING, PHASES, PHASE_OF_STATUS, SLA_LINE_COPY } from '../../../../packages/domain/status'
import { formatDueDate, slaClock } from '../../../../packages/domain/sla'
import { getDocumentLabel } from '../../../../packages/domain/documents'
import { normalisePurposeCategory } from '../../../../packages/domain/purposes'
import { formatDate } from '../../lib/format'
import { CHAPTER_IDS, chapterErrors, chapterLabels, type ChapterId } from '../applications/chapters'
import { incompleteDocTypes, requiredForSubmission } from '../applications/requiredDocuments'
import type { Step1Data, Step2Data, Step3Data, WizardFormState } from '../applications/validation'

/**
 * Everything the My funding hub shows, from the raw API data (client portal
 * plan, phase 5 §4.2). Pure, for test-hub.mjs: no React, no fetching.
 */

export type HubVariant = 'none' | 'draft' | 'inProgress' | 'loan' | 'rejected'
export type Tone = 'neutral' | 'pending'

export type NeedItem =
  | { kind: 'request'; id: string; title: string; note: string | null; action: 'replace'; docType: string; requestId: string; fileType: string }
  | { kind: 'rejectedDoc'; id: string; title: string; note: string | null; action: 'replace'; docType: string }
  | { kind: 'question'; id: string; title: string; note: string; action: 'reply'; taskId: string }
  /** InfoRequested with nothing to act on (legacy data): no action exists. */
  | { kind: 'notice'; id: string; title: string; note: string; action: 'none' }
  | { kind: 'missingDoc' | 'chapter'; id: string; title: string; action: 'add' | 'continue'; to: string }

export type ActivityRow = { phase: string; label: string; date: string }

export type Hub = {
  variant: HubVariant
  heading: string
  /** Index into PHASES; null when there's no timeline (none, rejected). */
  phaseIndex: number | null
  sentence: { text: string; tone: Tone }
  slaLine: { text: string; tone: Tone } | null
  needs: NeedItem[]
  /** Newest first, every row; the card shows 3 until "See all". */
  latest: ActivityRow[]
  rejectionReason: string | null
  /** Draft only. */
  chaptersDone?: number
}

export type HubInput = {
  app: ApplicationSummary | null
  detail?: ApplicationDetails
  history?: StatusHistoryItem[]
  requests?: DocumentRequest[]
  tasks?: TaskItem[]
  docs?: ApplicationDocument[]
  required?: DocumentRequirement[]
  product?: { minAmount: number; maxAmount: number; minTermMonths: number; maxTermMonths: number }
  userId: string
  now: Date
}

const LOAN_STATUSES: LoanApplicationStatus[] = ['Disbursed', 'InRepayment', 'Closed']

/** Short client-words label per history row (copy for PO sign-off). */
export const ACTIVITY_LABEL: Partial<Record<LoanApplicationStatus, string>> = {
  Submitted: 'Application submitted',
  Screening: 'Screening started',
  DueDiligence: 'Business checks started',
  Evaluation: 'Assessment started',
  InfoRequested: 'We asked you for something',
  Approved: 'Approved',
  BoardApproved: 'Approved',
  Contracting: 'Contract being prepared',
  Disbursed: 'Funds paid out',
  InRepayment: 'Repayments started',
  Closed: 'Loan repaid',
  Rejected: 'Decision made',
}

const QUESTION_PREFIX = /^\s*Info requested from applicant:\s*/i
const DEFAULT_QUESTION = 'The credit team needs more information.'

const byNewest = <T extends { createdAt?: string; changedAt?: string }>(a: T, b: T) =>
  Date.parse(b.createdAt ?? b.changedAt ?? '') - Date.parse(a.createdAt ?? a.changedAt ?? '')

/** "Working capital" from "Working capital: we will …"; '' when there's no prefix. */
export function purposeCategory(purpose: string | null | undefined): string {
  const text = purpose ?? ''
  const at = text.indexOf(': ')
  return at > 0 ? normalisePurposeCategory(text.slice(0, at)) : ''
}

/** "Working capital · R 250 000", for the switcher and the cards. */
export function appLabel(app: Pick<ApplicationSummary, 'purpose' | 'requestedAmount'>): string {
  const amount = `R ${String(Math.trunc(app.requestedAmount)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}`
  return `${purposeCategory(app.purpose) || 'Application'} · ${amount}`
}

/**
 * The application the hub opens on: `?app=` when it's one of theirs, else the
 * newest submitted one still in progress, else the newest draft, else the
 * newest overall. A submitted case wins over a newer draft: it's the one with
 * news.
 */
export function pickDefault(apps: ApplicationSummary[] | undefined, requested: string | null): ApplicationSummary | null {
  if (!apps?.length) return null
  const asked = requested ? apps.find((a) => a.id === requested) : undefined
  if (asked) return asked
  const sorted = [...apps].sort(byNewest)
  const live = sorted.filter((a) => a.status !== 'Rejected' && a.status !== 'Closed')
  return live.find((a) => a.status !== 'Draft') ?? live[0] ?? sorted[0]
}

export function sortApps(apps: ApplicationSummary[]): ApplicationSummary[] {
  return [...apps].sort(byNewest)
}

/** The wizard's stored slices, as the draft hook hydrates them. */
function wizardData(detail: ApplicationDetails | undefined, app: ApplicationSummary): WizardFormState {
  const ds = (detail?.draftState ?? {}) as Partial<WizardFormState>
  return {
    step1: (ds.step1 as Step1Data) ?? null,
    step2: (ds.step2 as Step2Data) ?? null,
    step3: (ds.step3 as Step3Data) ?? {
      requestedAmount: app.requestedAmount,
      termMonths: app.termMonths,
      purpose: '',
      loanPurposeCategory: '',
    },
    step4: null,
    step5: { termsAccepted: false },
  }
}

function latestNote(history: StatusHistoryItem[], status: LoanApplicationStatus): string | null {
  const row = [...history].sort(byNewest).find((h) => h.toStatus === status)
  return row?.note?.trim() || null
}

export function activityRows(history: StatusHistoryItem[] | undefined): ActivityRow[] {
  const rows: ActivityRow[] = []
  // Oldest first so "consecutive" means consecutive in time; reversed after.
  for (const h of [...(history ?? [])].sort((a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt))) {
    const label = ACTIVITY_LABEL[h.toStatus]
    if (!label) continue // Draft, or a status this map doesn't know: never show raw names
    if (rows.length && rows[rows.length - 1].label === label) {
      rows[rows.length - 1].date = formatDate(h.changedAt) // keep the latest date
      continue
    }
    rows.push({ phase: CLIENT_STATUS_COPY[h.toStatus]?.phase ?? 'Decision', label, date: formatDate(h.changedAt) })
  }
  return rows.reverse()
}

function slaLineFor(history: StatusHistoryItem[] | undefined, now: Date): Hub['slaLine'] {
  if (!history) return null
  const clock = slaClock(history, now)
  switch (clock.state) {
    case 'running':
      return clock.dueAt ? { text: SLA_LINE_COPY.running(formatDueDate(clock.dueAt)), tone: 'neutral' } : null
    case 'overdue':
      return { text: SLA_LINE_COPY.overdue(), tone: 'neutral' }
    case 'paused':
      return clock.pauseReason === 'client'
        ? { text: SLA_LINE_COPY.pausedClient(), tone: 'pending' }
        : clock.pauseReason === 'board'
          ? { text: SLA_LINE_COPY.pausedBoard(), tone: 'neutral' }
          : null
    default:
      return null
  }
}

function submittedNeeds(input: HubInput, status: LoanApplicationStatus): NeedItem[] {
  const needs: NeedItem[] = []
  const pending = (input.requests ?? []).filter((r) => r.status === 'Pending')
  for (const r of pending) {
    needs.push({
      kind: 'request',
      id: `request-${r.id}`,
      title: r.customName ?? getDocumentLabel(r.docType),
      note: r.details,
      action: 'replace',
      docType: r.docType,
      requestId: r.id,
      fileType: r.fileType,
    })
  }

  // A type whose every file was rejected, unless a request already covers it.
  const byType = new Map<string, ApplicationDocument[]>()
  for (const d of input.docs ?? []) byType.set(d.docType, [...(byType.get(d.docType) ?? []), d])
  for (const [docType, files] of byType) {
    if (!files.every((d) => d.status === 'Rejected')) continue
    if (pending.some((r) => r.docType === docType)) continue
    needs.push({ kind: 'rejectedDoc', id: `rejected-${docType}`, title: getDocumentLabel(docType), note: 'We need a new copy of this document.', action: 'replace', docType })
  }

  // Only tasks assigned to this client: the API also returns staff tasks.
  const history = input.history ?? []
  const questions = (input.tasks ?? []).filter((t) => t.assignedTo === input.userId && t.status === 'Open')
  for (const t of questions) {
    const asked = t.title.replace(QUESTION_PREFIX, '').trim()
    needs.push({
      kind: 'question',
      id: `task-${t.id}`,
      title: 'A question from the credit team',
      note: asked || latestNote(history, 'InfoRequested') || DEFAULT_QUESTION,
      action: 'reply',
      taskId: t.id,
    })
  }

  // Legacy InfoRequested with nothing the client can act on.
  if (status === 'InfoRequested' && needs.length === 0) {
    needs.push({
      kind: 'notice',
      id: 'notice-info',
      title: 'The credit team will contact you.',
      note: latestNote(history, 'InfoRequested') ?? DEFAULT_QUESTION,
      action: 'none',
    })
  }
  return needs
}

export function buildHub(input: HubInput): Hub {
  const { app } = input
  if (!app) {
    return {
      variant: 'none',
      heading: 'Get funding for your business',
      phaseIndex: null,
      sentence: { text: '', tone: 'neutral' },
      slaLine: null,
      needs: [],
      latest: [],
      rejectionReason: null,
    }
  }

  const status = app.status
  const copy = CLIENT_STATUS_COPY[status]
  const latest = activityRows(input.history)
  const base = {
    heading: CLIENT_STATUS_HEADING[status],
    sentence: { text: copy.sentence, tone: copy.tone },
    latest,
  }

  if (status === 'Draft') {
    const required = requiredForSubmission(input.required ?? []).map((r) => r.docType)
    const data = wizardData(input.detail, app)
    const ctx = { product: input.product, docs: input.docs ?? [], requiredTypes: required }
    const open = CHAPTER_IDS.filter((c) => chapterErrors(c, data, ctx).length > 0)
    const labels = chapterLabels()
    const needs: NeedItem[] = [
      ...(['business', 'money'] as ChapterId[])
        .filter((c) => open.includes(c))
        .map((c): NeedItem => ({ kind: 'chapter', id: `chapter-${c}`, title: `Finish the ${labels[c]} chapter`, action: 'continue', to: `/apply/${c}` })),
    ]
    // One item for all missing documents: the Documents chapter lists them.
    const missing = incompleteDocTypes(required, input.docs ?? [])
    if (missing.length) {
      needs.push({
        kind: 'missingDoc',
        id: 'missing-docs',
        title: missing.length === 1 ? `Add your ${getDocumentLabel(missing[0])}` : `Add ${missing.length} documents`,
        action: 'add',
        to: '/apply/documents',
      })
    }
    return {
      ...base,
      variant: 'draft',
      phaseIndex: 0,
      slaLine: null,
      needs,
      rejectionReason: null,
      chaptersDone: CHAPTER_IDS.length - open.length,
    }
  }

  if (status === 'Rejected') {
    const reason = [...(input.history ?? [])].sort(byNewest).find((h) => h.toStatus === 'Rejected')?.note?.trim() || null
    return { ...base, variant: 'rejected', phaseIndex: null, slaLine: null, needs: [], rejectionReason: reason }
  }

  const variant: HubVariant = LOAN_STATUSES.includes(status) && input.detail?.loanId ? 'loan' : 'inProgress'
  return {
    ...base,
    variant,
    phaseIndex: PHASES.indexOf(PHASE_OF_STATUS[status]),
    slaLine: slaLineFor(input.history, input.now),
    needs: submittedNeeds(input, status),
    rejectionReason: null,
  }
}
