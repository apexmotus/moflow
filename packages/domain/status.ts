// Single source of truth for the loan application status vocabulary and its
// transition graph, shared by client-ui and admin-ui. backend-node keeps its
// own copy (see package.json header) — this and that copy must be kept in
// sync by hand; the DB trigger (infra/supabase/migrations/20260724180000_
// status_transition_trigger.sql) is the actual enforcement backstop either
// way.
//
// Previously drifted: client-ui's local copy of this type included a
// 'Withdrawn' value that was never reachable anywhere (not in the DB, not
// in backend-node's transition graph) — traced to a single dead, unrouted
// page. This type matches what's actually real.
export type LoanApplicationStatus =
  | 'Draft'
  | 'Submitted'
  | 'Screening'
  | 'DueDiligence'
  | 'Evaluation'
  | 'InfoRequested'
  | 'Approved'
  | 'Rejected'
  | 'BoardApproved'
  | 'Contracting'
  | 'Disbursed'
  | 'InRepayment'
  | 'Closed'

// The PRDF review chain (see roles email, 2026-08): each forward step is owned
// by one workflow role. Rejected is the terminal decline reachable from any
// review stage; InfoRequested loops back to the applicant for missing docs.
export const LOAN_STATUS_TRANSITIONS: Partial<Record<LoanApplicationStatus, LoanApplicationStatus[]>> = {
  Draft: ['Submitted'],
  Submitted: ['Screening', 'InfoRequested', 'Rejected'],
  Screening: ['DueDiligence', 'InfoRequested', 'Rejected'],
  DueDiligence: ['Evaluation', 'InfoRequested', 'Rejected'],
  Evaluation: ['Approved', 'Rejected'],
  InfoRequested: ['Submitted', 'Screening'],
  Approved: ['BoardApproved', 'Rejected'],
  BoardApproved: ['Contracting', 'Rejected'],
  Contracting: ['Disbursed'],
  Disbursed: ['InRepayment'],
  InRepayment: ['Closed'],
}

export function allowedNextStatuses(current: LoanApplicationStatus): LoanApplicationStatus[] {
  return LOAN_STATUS_TRANSITIONS[current] ?? []
}

export function isValidTransition(from: LoanApplicationStatus, to: LoanApplicationStatus): boolean {
  return from === to || allowedNextStatuses(from).includes(to)
}

// ---------------------------------------------------------------------------
// Phase model and client wording (client portal redesign spec §6).
// Five phases the applicant can follow, instead of thirteen internal statuses.
// ---------------------------------------------------------------------------

export type Phase = 'Apply' | 'Assess' | 'Decide' | 'Contract' | 'Repay'
export const PHASES: readonly Phase[] = ['Apply', 'Assess', 'Decide', 'Contract', 'Repay']

export const PHASE_OF_STATUS: Record<LoanApplicationStatus, Phase> = {
  Draft: 'Apply',
  Submitted: 'Apply',
  Screening: 'Assess',
  DueDiligence: 'Assess',
  Evaluation: 'Assess',
  InfoRequested: 'Assess',
  Approved: 'Decide',
  BoardApproved: 'Decide',
  Contracting: 'Contract',
  Disbursed: 'Contract',
  InRepayment: 'Repay',
  Closed: 'Repay',
  Rejected: 'Decide', // terminal: shown as an outcome, not a phase (spec §6)
}

export type ClientStatusCopy = { phase: Phase | null; sentence: string; tone: 'neutral' | 'pending' }

/** Client-facing wording for each status (spec §6). Also shown in admin's Advance dialog. */
export const CLIENT_STATUS_COPY: Record<LoanApplicationStatus, ClientStatusCopy> = {
  Draft: { phase: 'Apply', tone: 'neutral', sentence: 'Finish your application to submit it.' },
  Submitted: { phase: 'Apply', tone: 'neutral', sentence: "We've received your application and will start screening it." },
  Screening: { phase: 'Assess', tone: 'neutral', sentence: "We're screening your documents." },
  DueDiligence: { phase: 'Assess', tone: 'neutral', sentence: "We're checking your business details." },
  Evaluation: { phase: 'Assess', tone: 'neutral', sentence: "We're assessing your application." },
  InfoRequested: { phase: 'Assess', tone: 'pending', sentence: 'We need something from you. See below.' },
  Approved: { phase: 'Decide', tone: 'neutral', sentence: "Your application has been approved. We're preparing your offer." },
  BoardApproved: { phase: 'Decide', tone: 'neutral', sentence: "Your application has been approved. We're preparing your offer." },
  Contracting: { phase: 'Contract', tone: 'neutral', sentence: 'Your contract is being prepared.' },
  Disbursed: { phase: 'Contract', tone: 'neutral', sentence: 'Your funds have been paid out.' },
  InRepayment: { phase: 'Repay', tone: 'neutral', sentence: 'Your loan is active.' },
  Closed: { phase: 'Repay', tone: 'neutral', sentence: 'Your loan is fully repaid.' },
  Rejected: { phase: null, tone: 'neutral', sentence: "We can't fund this application." },
}

/**
 * Hub H1 per status. Not in the spec's table — Screen 8 needs a heading per
 * status, so these are the sentences above shortened. Copy awaiting PO
 * sign-off, not behaviour.
 */
export const CLIENT_STATUS_HEADING: Record<LoanApplicationStatus, string> = {
  Draft: 'Finish your application',
  Submitted: "We've got your application",
  Screening: "We're screening your documents",
  DueDiligence: "We're checking your business details",
  Evaluation: "We're assessing your application",
  InfoRequested: 'We need something from you',
  Approved: "You've been approved",
  BoardApproved: "You've been approved",
  Contracting: 'Your contract is being prepared',
  Disbursed: 'Your funds have been paid out',
  InRepayment: 'Your loan is active',
  Closed: 'Your loan is fully repaid',
  Rejected: "We can't fund this application",
}

/** The 5-day line under the hub heading (spec §6). See sla.ts for the clock. */
export const SLA_LINE_COPY = {
  running: (dueAt: string) =>
    `We aim to pay out within 5 business days of you submitting, so by ${dueAt} if you're approved.`,
  overdue: () => "This is taking longer than our 5-day target. We're on it, and we'll update you here.",
  pausedClient: () => "We're waiting for you. Our 5-day clock is paused until you reply.",
  pausedBoard: () =>
    'Your application is with our board, which meets weekly. Our 5-day clock is paused until they sign off.',
} as const

export function isTerminal(s: LoanApplicationStatus): boolean {
  return s === 'Rejected' || s === 'Closed'
}
