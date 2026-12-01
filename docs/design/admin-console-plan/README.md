# Admin Console Redesign: Implementation Plan (overview)

**Status:** Draft for review · **Date:** 2026-12-01
**Spec:** [`../admin-console-redesign-spec.md`](../admin-console-redesign-spec.md)
**Depends on:** [`../client-portal-plan/`](../client-portal-plan/README.md) phases 1 and 2 (tokens, ui-kit components, `applyTenantTheme`, `PHASE_OF_STATUS`, `CLIENT_STATUS_COPY`, `holidays.ts`, `sla.ts`), and its conventions (README §3 there).
**Supersedes:** `admin-ui/flow-redesign-spec.md`, `admin-ui/flow-redesign-tickets.md` and `docs/admin-ui-design-implementation-plan.md` (written for the legacy Intern/Originator/LoanOfficer roles).

---

## 1. Scope rule: frontend only

The product owner confirmed on 2026-12-01 that the console **must run on the current backend**. Spec §4 ("Backend changes (required)") is **out of scope in full**: no claim or release endpoints, no `info_requested_from_status`, no `next-step`, `queue` or `board` endpoints, no new notifications.

| Allowed | Not allowed |
|---|---|
| `admin-ui/**`, `packages/domain`, `packages/ui-kit`, `packages/client-core` | Any change under `backend-node/**` or `infra/supabase/migrations/**` |
| Test seed data (`infra/supabase/seed/seed-test-*.sql`) | New endpoints, fields or side effects |

Wherever the spec depends on spec §4, the phase files describe what the UI does with today's API. **On those points this plan wins over the spec.** The spec copy that would promise something the system doesn't do is replaced; the list is in §5 and needs PO sign-off.

---

## 2. The backend rules the UI must follow

These are enforced by `applications.service.ts`, `documents.service.ts`, `tasks.service.ts`, `loans.service.ts` and the DB triggers. The UI mirrors them; it can't change them. Every phase refers back here.

### 2.1 Visibility and assignment

| Role group | Roles | Sees (`GET /api/applications`) | Can assign (`PUT /api/applications/:id`) |
|---|---|---|---|
| STAFF | SuperAdmin, Admin, ProgramManager, Board | every case | yes: any user, or null, on non-draft cases |
| ASSIGNED | IntakeClerk, ProgramOfficer, RiskAnalyst, ReviewCommittee, Legal, FinanceOfficer | **only cases assigned to them** | no |

**Advancing never changes the assignee.** There is no "unclaimed" pool for stage workers.

### 2.2 Transitions (`POST /api/applications/:id/status` with `{ toStatus, note }`)

| From | To (allowed) | Who may move forward | Who may decline |
|---|---|---|---|
| Submitted | Screening, InfoRequested, Rejected | IntakeClerk | IntakeClerk, PM, Board |
| Screening | DueDiligence, InfoRequested, Rejected | ProgramOfficer | ProgramOfficer, PM, Board |
| DueDiligence | Evaluation, InfoRequested, Rejected | RiskAnalyst (risk grade required) | RiskAnalyst, PM, Board |
| Evaluation | Approved, Rejected | ReviewCommittee, PM (every required document must be Verified: DB trigger) | ReviewCommittee, PM, Board |
| InfoRequested | Submitted, Screening | → Submitted: **anyone with access**. → Screening: **Admin only** (no stage owner). | not allowed |
| Approved | BoardApproved, Rejected | Board (the loan is booked here) | Board, PM |
| BoardApproved | Contracting, Rejected | Legal | Legal, PM, Board |
| Contracting | Disbursed (automatic, on disbursement in Money) | n/a | n/a |
| Disbursed | InRepayment (automatic, on first repayment) | n/a | n/a |
| InRepayment | Closed (automatic, at zero balance) | n/a | n/a |

Admin and SuperAdmin may make any allowed transition. "PM" means ProgramManager.

### 2.3 Requests to the client

- **Question:** moving the case to `InfoRequested` with a `note` creates a client task ("Info requested from applicant: {note}", due in 7 days) plus a case note. The client answers by completing the task with a note, which appears in the case notes. **Only possible from Submitted, Screening and DueDiligence.**
- **Document request:** `POST /api/applications/:appId/document-requests` (`docType`, `customName` for `Other`, `details`, `fileType`). **No status change.** One open request per `docType` (a 409 duplicate otherwise; `Other` is exempt). The client fulfils it by uploading; `POST …/:requestId/cancel` withdraws it.
- **Verify:** `POST …/documents/:docId/verify` with `{ status: 'Verified' | 'Rejected', note? }`. No other side effects.

### 2.4 Known backend issue outside this scope

The database access rules (RLS) on `loan_applications` and its child tables list only the legacy roles (Admin, LoanOfficer, Intern, Originator), and the API runs every request under RLS. **A user with only workflow roles may see no cases at all.** Phase 0 checks this. If it fails, raise a backend ticket. This plan can't fix it, and stage-worker QA is blocked until it's fixed.

---

## 3. Phases

| Phase | File | Ships |
|---|---|---|
| 0 | [phase-0-setup.md](./phase-0-setup.md) | Access check, staff test users, a seeded case in every status, baseline screenshots |
| 1 | [phase-1-foundations.md](./phase-1-foundations.md) | `STAGE_OWNER`/labels in domain, `nextStep.ts`, admin tokens, SLA pill and bar, theme wiring |
| 2 | [phase-2-shell.md](./phase-2-shell.md) | Role-aware sidebar, tablet rail, phone tab bar, Me page, landing routes, bell, `/tasks` |
| 3 | [phase-3-case-rows-and-queue.md](./phase-3-case-rows-and-queue.md) | `useCaseRows` data layer, My queue (A1), the staff Assign section, phone queue (A8) |
| 4 | [phase-4-case-workspace.md](./phase-4-case-workspace.md) | Case header, phase bar, Next step panel, tabs, Activity merge, phone case (A9) |
| 5 | [phase-5-documents-requests-dialogs.md](./phase-5-documents-requests-dialogs.md) | Documents review (A4), Request info (A7), Advance/Approve/Decline (A6) |
| 6 | [phase-6-credit-and-pricing.md](./phase-6-credit-and-pricing.md) | Credit & pricing tab with live quote (A5) |
| 7 | [phase-7-pipeline-board.md](./phase-7-pipeline-board.md) | Pipeline board (A2) |
| 8 | [phase-8-restyle-and-cleanup.md](./phase-8-restyle-and-cleanup.md) | Loans, reports, user access, profile and login restyle; deletions |

The order matches spec §10. One PR per phase. Every phase leaves the console usable end to end: staff can always take a case from Submitted to Disbursed.

---

## 4. Spec features vs current backend (summary)

| # | Spec | UI behaviour in this plan | Phase |
|---|---|---|---|
| F1 | Shared team queues and Claim (AR-2) | No Claim. Managers assign. "My queue" = assigned to me in statuses my roles own. Staff get an "Assign" section (unassigned cases plus "Needs reassigning"). | 3 |
| F2 | Advancing sends the case to the next team queue | The case stays assigned to the advancer. It leaves their "Needs my action" and appears in staff "Needs reassigning". | 3, 5 |
| F3 | Server-checked checklist, `GET /next-step` | `packages/domain/nextStep.ts` computes it in the browser. The forward button is locked until complete. The server enforces only §2.2. Confirmations are saved as a note. | 1, 4, 5 |
| F4 | Any request moves the case to `InfoRequested` from any stage | Questions use `InfoRequested` (only Submitted, Screening and DueDiligence). Document requests leave the status unchanged. | 5 |
| F5 | Automatic return to the previous status | Manual: "Client has responded: move to Submitted" (anyone), plus "Move to Screening" (Admin). The panel warns which stages must be repeated. | 4 |
| F6 | "Ask for a new copy" sends the case to `InfoRequested` | Reject (with reason) plus a document request (reason in `details`). Status unchanged. | 5 |
| F7 | Release (Admin only) | "Unassign" shown only to Admin; the reason is saved as a note | 4 |
| F8 | Reassign only to owner-role holders | The picker lists only owner-role holders (`GET /api/users/assignable` returns roles) | 3, 4 |
| F9 | Queue and board endpoints with SLA | Built in the browser: list plus per-row history (and requests and tasks) | 3, 7 |
| F10 | "Done this week" | From per-row history: a row `changedBy = me` within 7 days | 3 |
| F11 | "Client replied" panel | Requests fulfilled or client tasks completed since my last visit (localStorage timestamp) | 3 |
| F12 | New staff notifications (AR-7) | Not generated. The bell shows existing notifications. The overdue sort and red pill cover "overdue". | 2 |
| F13 | Board SLA per card | Full clock from history. If there are too many open cases (phase 0 count), use a simple clock labelled "approx." | 7 |
| F14 | "Keep it" checkbox | Dropped (the assignee always stays) | 5 |
| F15 | Decline at any stage | Hidden while `InfoRequested` ("Move it back first, then decline.") | 4 |
| F16 | Staff-only notes | Notes are API-readable by the client (not shown in their UI). A warning line under note boxes. | 4 |

---

## 5. Spec copy that must change (Q3)

| Where | Spec copy | Replacement |
|---|---|---|
| A1 sub | "Cases waiting on you, most urgent first. Every case has 5 business days from submission to payout." | unchanged |
| A1 team section | "{Role} team queue · {n} unclaimed" | staff only: "Assign · {n} cases need an owner" |
| A1 empty | "You're all caught up." + team queue link | "You're all caught up." |
| A3 owner pill | "Owner: … / Unclaimed (Claim)" | "Owner: you / {name} / Unassigned" (+ "Assign" for staff) |
| A6 destination card | "Goes to the {Role} team queue. The first {role} to claim it owns {next status}." | "It stays assigned to you until a manager assigns it to a {role}." |
| A6 success | "{business} is in the {Role} queue." | "{business} is now at {next status label}." |
| A7 notice (question) | "…the case comes back to you automatically." | "The case moves to **Info requested** and the 5-day clock pauses. When the client replies, move it back from the case page." |
| A7 notice (document) | same | "The client sees this request on their hub. The case stays where it is." |
| A7 toast | "Request sent. We'll bring this case back when {client} replies." | "Request sent." |
| §6 InfoRequested row | "The case returns automatically (AR-3)" | the phase 4 "Waiting on the client" panel |

---

## 6. Open questions (product owner)

| # | Question | Default |
|---|---|---|
| Q1 | Raise backend tickets for the spec §4 items left out (claiming, return to the previous status, `InfoRequested` from any stage, server-checked checklists, AR-7 notifications, workflow-role RLS)? | Listed in release notes; no tickets until asked |
| Q2 | Notes are readable by the client through the API (not their UI). Acceptable for now? | Yes, with the warning line |
| Q3 | Approve the §5 copy changes | Use the replacements |
| Q4 | "Day {elapsed} of 5" reads "Day 0 of 5" on the submission day | Spec copy as written |

---

## 7. Definition of done (every phase)

Same as the client plan README §3.4, plus:
- [ ] Checked as each role: Admin, ProgramManager, Board, IntakeClerk, ProgramOfficer, RiskAnalyst, ReviewCommittee, Legal and FinanceOfficer (phase 0 users). Stage-worker checks depend on §2.4.
- [ ] Every action the UI offers is allowed by §2 for that role. Never show a button the server would reject.
