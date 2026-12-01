# Phase 7: Pipeline board (A2)

**Goal:** replace the pipeline list with a board of every open case grouped by phase, with an SLA chip on every card, owner details, totals and filters. Staff only.
**Depends on:** phase 3 (`useCaseRows`).
**Spec:** A2, §7.3 (phone phase tabs). README §4 F9, F13.
**PR title:** `feat(admin): pipeline board by phase with SLA chips and owner filter`

---

## 1. Outcome

- `/pipeline` (STAFF only) shows five columns (**Apply, Assess, Decide, Contract, Repay**). `Rejected` and `Closed` are excluded.
- A header with the "Only overdue" toggle and an Owner filter.
- A totals strip: **Open cases** · **Past 5 business days** (rejected colour) · **Waiting on clients** (pending colour).
- Desktop: a 5-column grid with horizontal scroll under 1,150px. Phone: phase tabs, one column at a time.
- No drag-and-drop (spec).

## 2. Files

| Action | Path |
|---|---|
| Rewrite | `admin-ui/src/pages/PipelinePage.tsx` |
| New | `admin-ui/src/features/board/{BoardColumn,BoardCard,BoardFilters,TotalsStrip,PhaseTabs}.tsx` |
| New | `admin-ui/src/features/board/boardModel.ts` (pure) |
| New | `admin-ui/scripts/test-board.mjs` |

Non-STAFF users who hit `/pipeline` get the existing `RequireRole` behaviour. Check it redirects to their landing route rather than showing a blank page.

## 3. Steps

### 3.1 Data

- `useCaseRows()` (phase 3) gives every open visible row. For STAFF that's every case.
- **SLA strategy** from phase 0's open-case count:
  - ≤ 150: full `slaClock` per card (history fetched per row, already cached by the queue).
  - > 150: the **simple clock**. `useCaseRows` marks `slaApprox`; the chip's `title` reads "Approximate: based on submission date". The full clock loads for the card under the pointer or keyboard focus (fetch history on `onMouseEnter`/`onFocus`) and for every card once "Only overdue" is on (filter first by approximate overdue, then confirm with the full clock).

### 3.2 Model (`boardModel.ts`)

```ts
export type OwnerFilter = { kind: 'everyone' } | { kind: 'role'; role: string } | { kind: 'person'; userId: string } | { kind: 'unassigned' }
export type BoardModel = {
  columns: { phase: Phase; rows: CaseRow[] }[]       // fixed order, rows sorted with compareRows (phase 3)
  totals: { open: number; overdue: number; waitingOnClients: number }
}
export function buildBoard(rows: CaseRow[], opts: { onlyOverdue: boolean; owner: OwnerFilter }): BoardModel
```
- Exclude `Rejected`, `Closed` and `Draft`.
- Owner filter:
  - `role`: the assignee holds that role (from the assignable users map). Also include unassigned cases whose status that role owns. Label those cards "Unassigned".
  - `person`: `assignedToUserId === userId`.
  - `unassigned`: `assignedToUserId === null`.
- `onlyOverdue`: `sla.state === 'overdue'`.
- **Totals are computed after filtering**, so the counts always match the cards (spec acceptance).
- `waitingOnClients` = rows in `InfoRequested` or with `pendingRequests > 0`.

### 3.3 Layout (desktop)

1. `AdminPageHeader`:
   - title "Pipeline"
   - sub "Every open case by phase. Each case has 5 business days from submission to payout, paused while waiting on the client or the weekly board."
   - actions: the "Only overdue" toggle (`aria-pressed`) and the Owner `SelectField`, with options Everyone · each workflow role (friendly names) · each person (from assignable users) · Unassigned. Filters are stored in the URL (`?overdue=1&owner=role:ProgramOfficer`).
2. `TotalsStrip`: three stat tiles. Numbers 28px/800, labels 13px. "Past 5 business days" uses `--status-rejected-fg`; "Waiting on clients" uses `--status-pending-fg`. Each tile is a button that applies the matching filter (overdue, or a waiting filter that the URL also supports as `?waiting=1`).
3. Columns: a CSS grid `repeat(5, minmax(220px, 1fr))`. Below 1,150px the board scrolls horizontally inside its own container (`overflow-x: auto`, never the page).
   - Column header: the phase name plus a count pill.
   - Cards (`BoardCard`, a link to `/case/:id`):
     - business name (bold, 2-line clamp)
     - "{stageLabel(status)} · R {amount}"
     - the owner: an initials avatar (24px) and the friendly role name, or "Unassigned" in muted italic
     - the `SlaPill`
     - When `pendingRequests > 0` or `InfoRequested`, a small "Waiting on client" text badge.
   - Empty text per column:

     | Phase | Empty text |
     |---|---|
     | Apply | "No new applications." |
     | Assess | "Nothing being assessed." |
     | Decide | "Nothing waiting on a decision." (spec) |
     | Contract | "Nothing in contracting." |
     | Repay | "No loans in repayment." |

     Put these strings in the PR for copy sign-off; only the Decide one comes from the spec.
4. Each column is a `<section aria-labelledby>` containing a `<ul>`. Cards are `<li><a>`.

### 3.4 Phone (< 768px)

- `PhaseTabs`: a horizontally scrolling tab list of the 5 phases with counts. One column shows at a time, and swiping left or right on the column changes the tab (pointer events, with a 40px threshold and the vertical scroll left alone).
- The totals strip becomes a 3-up compact row. Filters go into a "Filters" `BottomSheet` button.
- The selected phase is stored in `?phase=`.

## 4. Edge cases

| Case | Behaviour |
|---|---|
| Hundreds of cards in one column | Render all of them (no virtualisation in v1). If more than 300 open cases, note it in the PR for a later pagination ticket. |
| An assignee no longer in the assignable users list (role removed) | Show their name from `getUserProfiles` with "(no stage role)", and they count under "Needs reassigning" in the queue |
| A history fetch error on a card | The chip shows "Clock unavailable". The card still links. |
| A non-STAFF user deep-links to `/pipeline` | Redirected to their landing route |

## 5. Tests

`admin-ui/scripts/test-board.mjs`:
- Phase grouping for all 13 statuses: Draft, Rejected and Closed excluded; InfoRequested in Assess; Disbursed in Contract.
- Totals after `onlyOverdue` equal the visible overdue cards.
- The owner filter `role:ProgramOfficer` includes Mamello (assigned to a ProgramOfficer) and any unassigned Screening case. It excludes Thaba (unassigned, but Submitted, which IntakeClerk owns).
- `unassigned` returns only rows with no assignee.

Manual (as Admin and as ProgramManager, at 1280, 1000 and 375px):
1. Column counts add up to "Open cases".
2. "Only overdue" leaves Lekker Bakes; the totals update.
3. Owner "Unassigned" shows Thaba and Rivoni.
4. Clicking a card opens the case. The back link from the case goes to `/pipeline` for staff without owned statuses.
5. At 1000px the board scrolls inside its container and the page itself doesn't.
6. Phone: the phase tabs work and swiping changes the phase.

## 6. Acceptance (spec A2)

- [ ] Counts and totals match the cards; "Only overdue" filters the cards and updates the counts.
- [ ] Unassigned cases are visible and labelled.
- [ ] No drag-and-drop. Reassigning happens from the case.
- [ ] At 360px, no horizontal page scroll (phase tabs).
