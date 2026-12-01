# Phase 4: Case workspace (A3) and phone case (A9)

**Goal:** rebuild `/case/:id` around **one Next step**: a header with SLA and owner, a 5-segment phase bar, six tabs (Activity merges Tasks, Notes and History), and a right-rail Next step panel computed by `computeNextStep`. The free-choice status dropdown and side form are removed.
**Depends on:** phases 1–3.
**Spec:** A3, A9, §6, §7.2–7.4. README §4 F3, F5, F7, F8, F15, F16.
**PR title:** `feat(admin): case workspace with next-step panel, phase bar, merged activity`

---

## 1. Outcome

- `/case/:id` with `?tab=overview|documents|credit|money|activity|advisory`. Redirects: `pricing` → `credit`; `tasks`, `notes`, `history` → `activity`.
- The right rail (desktop) holds the Next step panel, then Latest activity with "Add a note".
- **Interim actions** (replaced by phase 5's dialogs):
  - The forward button opens the existing `ConfirmDialog`, which calls `transitionStatus`.
  - "Ask the client for something" opens the existing `RequestDocumentModal`.
  - Decline opens `ConfirmDialog` with a required reason.

  This keeps every case movable after this PR merges.
- Phone: compact header, scrolling tabs, sticky footer with the main action.

## 2. Files

| Action | Path |
|---|---|
| Rewrite | `admin-ui/src/pages/CasePage.tsx` → layout only (about 200 lines) |
| New | `admin-ui/src/features/case/useCaseData.ts` |
| New | `admin-ui/src/features/case/caseFacts.ts` (builds `NextStepFacts`; pure, tested) |
| New | `admin-ui/src/features/case/{CaseHeader,PhaseBar,OwnerPill,NextStepPanel,WaitingPanel,LatestActivity,NoteComposer,CaseTabs,CaseNav}.tsx` |
| New | `admin-ui/src/features/case/tabs/{OverviewTab,ActivityTab}.tsx` |
| Move | `CasePage.tsx` `MoneyTab` → `features/case/tabs/MoneyTab.tsx` (restyle only) |
| Keep | `features/applications/CaseDocuments.tsx` (the Documents tab until phase 5), `CasePricing.tsx` + `DueDiligenceDecision.tsx` (the Credit tab until phase 6), `CaseAdvisory.tsx` (restyle only) |
| New | `admin-ui/src/features/case/activityModel.ts` (pure, tested) |
| New | `admin-ui/scripts/test-case.mjs` |
| Delete | `components/shared/LifecycleRail.tsx`, `components/shared/CaseDrawer.tsx` (if unused after this phase; grep first), and `NextStepCard` inside the old `CasePage` |

## 3. Data (`useCaseData(id)`)

| Query key | Call | Notes |
|---|---|---|
| `['app', id]` | `getApplication(id)` | the detail, including `riskGrade`, `interestRateOverride`, `loanId`, `clientDetails` and the step 2 fields |
| `['app-history', id]` | `getHistory(id)` | SLA, activity, `cameFrom` |
| `['app-docs', id]` | `getDocuments(id)` | checklist and Documents tab |
| `['app-requests', id]` | `getDocumentRequests(id)` | checklist, waiting panel |
| `['app-tasks', id]` | `listTasks({ applicationId: id })` | activity, client tasks |
| `['app-notes', id]` | `listNotes(id)` | activity |
| `['doc-reqs', productId]` | `GET /api/document-requirements?productId=` | the required types (`requiredAtStatus === 'Submitted' && isRequired`) |
| `['loan', loanId]` | `getLoan(loanId)` | Money tab, the `disbursed` check |
| `['assignable-users']` | `listAssignableUsers()` | names, roles, internal user set |
| `['user-profiles', ids]` | `getUserProfiles(ids)` | names for `changedBy` and `createdBy` ids not in the assignable list (for example the client) |

`staleTime: 30_000`. After any mutation, invalidate the case keys **and** `['applications']` (so the queue updates).

**`caseFacts.ts`:**
```ts
export function buildFacts(d: CaseData, internalUserIds: Set<string>): NextStepFacts & { cameFrom: LoanApplicationStatus | null } {
  return {
    status: d.app.status, assignedToUserId: d.app.assignedToUserId,
    requiredDocTypes: d.requirements.map((r) => r.docType),
    documents: d.docs.map(({ docType, status }) => ({ docType, status })),
    pendingRequests: d.requests.filter((r) => r.status === 'Pending').map((r) => ({ id: r.id, label: r.customName ?? getDocumentLabel(r.docType) })),
    openClientTasks: d.tasks.filter((t) => t.status === 'Open' && t.assignedTo && !internalUserIds.has(t.assignedTo))
                            .map(({ id, title }) => ({ id, title })),
    riskGrade: d.app.riskGrade ?? null,
    loanStatus: d.loan?.status ?? null,
    cameFrom: lastInfoRequestedFrom(d.history),
  }
}
```
A task assigned to someone **not** in the internal users set is treated as a client task. That covers the `createInfoRequestedFollowUp` tasks.

## 4. Layout

### 4.1 Desktop (≥ 1024px)

```
┌ CaseNav: "← My queue"                                   "Case 2 of 7 in your queue · Next case →" ┐
├ CaseHeader: H1 business name                                         [SlaPill] [OwnerPill]       ┤
│   sub: R 500 000 · 6 months · Working capital · Thabo Mokoena · #A1B2C3D4                        │
├ PhaseBar (5 segments)                                                                            ┤
├──────────────── main 2fr ──────────────────────┬────────── rail 1fr ──────────────────────────────┤
│ CaseTabs                                       │ NextStepPanel                                    │
│ tab content                                    │ LatestActivity (2 items + "Add a note")          │
└────────────────────────────────────────────────┴──────────────────────────────────────────────────┘
```
- Tablet (768–1023px): one column, with the Next step panel above the tabs (spec §7.2).
- Phone: §4.9.

### 4.2 `CaseNav`

- "← My queue" goes back to `/queue?filter=<filter>` when `from=queue`. Otherwise it goes to `/pipeline` for staff without owned statuses, else `/queue`.
- The right side shows only when `from=queue`: `useCaseRows()` gives the current filter's list, `index = rows.findIndex(id)`, and `next = nextCaseAfter(rows, id)`. It reads "Case {index + 1} of {n} in your queue · Next case →", and Next goes to `/case/{next.id}?from=queue&filter=…`. When there's no next row: "Last case in your queue".

### 4.3 `CaseHeader` and `OwnerPill`

- H1: business name. Sub: "**R {amount}** · {term} months · {purpose category} · {client full name} · #{ref}". Missing parts are omitted, never "—".
- `SlaPill` from `slaClock(history)`.
- `OwnerPill` (README §5 copy):
  - assigned to the viewer: "Owner: you"
  - assigned to someone else: "Owner: {name}"
  - unassigned: "Unassigned"
- For STAFF, the pill is a button that opens the phase 3 `AssignPicker` (Reassign). For Admin/SuperAdmin, the picker also has **"Unassign"** (README F7). It requires a reason (a textarea), then sends `assignApplication(id, {})`. Omitting `assignedToUserId` makes the API store null. Then `createNote(id, 'Unassigned by {name}: {reason}')`.

### 4.4 `PhaseBar`

Five segments (`PHASES`). Done and current segments are brand-800, future ones `--line`. Labels under each segment; the current one is bold and reads "{phase} · {stageLabel(status)}". Rejected: every segment `--line`, plus a `rejected` StatusPill "Declined" beside the bar. Closed: all done. It's an `<ol>` with `aria-current="step"` on the current segment. This replaces `LifecycleRail` (the 11-step tracker).

### 4.5 `NextStepPanel`

Renders `computeNextStep(facts, viewer)` (phase 1). Structure:

1. The eyebrow "Next step", then `title` (H2) and `guidance` (one line).
2. The checklist, a `<ul>` where each item has an icon (check-circle in verified colour, or an empty circle in muted) and its label. Items with a `tab` are links to that tab. Visually hidden text: "done" or "not done".
3. The main button:
   - `primary.kind === 'goto'`: a `Button` "{label}" switching to the tab.
   - `primary.kind === 'advance'`: a `Button` "{forward.label}".
   - `none`: no button.
4. When the primary is `goto` and `forward` exists: a **disabled** secondary button with `forward.label`, plus `helper` ("Unlocks when every box above is ticked.").
5. When `!canAct`: replace the buttons with the muted line "Only a {ownerRoles joined with 'or'} can move this case on." (plus the assignment hint from phase 1, where relevant).
6. Secondary actions:
   - "Ask the client for something": a secondary button, shown when the viewer can see the case and the status is in `Submitted…Contracting`.
   - Text links: "Reassign" (STAFF) and **"Decline application"** (`danger-text`, only when `canDecline`).
7. **Interim actions** (until phase 5):
   - Forward: `ConfirmDialog` "Send to {stageLabel(to)}?". On confirm, call `transitionStatus(id, to, note)` with an optional note textarea. When confirmations exist, show them as required checkboxes in the dialog and include them in a note posted after (the phase 5 rule).
   - Decline: `ConfirmDialog` with a required reason, then `transitionStatus(id, 'Rejected', reason)`.
   - Ask: open `RequestDocumentModal` (unchanged).
   - Surface every API error inline in the panel (for example the server's "Set the risk grade before advancing to Evaluation.").

### 4.6 `WaitingPanel` (status `InfoRequested`, README F5)

Shown in place of the checklist:
- Title "Waiting on the client". Sub: "The 5-day clock is paused."
- **Open requests:** each pending document request (label and `details`) with a "Withdraw" link. It calls `cancelDocumentRequest`, with a confirm step.
- **The client's question:** each client task.
  - Open: the question (the task title, prefix stripped) plus "Waiting for a reply".
  - Completed: "Replied", plus the client's reply text, which is the latest note created by a non-internal user after the task was created.
- **Move it back:** the main button "Client has responded: move to Submitted". It calls `transitionStatus(id, 'Submitted', 'Client responded.')`.
- For Admin, a secondary button "Move to Screening".
- When `cameFrom` exists and isn't `Submitted`, a `pending` notice: "This case came from {stageLabel(cameFrom)}. Moving it to Submitted means it goes through {the stages between} again." For example, from DueDiligence: "Screening and Due diligence". For Admin with `cameFrom` DueDiligence or later: "Move to Screening skips Intake, but Due diligence must still be repeated." This is the current backend graph (README §2.2), shown plainly so staff aren't surprised.
- Decline isn't offered (README F15). The helper text reads "To decline, move it back first."

### 4.7 `LatestActivity` and `NoteComposer` (rail)

- The 2 newest items from the activity model (§4.8), then "See all activity", which switches to the Activity tab.
- `NoteComposer`: a textarea "Add a note" with a "Save note" button that calls `createNote`. Under it, the line "Notes are for staff. The applicant can't see them in their portal." (README F16, Q2).

### 4.8 Tabs

`CaseTabs`: a `role="tablist"` with `<a>` items (each tab is its own URL, `?tab=`), arrow-key navigation and `aria-selected`. Documents has a badge "{n} to check" (count of `toCheck` document states from phase 1's `docReviewState`). Advisory shows only when `activeTenant().features.nonFinancialSupport`.

**Redirect** in `CasePage`: read `tab`; if it's `pricing`, replace with `credit`; if it's `tasks`, `notes` or `history`, replace with `activity`. Use `replace: true`.

**Overview** (`OverviewTab`): three `<dl>` sections in a responsive grid.

| Section | Rows (source) |
|---|---|
| Business | Business name, CIPC number, Industry, Years and months in operation, Employees, Address, Province, Where it operates, Gender of primary director, SA ownership %, the impact ticks (from `clientDetails` and the step 2 fields on the detail) |
| Funding request | Amount, Term, Purpose category, How it will be used (the purpose text, `stripPurposeCategory`), Monthly revenue, Bank, Submitted on |
| Client | Full name, Phone, Email (if present) |

Missing values show **"Not provided"** in `--status-pending-fg` (spec), never "—".

**Activity** (`ActivityTab`, `activityModel.ts`):
```ts
export type ActivityItem =
  | { kind: 'status'; at: string; by: string; from: string | null; to: string; note: string | null }
  | { kind: 'note'; at: string; by: string; body: string; byClient: boolean }
  | { kind: 'task'; at: string | null; title: string; status: string; assignedTo: string | null; dueDate: string | null; forClient: boolean }
  | { kind: 'upload'; at: string; by: string; docLabel: string; byClient: boolean }
  | { kind: 'request'; at: string; label: string; state: 'requested' | 'fulfilled' | 'withdrawn' }
export function buildActivity(data: CaseData, names: Map<string, string>, internal: Set<string>): ActivityItem[]  // newest first
```
- Tasks have no `createdAt` in the API. Sort them by `dueDate − 7 days` when the title starts with "Info requested from applicant" (that follow-up is always due in 7 days), otherwise by `dueDate`. Undated tasks go at the end. This is a known approximation; note it in a code comment.
- Filter chips (`aria-pressed`): All · Notes · Tasks · Status changes · Client. "Client" = items with `byClient` or `forClient`, plus fulfilled requests.
- Composer at the top: a toggle between "Note" and "Task". A note calls `createNote`. A task calls `createTask({ applicationId, title, dueDate, assignedTo })`, with an assignee select of internal users.
- Status items read "Moved from {stageLabel(from)} to {stageLabel(to)}" with the note quoted.
- This replaces the old Tasks, Notes and History tabs. `CaseNotes` and `CaseTasks` are no longer rendered; delete them in phase 8 once unused.

**Documents:** the existing `CaseDocuments` for now (phase 5 replaces it).
**Credit & pricing:** the existing `CasePricing` plus `DueDiligenceDecision` for now (phase 6).
**Money:** the moved `MoneyTab`, restyled with `.ui-table`, `Button` and `StatusPill`. Behaviour unchanged.
**Advisory:** `CaseAdvisory`, restyled.

### 4.9 Phone (A9, < 768px)

- **Compact header:** a back chevron (44px, `aria-label="Back to My queue"`), the business name (truncated with an ellipsis), the line "R 500 000 · {phase}", and the `SlaPill`.
- **Tabs** scroll horizontally, with the active tab scrolled into view.
- **Sticky footer** (`StickyFooter`):
  - line 1: "Next step: {guidance}" (one line, truncated, full text in the panel)
  - row: the main button (52px, flex 1), labelled by the `primary` rules. Use the spec wording "{n} documents left" when `docs-verified` is the blocker.
  - next to it, a 52px icon button `chat` with `aria-label="Ask the client for something"`.
- The full `NextStepPanel` renders at the top of the Overview tab on phone.
- In `InfoRequested`, the footer shows "Client has responded: move to Submitted".

### 4.10 Removed

- The status dropdown (`allowedNextStatuses` usage), the "Change status" form, the free-text "Request info" (`infoMutation`) and the `statusTarget`/`statusNote` state.
- `LifecycleRail`.
- `grep -rn "allowedNextStatuses" admin-ui/src` must return nothing after this phase (spec A3 acceptance: "no status dropdown anywhere").

## 5. Edge cases

| Case | Behaviour |
|---|---|
| A case the viewer can't see (404 or 403 from the API) | "This case isn't available to you." with a link back to the queue |
| `Draft` case opened by staff | Read-only. Next step: "Still a draft · the applicant hasn't submitted yet." No actions. |
| `Rejected` | Next step title "Declined", the reason from the history note, no actions |
| Two staff advance the same case at once | The second gets a 400 "Invalid status transition". Show it inline and refetch. |
| `cameFrom` unknown (no history row into InfoRequested) | The notice is omitted |
| A `?tab=advisory` link while the flag is off | Fall back to `overview` |

## 6. Tests

`admin-ui/scripts/test-case.mjs`:
- `buildFacts`: a task assigned to the client id becomes an `openClientTask`; a task assigned to a staff id doesn't.
- `buildActivity`: order and kinds; the "Client" filter keeps client notes, client uploads and fulfilled requests; the Info-requested task is placed 7 days before its due date.
- The tab redirect map.
- `lastInfoRequestedFrom` returns the `fromStatus` of the latest row into InfoRequested.

Manual, using phase 0 seeds:
1. Mamello (ProgramOfficer): 9 of 10 checked, the main button "Review 1 document", forward disabled with the helper, and the Documents badge "1 to check".
2. Ubuntu (RiskAnalyst): "Set the risk grade" goes to the Credit tab.
3. Naledi (RiskAnalyst): forward "Send to Evaluation". The interim confirm moves the case. It now shows "Owner: you", it's out of the RiskAnalyst's needs list, and it appears under Admin's "Needs reassigning".
4. Amandla (ProgramOfficer): the waiting panel with the question and the rejected document's request. "Move to Submitted" works. As Admin, "Move to Screening" works.
5. Rivoni (Board): "Authorise funding" without being assigned.
6. Khanya (Legal): no checks. The interim confirm shows the "Term sheets are drawn up" checkbox, which is required.
7. Pula (FinanceOfficer): "Go to Money" opens the Money tab; recording a disbursement moves the case to Disbursements.
8. Old links `?tab=pricing` and `?tab=history` redirect.
9. Phone: the sticky footer, the chat icon and the scrolling tabs. No horizontal page scroll at 360px.

## 7. Acceptance (spec A3, A9, adjusted)

- [ ] No status dropdown anywhere. The only way forward is the Next step button.
- [ ] The forward button is disabled until the checklist is complete. The server still enforces only its own guards (README F3).
- [ ] "Next case →" opens the next row of the queue without going back to the list.
- [ ] Old `?tab=` values redirect.
- [ ] Phone: main actions are reachable one-handed (sticky footer) and targets are ≥ 44px.

## 8. Out of scope

The full Advance, Request info and Decline dialogs, and the new Documents review (phase 5). Credit merge (phase 6).
