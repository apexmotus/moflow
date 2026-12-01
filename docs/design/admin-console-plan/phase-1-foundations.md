# Phase 1: Foundations (stage rules, Next step logic, admin tokens)

**Goal:** the pure logic every admin screen needs (who owns a stage, what the next step is, whether it can be taken) plus the admin-specific tokens and SLA components. Admin pages don't change behaviour yet.
**Depends on:** client plan phases 1 and 2; admin phase 0.
**Spec:** §2 (AR-1, AR-4, AR-5), §5 (admin tokens), §6 (Next step per status). README §2 (backend rules) and §4 F3.
**PR title:** `feat(admin): stage ownership and next-step logic in domain, admin tokens, SLA pill`

---

## 1. Outcome

- `packages/domain/status.ts` exports `STAGE_OWNER`, `STAGE_LABELS`, `stageLabel()`, `FORWARD_EDGE`, `DECLINE_ROLES` and `canDeclineFrom()`, matching the backend exactly (README §2.2).
- `packages/domain/nextStep.ts` exports `computeNextStep()`.
- A drift test **fails CI** if `STAGE_OWNER` or the transitions in `packages/domain` stop matching `backend-node/src/applications/applications.service.ts`.
- admin-ui loads the shared ui-kit CSS. The sidebar, table and SLA tokens exist, and `SlaPill`, `SlaBar` and `docTone()` are ready.
- The three superseded docs carry a banner.

## 2. Files

| Action | Path |
|---|---|
| Edit | `packages/domain/status.ts` |
| New | `packages/domain/nextStep.ts` |
| New | `packages/domain/test-next-step.mjs`, `packages/domain/test-stage-drift.mjs` |
| Edit | `admin-ui/src/lib/stageLabels.ts`: becomes a re-export |
| Edit | `admin-ui/src/main.tsx`: CSS import order (client README §3.2) |
| Edit | `packages/ui-kit/styles/components.css`: admin tokens |
| New | `packages/ui-kit/components/SlaPill.tsx`, `SlaBar.tsx` |
| New | `admin-ui/src/features/case/docTone.ts` |
| Edit | `admin-ui/flow-redesign-spec.md`, `admin-ui/flow-redesign-tickets.md`, `docs/admin-ui-design-implementation-plan.md`: superseded banner |
| Edit | `.github/workflows/ci-cd.yml`: two test steps |

## 3. Steps

### 3.1 `status.ts` additions

```ts
/** Who may move a case OUT of each status (forward). Mirrors applications.service.ts STAGE_OWNER. */
export const STAGE_OWNER: Partial<Record<LoanApplicationStatus, readonly string[]>> = {
  Submitted: ['IntakeClerk'],
  Screening: ['ProgramOfficer'],
  DueDiligence: ['RiskAnalyst'],
  Evaluation: ['ReviewCommittee', 'ProgramManager'],
  Approved: ['Board'],
  BoardApproved: ['Legal'],
  Contracting: ['FinanceOfficer'],
  Disbursed: ['FinanceOfficer'],
  InRepayment: ['FinanceOfficer'],
}

/** The single forward move the redesign offers per status (null = no forward button). */
export const FORWARD_EDGE: Partial<Record<LoanApplicationStatus, LoanApplicationStatus>> = {
  Submitted: 'Screening', Screening: 'DueDiligence', DueDiligence: 'Evaluation',
  Evaluation: 'Approved', Approved: 'BoardApproved', BoardApproved: 'Contracting',
}

/** Statuses that may move to Rejected (from LOAN_STATUS_TRANSITIONS). */
export const DECLINABLE: readonly LoanApplicationStatus[] =
  ['Submitted', 'Screening', 'DueDiligence', 'Evaluation', 'Approved', 'BoardApproved']

export const STAGE_LABELS: Partial<Record<LoanApplicationStatus, string>> = {
  DueDiligence: 'Due diligence', InfoRequested: 'Info requested',
  BoardApproved: 'Financing stage', Contracting: 'Contracting stage',
  Disbursed: 'Disbursements', InRepayment: 'Post investment',
}
export function stageLabel(s: string): string {
  return STAGE_LABELS[s as LoanApplicationStatus] ?? s.replace(/([a-z])([A-Z])/g, '$1 $2')
}

const has = (roles: readonly string[], ...want: string[]) =>
  roles.some((r) => want.some((w) => r.toLowerCase() === w.toLowerCase()))
export const isAdminRole = (roles: readonly string[]) => has(roles, 'Admin', 'SuperAdmin')

/** Mirrors ensureTransitionAllowed() for a forward move. */
export function canMoveForward(roles: readonly string[], from: LoanApplicationStatus): boolean {
  return isAdminRole(roles) || has(roles, ...(STAGE_OWNER[from] ?? []))
}
/** Mirrors ensureTransitionAllowed() for → Rejected. */
export function canDeclineFrom(roles: readonly string[], from: LoanApplicationStatus): boolean {
  if (!DECLINABLE.includes(from)) return false
  return isAdminRole(roles) || has(roles, ...(STAGE_OWNER[from] ?? []), 'ProgramManager', 'Board')
}
/** InfoRequested exits (README §2.2): → Submitted for anyone with access; → Screening Admin only. */
export function infoRequestedExits(roles: readonly string[]): LoanApplicationStatus[] {
  return isAdminRole(roles) ? ['Submitted', 'Screening'] : ['Submitted']
}
/** Statuses a set of roles owns, for the queue filter. */
export function statusesOwnedBy(roles: readonly string[]): LoanApplicationStatus[] {
  return (Object.keys(STAGE_OWNER) as LoanApplicationStatus[]).filter((s) => has(roles, ...(STAGE_OWNER[s] ?? [])))
}
```

The sentence-case labels ("Due diligence", "Info requested") follow spec §5.8. Today's `stageLabels.ts` says "Due Diligence" in title case. `admin-ui/src/lib/stageLabels.ts` becomes `export { stageLabel } from '../../../packages/domain/status'`.

### 3.2 `nextStep.ts`

```ts
import { FORWARD_EDGE, STAGE_OWNER, canMoveForward, canDeclineFrom, infoRequestedExits, isAdminRole,
         stageLabel, type LoanApplicationStatus } from './status'

export type CaseTab = 'overview' | 'documents' | 'credit' | 'money' | 'activity' | 'advisory'
export type CheckId = 'assigned' | 'no-open-requests' | 'docs-verified' | 'risk-graded' | 'disbursed'
export type ConfirmationId = 'confirm-intake' | 'confirm-term-sheets'

export type NextStepFacts = {
  status: LoanApplicationStatus
  assignedToUserId: string | null
  requiredDocTypes: string[]
  documents: { docType: string; status: string }[]           // GET …/documents
  pendingRequests: { id: string; label: string }[]           // document_requests with status Pending
  openClientTasks: { id: string; title: string }[]           // tasks assigned to the client, status Open
  riskGrade: string | null
  loanStatus?: string | null                                  // from GET /api/loans/:id
}
export type Viewer = { userId: string; roles: string[] }

export type NextStep = {
  title: string
  guidance: string
  checks: { id: CheckId; label: string; done: boolean; tab?: CaseTab }[]
  confirmations: { id: ConfirmationId; label: string }[]
  primary:
    | { kind: 'advance'; to: LoanApplicationStatus; label: string; enabled: boolean }
    | { kind: 'goto'; tab: CaseTab; label: string }            // first incomplete item, or Money
    | { kind: 'none' }
  forward: { to: LoanApplicationStatus; label: string; enabled: boolean } | null
  helper: string | null                                        // "Unlocks when every box above is ticked."
  canAct: boolean                                              // viewer may move this stage
  canDecline: boolean
  waiting?: { exits: LoanApplicationStatus[]; cameFrom: LoanApplicationStatus | null }  // InfoRequested only
  nextActionLabel: string                                      // for queue rows
}
```

**Per-status table.** Titles and guidance are spec §6 verbatim; checks, confirmations and labels follow the spec too.

| Status | Checks (in order) | Confirmations | Forward |
|---|---|---|---|
| Submitted | assigned · no-open-requests | confirm-intake: "I've confirmed the intake details" | → Screening "Send to Screening" |
| Screening | assigned · docs-verified · no-open-requests | n/a | → DueDiligence "Send to Due diligence" |
| DueDiligence | assigned · risk-graded (tab `credit`) · no-open-requests | n/a | → Evaluation "Send to Evaluation" |
| Evaluation | assigned · docs-verified · no-open-requests | n/a | → Approved "Approve" |
| Approved | no-open-requests | n/a | → BoardApproved "Authorise funding" |
| BoardApproved | n/a | confirm-term-sheets: "Term sheets are drawn up" | → Contracting "Send to Contracting stage" |
| Contracting | disbursed (tab `money`; done when `loanStatus` is `Disbursed`) | n/a | none; primary = goto money "Go to Money" |
| Disbursed | n/a | n/a | none; primary = goto money "Go to Money" |
| InRepayment | n/a | n/a | none; primary = goto money "Go to Money" |
| InfoRequested | n/a | n/a | none; `waiting` set |
| Draft, Rejected, Closed | n/a | n/a | none; primary none |

Check labels:
- `assigned`: "Assigned to you". **For Admin/SuperAdmin**, the check is done when `assignedToUserId` isn't null and the label is "Assigned to {someone}". That mirrors the backend's Admin override (README §2.2). Without anyone assigned, even Admin sees it unticked.
- `docs-verified`: "All {total} documents verified" when done; otherwise "{verified} of {total} documents verified". A type counts as verified when at least one doc of that type has `status === 'Verified'` (the rule the Approved trigger uses).
- `no-open-requests`: "No open client requests" when done; otherwise "{n} open client request(s)". n = pending requests plus open client tasks.
- `risk-graded`: "Risk grade saved".
- `disbursed`: "Disbursement recorded".

Rules:
- `canAct = canMoveForward(viewer.roles, status)`.
- `forward.enabled = canAct && every check done`. Confirmations are enforced in the dialog, not here.
- `primary`:
  - Contracting, Disbursed, InRepayment: `goto money`.
  - Otherwise, if any check isn't done and it has a `tab`: `goto` that tab, labelled by type (`docs-verified`: "Review {unverified} documents"; `risk-graded`: "Set the risk grade"; `no-open-requests`: "See open requests", tab `activity`). `forward` is shown disabled with `helper = 'Unlocks when every box above is ticked.'`.
  - If only `assigned` is unticked: primary none, with helper "Ask a manager to assign this case to you." (or "Assign it to yourself" for staff holding the owner role).
  - When everything is done: `advance`.
- `canDecline = canDeclineFrom(viewer.roles, status)` (false for InfoRequested, README F15).
- `waiting` (InfoRequested): `exits = infoRequestedExits(viewer.roles)`. `cameFrom` comes from history; the caller passes it in, because facts don't include history. Add an optional `cameFrom` to the facts.
- `nextActionLabel`: the primary label, or "Waiting on client" (InfoRequested), or "View" (none).
- **Never throws.** An unknown status returns `{ title: stageLabel(status), checks: [], primary: { kind: 'none' }, … }`.

### 3.3 Tests

**`test-next-step.mjs`** (one block per row of the table):
- Submitted, assigned to the viewer (IntakeClerk), no requests: forward enabled, confirmations `['confirm-intake']`.
- Screening with 9 of 10 verified: `docs-verified` not done, primary `goto documents` "Review 1 documents" (fix the plural to "Review 1 document"), forward disabled with the helper.
- Screening, everything done, but the viewer is a RiskAnalyst: `canAct` false and forward disabled.
- DueDiligence without a grade: primary `goto credit` "Set the risk grade".
- Evaluation as ProgramManager: `canAct` true (PM owns Evaluation).
- Approved as Board, unassigned: forward enabled (no assignment check).
- BoardApproved as Legal: no checks, forward enabled, confirmation `confirm-term-sheets`.
- Contracting: primary `goto money`, no forward. `disbursed` is done only when `loanStatus === 'Disbursed'`.
- InfoRequested as ProgramOfficer: `waiting.exits = ['Submitted']`. As Admin: `['Submitted', 'Screening']`. `canDecline` false.
- Admin on Screening, assigned to someone else: `assigned` done ("Assigned to someone"), `canAct` true.
- Admin on Screening, unassigned: `assigned` not done.
- An open client task on Screening (legacy) blocks `no-open-requests`.
- Draft, Rejected and Closed: primary none, `canDecline` false.

**`test-stage-drift.mjs`:** read `backend-node/src/applications/applications.service.ts` as **text**. Extract the `LOAN_STATUS_TRANSITIONS` and `STAGE_OWNER` object literals with a regex over the `const NAME: Record<string, string[]> = { … };` blocks, and parse each `Key: ['A', 'B'],` line. Assert:
- `STAGE_OWNER` in domain deep-equals the backend's.
- `LOAN_STATUS_TRANSITIONS` in domain deep-equals the backend's.
- For every `FORWARD_EDGE` entry, the target is in the backend's transitions for that status.
- `DECLINABLE` is exactly the statuses whose backend transitions include `Rejected`.

The message on failure: "packages/domain and backend-node disagree on {X}. The UI would offer moves the API rejects (or hide moves it allows)." This doesn't change the backend; it only reads it.

Add both to CI.

### 3.4 Admin tokens (`packages/ui-kit/styles/components.css`)

```css
.ui-sidebar--admin { width: 232px; background: #ECE5D8; color: #3B463F; }
.ui-sidebar--admin .ui-sidebar__item[aria-current="page"] { background: #fff; color: var(--brand-800); font-weight: 700; }

.ui-table { width: 100%; border-collapse: separate; border-spacing: 0; background: var(--surface);
            border: 1px solid var(--line); border-radius: var(--radius-card); overflow: hidden; }
.ui-table thead th { background: #FAF8F4; font-size: 12px; font-weight: 700; text-transform: uppercase;
                     letter-spacing: .04em; color: var(--muted); text-align: left; padding: 10px 16px; }
.ui-table tbody td { height: 68px; padding: 0 16px; border-top: 1px solid var(--line); vertical-align: middle; }
.ui-table tbody tr:hover { background: #FBF9F5; }
@media (max-width: 767px) { .ui-table--cards thead { display: none; } /* rows render as cards: phase 3 */ }
```
Row height of 68px sits inside the spec's 64–72px range.

### 3.5 `SlaPill` and `SlaBar` (ui-kit)

- `SlaPill({ clock }: { clock: SlaClock })` renders `StatusPill` with `tone = slaTone(clock)`, the clock icon (override the tone's icon with `clock` for every state; spec §5 says "always with a clock icon and words") and `slaLabel(clock)`. It renders nothing when `slaTone` is null (n/a, met).
- `SlaBar({ clock })` is a 6px bar, `role="img"` with `aria-label` "{elapsed} of 5 business days used", width `min(elapsed / 5, 1) × 100%`, coloured `var(--status-{tone}-fg)`. When paused, use the `missing` colour and a striped background.

Both take an already-computed `SlaClock`; computing it is the caller's job (phase 3's `useCaseRows`).

### 3.6 Document tone (`admin-ui/src/features/case/docTone.ts`)

```ts
export type DocReviewState = 'verified' | 'toCheck' | 'newCopyAsked' | 'notUploaded'
export function docReviewState(docType: string, docs: { docType: string; status: string }[], pendingRequestTypes: Set<string>): DocReviewState
// verified: any Verified; newCopyAsked: pending request for the type OR all docs Rejected; toCheck: any Pending/Uploaded; notUploaded: none
export const DOC_STATE_PILL: Record<DocReviewState, { tone: SlaTone; word: string }> = {
  verified: { tone: 'verified', word: 'Verified' }, toCheck: { tone: 'missing', word: 'To check' },
  newCopyAsked: { tone: 'rejected', word: 'New copy asked' }, notUploaded: { tone: 'missing', word: 'Not uploaded' },
}
```
The words and tones come from spec §5. Admin uploads use `status = 'Uploaded'` (`uploadDocumentFlow` default) and client uploads use `Pending`. Both count as "To check".

### 3.7 Admin CSS import

`admin-ui/src/main.tsx` uses the same order as client README §3.2. Check every admin page still renders (legacy CSS stays in this phase).

### 3.8 Superseded banners

At the top of each old doc: `> **Superseded (2026-12-01)** by docs/design/admin-console-plan/. Kept for history; don't build from this.`

## 4. Acceptance

- [ ] `test-next-step.mjs` and `test-stage-drift.mjs` pass in CI.
- [ ] Temporarily edit a backend `STAGE_OWNER` line locally: the drift test fails with the clear message.
- [ ] `npm run build` passes in both apps.
- [ ] admin-ui works as before; colours come from the tenant (client phase 1).

## 5. Out of scope

Any screen. `nextStep.ts` is used from phase 3 on.
