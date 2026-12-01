# Phase 3: Case rows data layer and My queue (A1, A8)

**Goal:** one browser-side data layer (`useCaseRows`) that turns the existing endpoints into queue rows with an SLA clock, a next action, and "waiting on client" state. On top of it, the My queue screen: filters, search, "Start next case", a staff Assign section, side panels and phone cards.
**Depends on:** phases 1 and 2.
**Spec:** A1, A8, §2 (overdue definition), §4.4 (row shape: built in the browser here), §7.3. README §4 F1, F2, F8–F11.
**PR title:** `feat(admin): case rows data layer, My queue with assign section and phone cards`

---

## 1. Outcome

- `/queue` replaces `DashboardPage` for everyone with an owned status.
- Rows are sorted overdue first (most days over), then fewest days left, then the oldest start.
- Three filters: **Needs my action · Waiting on client · Done this week**, each with a count.
- STAFF see an **Assign** section: unassigned cases and "Needs reassigning" cases, with an owner-role picker and "Assign to me".
- Side panels: **Tasks due today** and **Client replied**.
- The sidebar "My queue" badge shows the Needs-my-action count.

## 2. Request budget (read first)

The backend has no queue endpoint (README F9), so rows are assembled from existing calls:

| Call | When | Used for |
|---|---|---|
| `GET /api/applications` | once | the visible case list (README §2.1) |
| `GET /api/users/assignable` | once (staff only) | names, initials, roles for the picker and "Needs reassigning" |
| `GET /api/applications/:id/history` | per **open** row | `slaClock`, "Done this week", the InfoRequested `cameFrom` |
| `GET /api/applications/:appId/document-requests` | per **open** row | "Waiting on client", "Client replied" |
| `GET /api/tasks?applicationId=` | per row in `InfoRequested` only | client task open or completed ("Client replied") |

Open rows = status not in Draft, Rejected or Closed. For a stage worker that's typically tens of rows, so about 2 calls per row is fine. For staff (who see every case), use the phase 0 count:
- **≤ 150 open cases:** fetch everything as above.
- **> 150:** staff rows outside "Needs my action" use the **simple clock**: `businessDaysBetween(toSastDate(submittedAt), today)`, "Paused" when the current status is paused, labelled "approx." in the pill's `title` attribute. History and requests are then only fetched for rows in the visible filter.

TanStack settings for the per-row queries: `staleTime: 60_000`, `gcTime: 10 * 60_000`, `refetchOnWindowFocus: false`. The app runs over HTTP/2 on Vercel, so parallel `useQueries` is acceptable. Don't build a custom pool.

## 3. Files

| Action | Path |
|---|---|
| New | `admin-ui/src/features/queue/useCaseRows.ts` |
| New | `admin-ui/src/features/queue/caseRowModel.ts` (pure, tested) |
| New | `admin-ui/src/features/queue/useAssignableUsers.ts` |
| New | `admin-ui/src/pages/QueuePage.tsx` |
| New | `admin-ui/src/features/queue/{QueueTable,QueueCard,AssignSection,AssignPicker,TasksDueToday,ClientReplied,QueueFilters}.tsx` |
| Edit | `admin-ui/src/App.tsx`: `/queue` uses `QueuePage` |
| Edit | `admin-ui/src/app/layout/navigation.ts`: the `mine` badge |
| New | `admin-ui/scripts/test-case-rows.mjs` |

## 4. Steps

### 4.1 Row model (`caseRowModel.ts`, pure)

```ts
export type CaseRow = {
  id: string
  ref: string                         // short ref: first 8 chars of id, uppercased ("#A1B2C3D4")
  businessName: string                // fallback: applicantFullName, then 'Unnamed business'
  clientName: string | null
  purposeCategory: string             // normalisePurposeCategory(purpose.split(':')[0]) (client phase 4)
  amount: number; termMonths: number
  status: LoanApplicationStatus
  phase: Phase
  stage: string                       // "Assess · Screening" = `${phase} · ${stageLabel(status)}`
  assignedToUserId: string | null
  assigneeName: string | null; assigneeInitials: string | null
  ownerRoles: string[]                // STAGE_OWNER[status] ?? []
  assigneeHoldsOwnerRole: boolean | null   // null when unassigned or no owner
  sla: SlaClock; slaApprox: boolean
  pendingRequests: number
  openClientTasks: number
  lastClientResponseAt: string | null // latest fulfilledAt of a request, or completed-task proxy (§4.6)
  advancedByMeAt: string | null       // latest history row with changedBy = me in the last 7 days
  cameFrom: LoanApplicationStatus | null   // InfoRequested: fromStatus of the last row into it
  nextActionLabel: string
}

export function buildRow(input: {
  app: ApplicationSummary; history?: StatusHistoryItem[]; requests?: DocumentRequest[]; tasks?: TaskItem[]
  users: Map<string, AssignableUser>; viewer: Viewer; now: Date
}): CaseRow
```

**`nextActionLabel` without fetching documents per row** (documents are fetched on the case page only):

| Status | Label |
|---|---|
| Submitted | "Confirm intake" |
| Screening | "Check documents" |
| DueDiligence | "Set risk grade" if `app.riskGrade` is missing (the list doesn't return it, so use "Due diligence") |
| Evaluation | "Evaluate" |
| Approved | "Board sign-off" |
| BoardApproved | "Draw up term sheets" |
| Contracting | "Pay out" |
| Disbursed, InRepayment | "Monitor repayments" |
| InfoRequested | "Waiting on client" |
| any status with `pendingRequests > 0` | "Waiting on client" |

These labels are the spec §6 titles shortened. Put them in the PR for copy sign-off. The case page shows the exact checklist from `computeNextStep`.

### 4.2 Filters (`caseRowModel.ts`)

Let `owned = statusesOwnedBy(viewer.roles)`, `isStaff = hasAnyRole(viewer.roles, STAFF)`, and `NO_ASSIGN_NEEDED = ['Approved']` (the statuses whose checklist has no `assigned` check; phase 1 §3.2).

```ts
const mineForMe = (r: CaseRow) =>
  r.assignedToUserId === viewer.userId ||
  (isStaff && NO_ASSIGN_NEEDED.includes(r.status) && owned.includes(r.status))

export const isNeedsMyAction = (r) => mineForMe(r) && owned.includes(r.status)
  && r.status !== 'InfoRequested' && r.pendingRequests === 0
export const isWaitingOnClient = (r) => r.assignedToUserId === viewer.userId
  && (r.status === 'InfoRequested' || r.pendingRequests > 0)
export const isDoneThisWeek = (r) => r.advancedByMeAt !== null && !isNeedsMyAction(r)
```

`InfoRequested` has no owner, so "Waiting on client" matches on the assignee only. Cases that stay assigned to someone after they advance them (README F2) fall out of "Needs my action" automatically, because the new status isn't one they own, and they show under "Done this week".

**Assign section (staff only):**
```ts
const NEEDS_OWNER: LoanApplicationStatus[] = ['Submitted','Screening','DueDiligence','Evaluation','BoardApproved','Contracting','Disbursed','InRepayment']
export const isUnassigned = (r) => NEEDS_OWNER.includes(r.status) && r.assignedToUserId === null
export const isNeedsReassigning = (r) => NEEDS_OWNER.includes(r.status) && r.assignedToUserId !== null && r.assigneeHoldsOwnerRole === false
```

**Sort** (spec A1):
```ts
export function compareRows(a: CaseRow, b: CaseRow) {
  const over = (r: CaseRow) => (r.sla.state === 'overdue' ? r.sla.daysOver : -1)
  if (over(a) !== over(b)) return over(b) - over(a)                   // most days over first
  const left = (r: CaseRow) => (r.sla.state === 'running' ? r.sla.daysLeft : Number.MAX_SAFE_INTEGER - (r.sla.state === 'paused' ? 1 : 0))
  if (left(a) !== left(b)) return left(a) - left(b)                   // fewest days left; paused after running
  return (a.sla.startedAt ?? '').localeCompare(b.sla.startedAt ?? '')  // oldest first
}
```

### 4.3 `useCaseRows()` (`useCaseRows.ts`)

```ts
export function useCaseRows(): {
  status: 'loading' | 'error' | 'ready'; error?: unknown; refetch(): void
  rows: CaseRow[]                       // every visible, open row, sorted
  needsMyAction: CaseRow[]; waitingOnClient: CaseRow[]; doneThisWeek: CaseRow[]
  unassigned: CaseRow[]; needsReassigning: CaseRow[]   // [] for non-staff
  clientReplied: CaseRow[]
  rowStatus(id): 'loading' | 'ready' | 'error'          // per-row detail queries
}
```
- It composes `useQuery(['applications'])`, `useAssignableUsers()` (staff only) and `useQueries` over the open rows (history and requests; tasks for InfoRequested rows).
- A row renders as soon as the list arrives. Its SLA cell shows a skeleton until its history is in (`rowStatus`). **Sort only once all row histories have resolved.** Before that, sort by `submittedAt` ascending so rows don't jump around.
- Memoise on query `dataUpdatedAt` values.
- Phases 4, 5 and 7 reuse this hook, so the counts match everywhere.

### 4.4 `QueuePage` layout (desktop)

1. `AdminPageHeader`:
   - title "My queue"
   - sub "Cases waiting on you, most urgent first. Every case has 5 business days from submission to payout."
   - search: a `TextField` with `type="search"` and placeholder "Business, reference or client"
   - actions: **"Start next case →"** (primary), which opens `/case/{needsMyAction[0].id}?from=queue`. It's disabled when the list is empty.
2. `QueueFilters`: three pill toggles (`aria-pressed`): "Needs my action · {n}", "Waiting on client · {n}", "Done this week · {n}". The selection is stored in `?filter=` (default `mine`).
3. `QueueTable` (`.ui-table`):

   | Column | Content |
   |---|---|
   | Business | **business name** (a link to the case, with `?from=queue`) and, under it, "{purposeCategory} · #{ref}" in muted text |
   | Amount | `R 500 000` (`formatCurrency`, tabular, no cents) |
   | Stage | "**{phase}** · {stageLabel}" |
   | Time | `SlaPill` + `SlaBar` |
   | Next action | `Button variant="secondary" size="md"` "{nextActionLabel} →" opening the case |

   The table has a `<caption class="ui-visually-hidden">` "Cases that need your action".
4. **Assign section** (staff only, hidden when both lists are empty): a dashed `--line-strong` border, with the header "Assign · {n} cases need an owner" (README §5 copy). Two sub-lists, "Unassigned" and "Needs reassigning" (with the current assignee's name and the note "doesn't hold the {role} role"). Same columns, except the action is **Assign** (`AssignPicker`).
5. Side panels, two-up below on desktop and stacked on phone:
   - **Tasks due today:** `GET /api/tasks?assignedToMe=true`, filtered to `dueDate <= today && status === 'Open'`. Each row has a checkbox that calls `completeTask`, with the case name as a link. Empty: "No tasks due today."
   - **Client replied:** see §4.6. Rows read "{business} · replied {relative time}" and link to the case. Opening one updates the "last seen" timestamp. Empty: hide the panel.
6. **Empty states:** Needs my action empty: "You're all caught up." (no team-queue link; README §5). Waiting empty: "Nobody's waiting on a client." Done empty: "Nothing moved on this week."
7. **Search:** a client-side, case-insensitive match on business name, `#ref` (with or without "#") and client name, across **all** rows the user can see (not just the active filter). Matching rows show as one flat list titled "Search results" in place of the filtered table. Clearing the search restores the filter.

### 4.5 `AssignPicker`

- A `BottomSheet` titled "Assign {business}". It lists users from `useAssignableUsers()` whose `roles` include any of `STAGE_OWNER[status]`, sorted by name, with initials avatars.
- When the viewer holds one of those roles, "Assign to me" is the first option.
- Confirm calls `applicationsUseCases.assignApplication(id, { assignedToUserId })`. **Send only `assignedToUserId`.** The existing code comment explains that echoing `requestedAmount` breaks the DTO.
- On success: toast "{business} assigned to {name}.", invalidate `['applications']`, and the row moves out of the section.
- On error, show the error message from the API.
- When no user holds the role: the empty message "Nobody has the {role} role yet. Add it in User access." with a link to `/user-access` for Admin.

### 4.6 "Client replied" (README F11)

- A per-user localStorage key, `moflow.admin.lastSeenReplies.<userId>`, holding an ISO timestamp, read with try/catch.
- A row qualifies when it's assigned to me and:
  - (a) any request has `fulfilledAt > lastSeen`, or
  - (b) the case is `InfoRequested`, its client task is `Completed`, and that task wasn't completed at the last check.

  Tasks have no completion timestamp, so (b) needs a snapshot: store a map of `{ taskId: status }` per user in the same key and treat Open → Completed as new.
- `lastClientResponseAt` = the latest qualifying `fulfilledAt`, or the detection time for tasks.
- Opening any listed case, or pressing "Mark all as seen", updates the timestamp and snapshot.

### 4.7 Phone (A8, < 768px)

- **Cards** replace the table:
  - first line: business name (bold) and the `SlaPill`
  - second line: "R 500 000 · {stageLabel}"
  - then a full-width secondary button "{nextActionLabel} →"
  - Min height 120px, 12px gap.
- Filters become a horizontally scrolling pill row: "Mine · Waiting · Done". Short labels (spec A8), with the counts kept as badges.
- "Start next case" is a sticky footer button (`StickyFooter`).
- The Assign section and side panels stack below the cards.

### 4.8 Queue context for "Next case" (used in phase 4)

- Every link from the queue carries `?from=queue&filter=<filter>`.
- Export `nextCaseAfter(rows: CaseRow[], currentId: string): CaseRow | null` (the next row in the **current** filter order, or null). The case page recomputes it with fresh data; it never trusts a list passed in navigation state.

## 5. Edge cases

| Case | Behaviour |
|---|---|
| The applications list fails | A full-page inline error with "Try again" |
| One row's history fails | That row shows "Clock unavailable" in place of the pill, sorts last, and has a retry icon button |
| `GET /api/users/assignable` fails (staff) | The Assign section shows the error. The rest of the page works. |
| A worker with a case assigned in a status they don't own (Kasi Print Co seed) | Not in "Needs my action". Staff see it under "Needs reassigning". |
| Board: Approved cases unassigned | Appear in Board's "Needs my action" (`NO_ASSIGN_NEEDED`) |
| PM: Evaluation cases unassigned | Appear in PM's Assign section. PM can "Assign to me". |
| RLS gap (README §2.4) | A stage worker sees an empty list. The empty state reads "You're all caught up." Tracked by the phase 0 ticket, not hidden. |

## 6. Tests

`admin-ui/scripts/test-case-rows.mjs` (pure model, inputs built inline from the phase 0 seed shapes):
- `compareRows`: overdue 3 days before overdue 1 day; overdue before running; running with 1 day left before 4 days left; paused after running; ties broken by oldest start.
- Filters for a ProgramOfficer: Mamello (Screening, mine) in needs; Isibane (Screening, pending request) in waiting, not needs; Amandla (InfoRequested, mine) in waiting; Kasi (assigned to intakeclerk) absent.
- Board: Rivoni (Approved, unassigned) in needs.
- Staff Assign: Thaba (Submitted, unassigned) in unassigned; Kasi in needsReassigning (intakeclerk lacks ProgramOfficer).
- `isDoneThisWeek`: a history row by me 3 days ago on a case now in a status I don't own is true; 8 days ago is false.
- Search matches "kasi", "#A1B2" (ref prefix) and the client name.
- `nextCaseAfter`: returns the next row, or null at the end.
- `buildRow` with no history gives `sla.state 'n/a'` without throwing.

Manual (phase 0 users, 1280px and 375px):
1. ProgramOfficer: needs = Mamello; waiting = Amandla and Isibane; the order matches the SLA.
2. "Start next case" opens Mamello with `?from=queue`.
3. Admin: the Assign section lists Thaba (unassigned) and Kasi (needs reassigning). Assign Kasi to `programofficer@prdf.test`, and it appears in that officer's queue after a refresh.
4. Board: Rivoni in needs, with the pill "Paused · waiting for board".
5. Lekker Bakes for the IntakeClerk: the red pill "1 day over" or more, at the top.
6. Client replied: as the client, upload Isibane's requested tax clearance. As the officer, refresh: Isibane appears under Client replied, and opening it clears the entry.
7. Phone: cards, scrolling filters, sticky "Start next case", no horizontal page scroll.

## 7. Acceptance (spec A1, adjusted)

- [ ] Rows ordered overdue first (most days over), then fewest days left.
- [ ] Only cases the user may act on appear in "Needs my action".
- [ ] ~~Claim is race-safe.~~ Replaced by: staff assignment works from the Assign section, and only owner-role holders are offered (README F1, F8).
- [ ] An SLA pill and bar on every row. Paused rows show the reason (client or board).
- [ ] The sidebar badge equals the "Needs my action" count.

## 8. Out of scope

The case page (phase 4). Deleting `DashboardPage.tsx` happens in phase 8, once nothing links to it.
