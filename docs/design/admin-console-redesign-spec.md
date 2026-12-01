# moFlow Admin Console Redesign: Design Spec

**Status:** Approved for build · **Date:** 2026-12-01 · **Scope:** `admin-ui` (staff console), plus the backend changes listed in section 4
**Visual reference:** [moFlow UI Brainstorm canvas](https://claude.ai/artifact/NUkYxEi2MX82Nhv9whWX3e), page "Admin console · Grove" (screens A1–A9, clickable from A1)
**Companion spec:** [`client-portal-redesign-spec.md`](./client-portal-redesign-spec.md). This spec **reuses** its tokens (section 4), global UI rules (section 5), phase model (section 6), SLA helper (BR-4) and components (section 9). Build the client spec's slices 1–2 first; this spec assumes they exist.

> **For the development agent.** This document is the source of truth for the admin redesign. Where it and the canvas disagree, **this document wins.** Each screen ends with acceptance criteria. Section 12 lists things that are *not* decided, so don't invent answers for them. Ask instead.

---

## 1. Context and goals

**Users:** internal staff in 10 roles (see `docs/roles-and-access.md`). Stage workers (IntakeClerk, ProgramOfficer, RiskAnalyst, ReviewCommittee, Legal, FinanceOfficer) work cases. Managers (Admin, SuperAdmin, ProgramManager, Board) oversee the pipeline and also own some decisions.

**Devices:** staff use **laptops and often mobile phones**. Design desktop-first, but every screen must be fully usable at 360px wide (section 7).

**Goals**
1. **Work-first:** staff open the app and see *their* work, most urgent first, with the next action on each row.
2. **One main action:** a case shows one "Next step" with a checklist. The free-choice status dropdown goes away.
3. **Flow:** queue → case → advance → **next case**, with no trips back to the list.
4. **Speed against the SLA:** every case shows where it stands on its 5-business-day clock.

**Problems this fixes (current `admin-ui`)**

- The dashboard shows counts but no "what is mine to do".
- Pipeline rows are titled by loan purpose, and almost every row carries an SLA badge.
- The case page has an 11-step tracker, 8 tabs, and a cramped side form (Assign / Change status dropdown / Status note / Request info) where every action has the same weight.
- Status changes are free-choice from a dropdown, with no checklist.
- Staff find the next case by hand.
- The same Anton/blue styling problems as the client portal.

---

## 2. Business rules (binding)

| # | Rule |
|---|---|
| AR-1 | **One 5-business-day SLA per case, from submission to payout**, paused while in `InfoRequested` (waiting on the client) **and while in `Approved`** (waiting for the weekly board sign-off). Same rule and helper as client BR-4 (`packages/domain/sla.ts` → `slaClock`). There are no per-stage clocks. |
| AR-2 | **Advancing a case sends it to the next owner role's shared queue**, unassigned. Someone with that role **claims** it to own it. It is never auto-assigned to a person. |
| AR-3 | **Any request to the client moves the case to `InfoRequested`**: a requested document, a question, or a document marked "needs a new copy". The clock pauses (AR-1). When the client responds to **all** open requests, the case **returns to the status it came from** and to the **same owner**. |
| AR-4 | **Stage ownership is unchanged:** only the role in `STAGE_OWNER` (plus Admin/SuperAdmin override) can advance a case out of its status. ProgramManager and Board may decline at any stage. Finance actions stay `FINANCE_ROLES` only. |
| AR-5 | A case can only be advanced when its **Next step checklist is complete** (section 6). Declining is always available to permitted roles, with a required reason. |
| AR-6 | Submission requires all documents (client BR-1), so Intake never chases missing *required* documents. Re-requests happen through AR-3. |
| AR-7 | **Notifications are in-app only for v1** (no email or SMS). Use the existing `notifications.service.ts` and the bell in the page header (unread badge; a list panel on desktop, a full screen on a phone; each item links to the case). Staff events: a case lands in your role's team queue (every holder of that role), a client responded and the case is back with you, a case is reassigned to you, and a case you own becomes overdue (once, on the day it tips over). Don't add email/SMS sending code or settings. |

**Overdue definition:** `slaClock().state === 'overdue'`, meaning the case is still open, not paused, and past `dueAt`. Show it as "{n} days over". Otherwise show "Day {elapsed} of 5". Paused cases show "Paused · waiting on client" or "Paused · waiting for board", depending on `pauseReason`.

---

## 3. Scope

**In scope:** app shell/navigation, My queue (and its team queue), the pipeline board, the case workspace (Overview, Documents, Credit & pricing, Activity; restyle Money and Advisory), the Advance, Request-info and Decline dialogs, the phone layouts, and the backend changes in section 4.

**Restyle only (keep the structure and behaviour, apply tokens and components):** Loans, Portfolio, Reports, User access, Profile, Login and Reset password, the Money tab (disbursement/repayment forms) and the Advisory (NFS) tab.

**Out of scope:** credit model maths (`packages/domain/pricing.ts`), roles/permissions model, reporting content, audit log content.

---

## 4. Backend changes (required)

All of these live in `backend-node/src/applications/` unless noted. Enforce every rule **server-side**. The UI only reflects it.

### 4.1 Shared queues and claiming (AR-2)

- **Ownership field:** keep `loan_applications.assigned_to_user_id`. `null` means **unclaimed**, sitting in the owner role's team queue.
- **Owner role** is derived: `STAGE_OWNER[status]`. Move `STAGE_OWNER` and `LOAN_STATUS_TRANSITIONS` from `CasePage.tsx` and the service into **`packages/domain/status.ts`** as the single source, and import it in both places.
- **Visibility** (`ensureCanAccess` and list queries): an `ASSIGNED_ROLES` user can see a case when **either** `assigned_to_user_id = me`, **or** it's unclaimed (`null`) **and** `STAGE_OWNER[status]` includes one of their roles. `STAFF_ROLES` visibility is unchanged (everything).
- **New endpoint** `POST /applications/:id/claim`, a single atomic update:
  `UPDATE … SET assigned_to_user_id = :me WHERE id = :id AND assigned_to_user_id IS NULL AND status = ANY(:statusesOwnedByMyRoles)`. It returns `409 already_claimed` when 0 rows are updated. Write a `status_history`/audit entry "Claimed by {name}".
- **New endpoint** `POST /applications/:id/release` (**Admin and SuperAdmin only**; the owner can't release their own case): sets it back to unclaimed in the owner role's team queue, with a required reason (audit). On the case it's a text link "Return to team queue", shown only to Admin.
- **Reassign** (STAFF_ROLES only): set `assigned_to_user_id` to a user who holds the owner role. The server rejects anyone else.
- **On advance:** the transition clears `assigned_to_user_id` (the case lands in the next role's team queue), **except** when the same user holds the next owner role *and* ticks "Keep it" in the dialog (section 8.6). Admin/SuperAdmin overrides keep today's behaviour.

### 4.2 Info requested (AR-3)

- Add `loan_applications.info_requested_from_status` (nullable). When entering `InfoRequested`, store the status the case came from.
- **Allow `InfoRequested` from every pre-payout working status:** `Submitted`, `Screening`, `DueDiligence`, `Evaluation`, `Approved`, `BoardApproved`, `Contracting`. Today `Evaluation` and later can't enter it. Update `LOAN_STATUS_TRANSITIONS`.
- **Leaving `InfoRequested`** returns to `info_requested_from_status`, replacing today's `['Submitted', 'Screening']`. `assigned_to_user_id` is **not** cleared, so the case comes back to the same person.
- **Triggers:** these API actions each create a client request **and** move the case to `InfoRequested` in the same transaction, unless it's already there:
  - `POST …/requests` (document or question)
  - marking a document "needs a new copy"
- **Return trigger:** when the last open request for the case is fulfilled (document uploaded, or question answered), auto-transition back. Record an audit entry "Client responded". Staff can also **withdraw** a request; if no requests remain, the case returns.
- Notify the owner (in-app, existing `notifications.service.ts`) when the case returns.

### 4.3 Next-step checklist data

- `GET /applications/:id/next-step` returns `{ status, ownerRoles, title, guidance, checks: [{ id, label, done, link }], canAdvance, advanceTo, canDecline }`. The server computes it from the rules in section 6, and the advance endpoint re-checks `canAdvance` (AR-5). Don't trust the client.

### 4.4 Queue data

- `GET /me/queue?filter=mine|team|waiting|done` returns rows `{ id, businessName, purposeCategory, amount, termMonths, status, phase, sla: slaClock(...), nextActionLabel, ownerRole, claimedBy, lastClientActivityAt }`, sorted by: overdue first (most days over), then the smallest days remaining, then oldest `startedAt`.
  - `mine` = claimed by me and not `InfoRequested`.
  - `team` = unclaimed in my roles' statuses.
  - `waiting` = claimed by me and in `InfoRequested`.
  - `done` = cases I advanced in the last 7 days.
- `GET /pipeline/board` (STAFF_ROLES): cases grouped by phase, with the same row shape plus owner initials/role.

---

## 5. Design tokens and global rules

Use the client spec's section 4 (Grove tokens via `moflow.ts`, extended `applyTenantTheme` wiring, Plus Jakarta Sans only) and section 5 (global UI rules) **unchanged**. Apply the same wiring to `admin-ui/src/lib/applyTenantTheme.ts` and remove the extra fonts from `admin-ui/src/styles/global.css`.

Admin-specific additions:

| Token / rule | Value |
|---|---|
| Sidebar | background `#ECE5D8`, text `#3B463F`, active item white pill with brand-800 bold text, width 232px |
| Table header rows | background `#FAF8F4`, 12px uppercase 700 `--muted`, letter-spacing .04em (the one place uppercase is allowed besides eyebrows) |
| SLA colours | running = `verified`; due within 1 business day = `pending`; overdue = `rejected`; paused = `missing`. Always with a clock icon and words. |
| Density | Desktop rows are 64–72px tall; phone cards follow the client density. |

**Status pills in admin** use the same `StatusPill` component with the client spec's 4 status tokens. Document states map as follows: Verified → `verified`, To check → `missing` (neutral), New copy asked → `rejected`, Not uploaded → `missing`.

---

## 6. Next step per status

Every case shows **one** Next step: a title, one line of guidance, a checklist, **one** main button (the forward transition), a secondary "Ask the client for something", and text links "Reassign" (STAFF_ROLES) and "Decline application" (permitted roles, red text).

**Main-button rule:** while the checklist is incomplete, the main button goes to the first incomplete item (for example "Review 4 documents"), and the forward button is shown **disabled** with the helper "Unlocks when every box above is ticked." When the checklist is complete, the forward button becomes the main button.

**Source:** these checklists come from the PRDF system as built: the guidance copy in `NextStepCard` (`admin-ui/src/pages/CasePage.tsx`), the server guards in `applications.service.ts` (`changeStatus`), the database trigger in `20260724120000_product_config_and_verification_gate.sql`, and the automatic transitions in `backend-node/src/loans/loans.service.ts`. Every item is one of two kinds:
- **System check:** computed from data and enforced by the server.
- **Confirmation:** a required checkbox the owner ticks in the Advance dialog. It's written to the audit log with their name, because nothing in the data proves it.

Don't add checks that aren't listed here.

| Status | Owner | Title · guidance (from PRDF) | Checklist | Forward button |
|---|---|---|---|---|
| Submitted | IntakeClerk | **Confirm intake** · "Confirm intake, then move it to Screening (or request more info)." | System: case claimed by you · no open client requests. Confirmation: "I've confirmed the intake details" | Send to Screening |
| Screening | ProgramOfficer | **Initial screening** · "Check the mandatory documents, then advance to Due Diligence." | System: claimed by you · every required document **Verified** · no open requests | Send to Due Diligence |
| DueDiligence | RiskAnalyst | **Due diligence** · "Assess financial health, set the risk grade and interest rate, then advance to Evaluation." | System: claimed by you · **risk grade saved** (Credit & pricing; this guard already exists: "Set the risk grade before advancing to Evaluation.") · no open requests | Send to Evaluation |
| Evaluation | ReviewCommittee, ProgramManager | **Evaluation** · "Assess viability and alignment, then approve or decline." | System: claimed by you · every required document **Verified** (the database trigger already blocks `Approved` otherwise) · no open requests | Approve |
| Approved | Board | **Board sign-off** · "Awaiting the Board to authorise funding." (weekly meeting; SLA paused) | System: no open requests | Authorise funding (→ BoardApproved; the server creates the loan record, existing `ensureLoanCreatedForApproved`) |
| BoardApproved | Legal | **Financing stage** · "Draw up the term sheets, then hand over to Legal for contracting." | Confirmation: "Term sheets are drawn up" | Send to Contracting |
| Contracting | FinanceOfficer | **Contracting stage** · "Finance verifies the account and pays out in the Money tab, based on the term sheets." | System: a disbursement is recorded | **No forward button.** The main button is "Go to Money". Recording the disbursement moves the case to `Disbursed` automatically (existing). |
| Disbursed | FinanceOfficer | **Disbursements** · "Funds paid out. Repayment monitoring starts with the first repayment." | — | **No forward button.** The main button is "Go to Money". The first repayment moves it to `InRepayment` automatically (existing). |
| InRepayment | FinanceOfficer | **Post investment** · "Monitor repayments and track arrears in the Money tab." | — | **No forward button.** It moves to `Closed` automatically when the outstanding balance reaches 0 (existing). |
| InfoRequested | (current owner) | **Waiting on the client** | Lists the open requests, each with a "Withdraw" link | None. The case returns automatically (AR-3). |

Use the PRDF stage labels where they differ from the status name: BoardApproved = "Financing stage", Contracting = "Contracting stage", Disbursed = "Disbursements", InRepayment = "Post investment" (from `admin-ui/src/lib/stageLabels.ts`). Keep the checklist definitions in one place (`packages/domain/nextStep.ts`) so adding an item is a single change.

---

## 7. Navigation and layout

### 7.1 Sidebar (desktop ≥ 1024px), role-aware

| Item | Who sees it | Route |
|---|---|---|
| My queue (badge = mine count) | Everyone with a workflow role | `/queue` |
| My tasks (count) | Everyone | `/tasks` |
| Pipeline board | STAFF_ROLES | `/pipeline` |
| Loans | STAFF_ROLES + FINANCE_ROLES | `/loans` |
| Portfolio & reports | STAFF_ROLES | `/reports` (merge the Portfolio and Reports pages under one item with tabs) |
| User access | Admin, SuperAdmin | `/user-access` |

At the bottom of the sidebar: user name, role summary (for example "Program officer · owns Screening") and "Profile & sign out". **Remove** the top header bar (Profile / Alerts / Logout buttons). Notifications become a bell in the page header next to search.

**Landing route after login:** `/queue` for anyone with a workflow role; `/pipeline` for managers without one (Admin, SuperAdmin, Board without assigned work). Redirect `/dashboard` there.

### 7.2 Tablet (768–1023px)

The sidebar collapses to an icon rail (with labels in tooltips and aria-labels). Case pages stack the Next step panel above the tabs.

### 7.3 Phone (< 768px)

- A bottom tab bar with **Queue · Tasks · Me** (managers get **Queue · Board · Me**). "Me" holds profile, sign out, and links to Loans/Reports/User access.
- The queue becomes cards (A8). The board becomes **phase tabs** (one column at a time, swipe or tap) instead of horizontal scroll.
- The case page has a compact header (back, business name, amount + phase, SLA pill), horizontally scrolling tabs, and a **sticky footer** holding the Next-step summary line, the main button (52px) and an icon button for "Ask the client" (A9).
- The document preview opens **full screen** with Verify / Ask-for-new-copy in a bottom action bar.
- Dialogs (Advance, Request info, Decline) become full-height bottom sheets.

### 7.4 Route map

| New route | Replaces |
|---|---|
| `/queue` | `/dashboard` (assigned queue part) |
| `/tasks` | Tasks-due-today panel on the dashboard + the per-case Tasks tab entry point |
| `/pipeline` | `/pipeline` (list) → now a board |
| `/case/:id` (+ `?tab=overview|documents|credit|money|activity|advisory`) | `/case/:id` with 8 tabs |
| `/loans`, `/loan/:loanId`, `/reports`, `/user-access`, `/profile` | unchanged (restyle) |

Keep `?tab=pricing` → `credit`, and `tasks|notes|history` → `activity`, as redirects.

---

## 8. Screens

### A1 · My queue (`/queue`)

**Header:** H1 "My queue". Sub: "Cases waiting on you, most urgent first. Every case has 5 business days from submission to payout." Then a search field (business, reference or client name; searches cases the user can see) and the main button **"Start next case →"**, which opens the first row of `mine`.

**Filters** (pill toggles, `aria-pressed`): Needs my action · {n} | Waiting on client · {n} | Done this week · {n}.

**Table** (one row per case; it becomes a card below 768px):

| Column | Content |
|---|---|
| Business | business name (bold link to the case) + "{purpose category} · #{short ref}" |
| Amount | `R 500 000`, tabular |
| Stage | "**{Phase}** · {Status label}" |
| Time | SLA pill text + a 6px progress bar (elapsed/5, capped at 100%, coloured by SLA state) |
| Next action | a soft brand button "{nextActionLabel} →" opening the case |

**Team queue section** (below the table, dashed border): "{Role} team queue · {n} unclaimed". Each row has the same columns, but the action is **Claim** (outlined). After claiming, the row animates into the main table and opens the case. On a `409`, show a toast "Someone else just claimed this case" and remove the row.

**Side panels** (below, 2-up on desktop): "Tasks due today" (checkbox list, from the existing tasks) and "Client replied" (cases that returned from `InfoRequested` since you last looked).

**Empty states:** mine empty → "You're all caught up." plus a link to the team queue if it has cases. Team empty → hide the section.

**Acceptance**
- [ ] Rows are ordered overdue first (most days over), then the fewest days left.
- [ ] Only cases the user may act on appear; unclaimed cases appear only for the owner role.
- [ ] Claim is race-safe (two users claiming at once: one wins, the other sees the toast).
- [ ] An SLA bar and pill appear on every row, and paused cases show their pause reason (client or board).

### A2 · Pipeline board (`/pipeline`, STAFF_ROLES)

**Header:** H1 "Pipeline". Sub: "Every open case by phase. Each case has 5 business days from submission to payout, paused while waiting on the client or the weekly board." Then an "Only overdue" toggle and an Owner filter (Everyone / role / person / Unclaimed).

**Totals strip:** Open cases · Past 5 business days (rejected colour) · Waiting on clients (pending colour).

**Columns:** Apply, Assess, Decide, Contract, Repay (the client spec's section 6 phase map; `Rejected` and `Closed` are not shown). Each column has a header (name + count) and cards: business name, "{status} · {amount}", owner (initials avatar + role, or "Unclaimed"), and an SLA chip. Each column has its own empty text ("Nothing waiting on a decision."). Clicking a card opens the case.

Desktop: a 5-column grid with horizontal scroll under 1150px. Phone: phase tabs (section 7.3). **No drag-and-drop in v1**: reassigning happens from the case.

**Acceptance**
- [ ] Counts and totals match the `/pipeline/board` data; "Only overdue" filters the cards and updates the counts.
- [ ] Unclaimed cases are visible and labelled.

### A3 · Case workspace (`/case/:id`)

**Top bar:** "← My queue" and, on the right, "Case {i} of {n} in your queue · Next case →" (only when opened from the queue).

**Header:** H1 business name. Sub: "**R 500 000** · 6 months · {purpose} · {client name} · #{ref}". Pills on the right: SLA pill, and "Owner: you / {name} / Unclaimed (Claim)".

**Phase bar:** 5 segments (done/current in brand, others `--line`). The current segment's label is "{Phase} · {Status label}". This replaces the 11-step tracker.

**Layout:** main column (2fr) with tabs + content; right rail (1fr) with the **Next step panel** (section 6), then **Latest activity** (2 latest events and an "Add a note" textarea, staff only).

**Tabs:** Overview · Documents (badge "{n} to check") · Credit & pricing · Money · Activity · Advisory (only if `features.nonFinancialSupport`). Each tab is its own `?tab=` URL.

- **Overview:** three definition-list sections (Business, Funding request, Client). Missing values show "Not provided" in pending colour, never "—".
- **Activity:** one timeline merging status history, notes and tasks, newest first. Filter chips: All / Notes / Tasks / Status changes / Client. Composer at the top: add a note **or** a task (with due date and assignee). This replaces the Tasks, Notes and History tabs, reusing `CaseNotes`, `CaseTasks` and the history query.
- **Money** and **Advisory:** existing components, restyled.

**Acceptance**
- [ ] There's no status dropdown anywhere; the only way forward is the Next step button (AR-5).
- [ ] The forward button is disabled until `canAdvance`, and the server rejects early advances.
- [ ] "Next case →" opens the next row of the user's `mine` queue without going back to the list.
- [ ] Old `?tab=` values redirect (section 7.4).

### A4 · Documents review (case tab, or full view on a phone)

**Layout:** a header bar (back to case, "{business} · Documents", "{Phase} · {Status} · {v} of {n} verified", and an outlined "Request another document"). Then a left list (340px) and the right reviewer.

- **List:** every required document, **unchecked first**, then new-copy-asked, then verified. Each row shows the label, the file count, and a status pill. The selected row has a 2px brand border.
- **Reviewer:** title, hint, "{n} files · uploaded {date}", and a large preview (reuse the existing viewer; multiple files are paged). Actions:
  - **Verify** (main button). It marks the document verified and **auto-selects the next unchecked one**.
  - **"If it's not right, tell the client why"**: a select (Unreadable or blurry / Out of date / Wrong document / Incomplete (pages missing) / Other (add a note)) plus the outlined red-text button **Ask for a new copy**. This triggers AR-3: the case goes to `InfoRequested`, and the client sees the reason on their hub.
- **When all are verified:** a success banner "All documents verified. This case is ready for {next status}." with the forward button (opening the Advance dialog).

**Acceptance**
- [ ] Verify → next unchecked document is selected; the count updates.
- [ ] "Ask for a new copy" requires a reason, moves the case to `InfoRequested`, and creates the client request.
- [ ] Keyboard: list items are buttons; the reviewer actions are reachable in order.

### A5 · Credit & pricing (case tab)

Two cards side by side (they stack on a phone):

**Who and when:** the **RiskAnalyst** at **DueDiligence** records the risk decision, as PRDF does today (`DueDiligenceDecision`). Merge that component into this tab so grading and the quote live together. Other roles see the tab read-only.

- **Loan terms:** Principal (R), Days financed, and **Risk grade** as 4 large toggle buttons (Low · Moderate · High · Worst). Each button shows its **calculated rate** (prime + the grade's margin, from the existing pricing config; don't hard-code rates). Below that, an **Interest rate override (% a year, optional)** field (existing; validated above 0 and up to 100) with the calculated rate as its placeholder, and Days late (optional, "for the late-payment scenario").
  - If ungraded, show the pending banner: "**Not graded yet.** Set the risk grade before advancing to Evaluation." The server already enforces this.
  - The grade and rate are stored on the application and snapshotted onto the loan when the Board authorises funding (existing).
- **Quote** (`aria-live`): it **recalculates as inputs change** (remove the "Calculate quote" button; debounce 300ms).
  - A hero figure, "Client repays {total}", over the term at the rate.
  - Rows from the existing model: Interest, Initiation fee, Management fee, Total client revenue.
  - "Late-payment scenarios" in a collapsible `<details>`.
  - Main button **"Save risk decision: {grade}"**, with the note "Saving records the grade, rate and quote on the case history. The client sees the final offer only after approval."

All maths comes from `packages/domain/pricing.ts` (unchanged). The canvas uses illustrative fees.

### A6 · Advance dialog

Opens from the forward button. A modal on desktop (560px) or a bottom sheet on a phone.

- Title "Send to {next status}?" and the sub "{business} · {amount}".
- A checklist summary (brand-100 panel, ticks).
- Any **Confirmation** items for this status (section 6) appear here as required checkboxes. The main button stays disabled until they're ticked, and they're stored in the audit log with the user's name.
- **Destination card:** "Goes to the {Role} team queue. The first {role} to claim it owns {next status}." If the current user also holds the next owner role, show a checkbox "Keep it: I'll do {next status} too" (AR-2 exception).
- "Handover note (optional, staff only)" textarea, saved to Activity.
- "The client will see: '{client sentence for the next status}'" (client spec section 6).
- Buttons: Cancel (outlined) and the main button **"Send & open next case"**.
- **Success state** (in the dialog): "Sent to {next status}" + "{business} is in the {Role} queue." + the SLA note if overdue + "Next in your queue: **{name}**, {sla}" + the main button "Open next case →". If the queue is empty: "You're all caught up" + "Back to queue".

Approve/decline decisions (Evaluation, Board) use the same dialog with the title "Approve this application?". **Decline** uses its own dialog: a required reason (select + note), "The client will see: 'We can't fund this application.' + reason", a red main button "Decline application", and a second confirmation step.

### A7 · Request info dialog

Two columns on desktop (form · live client preview); a single column on a phone with the preview collapsed under "Preview".

- Title "Ask the client for something" and the sub "{business} · {client}".
- Type toggle: **A document** | **An answer to a question**.
- Document: "Which document?" (required doc types + "Other document (name it below)") and "Document name" when Other.
- Message: "Why you need it" or "Your question" (required, plain language), with the helper "Written to the client. Keep it plain and specific."
- Pending-style notice: "The case moves to **Info requested** and leaves 'Needs my action' until the client replies. The 5-day clock pauses until then, and the case comes back to you automatically."
- **Preview:** exactly how the request card renders on the client hub ("What we need from you", "{n} request(s)", title + message + Add/Reply).
- Buttons: Cancel and the main button **"Send request"** → back to the queue with the toast "Request sent. We'll bring this case back when {client} replies."
- Multiple requests: after sending, offer "Add another request" in the toast. Every open request must be fulfilled before the case returns (AR-3).

### A8 · Queue on a phone · A9 · Case on a phone

Follow section 7.3:
- **A8:** cards with the business name and SLA chip on the first line, "{amount} · {status}" on the second, and the next-action bar full width. Filters are scrollable pills (Mine · Team · Waiting). The bottom tabs are Queue · Tasks · Me.
- **A9:** compact header with the SLA pill, scrollable tabs, and the documents list with an inline **Verify** button per row (tap the row for the full-screen preview). Sticky footer: "Next step: {guidance}", then the main button (shows "{n} documents left" while locked, then the forward action) plus the chat-bubble icon button for "Ask the client for something" (aria-label).

**Acceptance (phone)**
- [ ] Every screen and dialog in this spec works at 360px with no horizontal page scroll (the board uses phase tabs).
- [ ] Main actions are reachable with one thumb (sticky footer), and targets are ≥ 44px.

---

## 9. Restyle-only pages

Apply the tokens, sidebar, `Button`, `StatusPill`, table header style and phone card pattern to: Loans list/detail, Portfolio & reports (merge under one nav item with tabs; keep every chart/report), User access (keep the masking and elevation rules), Profile and MFA, and Login/Reset password (centred card, Grove ground, logo from the tenant config). There are no behaviour changes.

---

## 10. Build order (suggested PR slices)

1. **Shared foundations** (if the client slices 1–2 aren't merged yet): tokens, components, `status.ts` (phases, `STAGE_OWNER`, transitions moved here), `sla.ts`.
2. **Backend:** claim/release (release is Admin-only), visibility for unclaimed cases, clear the assignee on advance, the `InfoRequested` changes (from-status, new transitions, auto-enter and auto-return), the `next-step` and `queue`/`board` endpoints, and server-side `canAdvance`. Include unit tests for `slaClock` (weekends, pauses, stop at payout) and for the claim race.
3. **Shell:** role-aware sidebar, phone tab bar, landing-route logic, remove the old header.
4. **A1 My queue + team queue + claim**, and A8.
5. **A3 Case workspace** (phase bar, Next step panel, tabs, Activity merge) and A9.
6. **A4 Documents review**, **A7 Request info**, **A6 Advance/Approve/Decline dialogs**.
7. **A5 Credit & pricing** (live quote).
8. **A2 Pipeline board.**
9. **Restyle-only pages**; delete `DashboardPage` and the old pipeline list once redirects ship.

Each slice must leave the app working end-to-end.

---

## 11. QA scenarios

1. **Hand-off:** the IntakeClerk advances a Submitted case → it's unclaimed in the ProgramOfficer team queue; two officers click Claim at once → one owns it, and the other sees "Someone else just claimed this case".
2. **Checklist gate:** the ProgramOfficer verifies 9 of 10 documents → forward is disabled; an API call to advance returns 4xx; after verifying the 10th, the banner and the dialog appear.
3. **New copy:** the officer marks bank statements "Unreadable" → the case goes to `InfoRequested`, leaves "Needs my action", and shows under "Waiting on client"; the client hub shows the request and "clock paused"; the client uploads → the case returns to Screening, owned by the same officer, in "Client replied", and the SLA due date has moved later by the paused business days.
4. **Two requests:** a question plus a document requested → answering only the question keeps the case in `InfoRequested`; uploading the document returns it.
5. **Late-stage request:** Legal (BoardApproved) asks for a document → allowed, `InfoRequested`, and it returns to BoardApproved (new transitions).
6. **SLA:** submitted Friday, paused Tue–Wed, paid out the following Wednesday → `met`/`missed` is computed correctly, and the board/queue show the right "Day n of 5" throughout.
7. **Board pause:** a case is approved on Monday (day 3 of 5) and the board signs off the following Monday → the clock shows "Paused · waiting for board" all week, resumes at day 3 after sign-off, and `dueAt` has moved later by 5 business days.
8. **Decline:** the ProgramManager declines from Screening with a reason → the client sees the outcome card with the reason; the case leaves all queues.
9. **Phone:** the scenario 2 flow completed entirely on a 375px phone.
10. **Roles:** a FinanceOfficer can't see Screening cases; a Board member sees the board and owns only Approved cases in their queue.

---

## 12. Open items (don't guess; ask the product owner)

1. ~~Checklist items~~ **Resolved (2026-12-01):** taken from the PRDF system as built (section 6).
2. ~~Who may release~~ **Resolved (2026-12-01):** Admin only (section 4.1).
3. ~~Public holidays~~ **Resolved (2026-12-01):** weekends and SA public holidays don't count (client spec BR-4, `holidays.ts`).
4. ~~Board meetings~~ **Resolved (2026-12-01):** the board meets weekly, so the clock pauses while a case is in `Approved` (AR-1).
5. ~~Notifications~~ **Resolved (2026-12-01):** in-app only for v1 (AR-7).
6. **Advisory (NFS) tab**, waiting on the product owner. This tab records **non-financial support** given to a business: staff log sessions with a type (Mentorship, Business plan writing, Accounting advisory, Legal advisory, Other), date, duration in hours and notes (`admin-ui/src/features/applications/CaseAdvisory.tsx`). It's controlled per lender by `features.nonFinancialSupport` (PRDF: on; Kgolo: off). **Default for the `moflow` tenant: on, matching PRDF.** Build it as a restyled tab, shown only when the flag is on. If the product owner says moFlow lenders don't offer support programmes, set the flag to off; no code changes.

---

## 13. References

- Canvas: https://claude.ai/artifact/NUkYxEi2MX82Nhv9whWX3e. Page "Admin console · Grove": A1-Queue, A2-Board, A3-Case, A4-Documents, A5-Pricing, A6-Advance, A7-RequestInfo, A8-Phone-Queue, A9-Phone-Case.
- Companion: `docs/design/client-portal-redesign-spec.md`
- Roles & stage ownership: `docs/roles-and-access.md`, `backend-node/src/auth/roles.helper.ts`, `backend-node/src/applications/applications.service.ts` (`STAGE_OWNER`, `ensureCanAccess`, `assigned_to_user_id`)
- Current case page: `admin-ui/src/pages/CasePage.tsx` (transitions, tabs, `NextStepCard`), `admin-ui/src/features/applications/*` (CaseDocuments, CasePricing, CaseTasks, CaseNotes, DueDiligenceDecision, RequestDocumentModal)
- Pricing model: `packages/domain/pricing.ts`; documents: `packages/domain/documents.ts`; statuses: `packages/domain/status.ts`
- Admin manual screenshots (current UI): `docs/screenshots/admin-manual/`
