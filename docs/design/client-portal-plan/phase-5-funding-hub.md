# Phase 5: My funding hub, notifications and Documents

**Goal:** one `/home` that answers "where is my application, and what do you need from me?", replacing `/home`, `/status` and `/applications`. Plus a notifications bell in plain language, and the Documents page in the new style.
**Depends on:** phases 1, 2 and 4.
**Spec:** Screen 8, the Documents page, §6 (phase model, client wording, SLA line), §7.3 (bell), BR-7. README §4 items B3–B6 change parts of these.
**PR title:** `feat(client): My funding hub, plain-language notifications, documents page`

---

## 1. Outcome

| Route | After |
|---|---|
| `/home` | the hub, with every variant |
| `/status`, `/applications`, `/dashboard` | redirect to `/home` |
| `/documents` | the new Documents page |
| `RequireClientProgress` | removed from the routes. A brand-new client sees the hub's empty state instead of being pushed into `/apply`. |

Deleted at the end of the phase: `StatusPage.tsx`, `ApplicationsPage.tsx`, `packages/domain/milestones.ts`, `components/RequireClientProgress.tsx` and `components/shared/RequestedDocuments.tsx` (folded into `DocumentRow` and `UploadSheet`).

## 2. Before you start

- Seeded users from phase 0 §4.3 cover every variant. Sign in as each one while building.
- Read `HomePage.tsx`, `StatusPage.tsx`, `ApplicationsPage.tsx`, `DocumentsPage.tsx`, `RequestedDocuments.tsx`, `packages/client-core/useNotifications.ts`, and the notification list JSX moved to `features/notifications/NotificationsList.tsx` in phase 1.
- Backend facts this phase relies on (all existing):
  - `GET /api/applications` returns the client's own applications. `GET /api/applications/:id` returns the detail, including `loanId` once booked.
  - `GET /api/applications/:id/history` is readable by the client owner. The `note` on a `Rejected` row is the decline reason.
  - `GET /api/applications/:appId/document-requests` returns requests with `docType`, `customName`, `details` and `status`.
  - `GET /api/tasks?applicationId=` returns **every** task on the application, including staff tasks, because the query matches `assigned_to = me OR client owner = me`. **The hub must filter to `assignedTo === session.user.id`.** Never show a staff task to the client.
  - `POST /api/tasks/:id/complete` with `{ note }` completes the task and stores the note as a case note.
  - Notification types the client can receive: `ApplicationStatusChanged` (payload `{ applicationId, status, note }`), `DocumentRequested` (payload `{ applicationId, requestId, docType, customName, details, fileType }`), `TaskReminder`, `StaleApplicationFollowUp` and `ArrearsReminder`.

## 3. Files

| Action | Path |
|---|---|
| Rewrite | `client-ui/src/pages/HomePage.tsx` |
| New | `client-ui/src/features/hub/useHubData.ts`: queries for the selected application |
| New | `client-ui/src/features/hub/hubModel.ts`: pure view model, unit-tested |
| New | `client-ui/src/features/hub/{ProgressCard,NeedsCard,QuoteSummary,LatestActivity,LoanSummaryCard,OutcomeCard,AppSwitcher,ReplySheet}.tsx` |
| New | `packages/ui-kit/components/PhaseTimeline.tsx`, `NotificationsBell.tsx`, `RequestCard.tsx` |
| New | `client-ui/src/features/notifications/notificationCopy.ts` |
| Rewrite | `client-ui/src/pages/DocumentsPage.tsx` |
| Edit | `client-ui/src/App.tsx`: redirects; remove `RequireClientProgress` |
| Edit | `client-ui/src/app/layout/AppShell.tsx`: drop the temporary phone header from phase 1 (the hub has its own) |
| New | `client-ui/scripts/test-hub.mjs` |

## 4. Steps

### 4.1 Data (`useHubData.ts`)

```ts
const apps = useQuery({ queryKey: ['home-applications', userId], queryFn: listApplications })
const selected = pickDefault(apps.data, searchParams.get('app'))   // §4.3
const detail   = useQuery({ queryKey: ['app', id],          queryFn: () => getApplication(id),       enabled: !!id })
const history  = useQuery({ queryKey: ['app-history', id],  queryFn: () => getHistory(id),           enabled: !!id && !isDraft })
const requests = useQuery({ queryKey: ['app-requests', id], queryFn: () => getDocumentRequests(id),  enabled: !!id })
const tasks    = useQuery({ queryKey: ['app-tasks', id],    queryFn: () => listTasks({ applicationId: id }), enabled: !!id && !isDraft })
const docs     = useQuery({ queryKey: ['draft-documents', id], queryFn: () => getDocuments(id),      enabled: !!id })
const loan     = useQuery({ queryKey: ['loan', loanId],     queryFn: () => getLoan(loanId),          enabled: !!loanId })
const product  = useActiveLoanProduct(); const reqs = useDocumentRequirements(product.data?.id, token)
const pricing  = usePublicPricingConfig()
```
- Use `staleTime: 30_000` on all of them. The 60-second notifications poll is the "something changed" signal, so invalidate `app-*` keys when a new notification arrives for this application.
- Each card handles its own loading, empty and error state (spec §5.10): a skeleton (`CardSkeleton`), an empty state, and an inline error with "Try again" that refetches that query only.

### 4.2 View model (`hubModel.ts`, pure)

```ts
export type HubVariant = 'none' | 'draft' | 'inProgress' | 'loan' | 'rejected'
export type NeedItem =
  | { kind: 'request'; id: string; title: string; note: string | null; action: 'replace'; docType: string; requestId: string }
  | { kind: 'rejectedDoc'; id: string; title: string; note: string | null; action: 'replace'; docType: string }
  | { kind: 'question'; id: string; title: string; note: string; action: 'reply'; taskId: string; replied: false }
  | { kind: 'missingDoc' | 'chapter'; id: string; title: string; action: 'add' | 'continue'; to: string }

export function buildHub(input: {
  app: ApplicationSummary | null; detail?: ApplicationDetails; history?: StatusHistoryItem[]
  requests?: DocumentRequest[]; tasks?: TaskItem[]; docs?: ApplicationDocument[]
  required?: DocumentRequirement[]; userId: string; now: Date
}): {
  variant: HubVariant
  heading: string                       // CLIENT_STATUS_HEADING[status] (variant draft: 'Finish your application')
  phaseIndex: number | null             // PHASES.indexOf(PHASE_OF_STATUS[status]); null for rejected
  sentence: { text: string; tone: 'neutral' | 'pending' }
  slaLine: { text: string; tone: 'neutral' | 'pending' } | null
  needs: NeedItem[]                     // empty means hide the card
  latest: { label: string; date: string }[]   // newest 3 (all available for "See all")
  rejectionReason: string | null
  chaptersDone?: number                 // draft only
}
```

Rules:
- **variant:**
  - `none` when there are no applications.
  - `draft` when the selected application's status is `Draft`.
  - `rejected` when it's `Rejected`.
  - `loan` when the status is `Disbursed`, `InRepayment` or `Closed` **and** `detail.loanId` exists.
  - Otherwise `inProgress`.
- **slaLine** (spec §6) from `slaClock(history, now)`:
  - `running`: `SLA_LINE_COPY.running(formatDueDate(dueAt))`, neutral.
  - `overdue`: `.overdue()`, neutral.
  - `paused` with `pauseReason` client: `.pausedClient()`, pending.
  - `paused` with `pauseReason` board: `.pausedBoard()`, neutral.
  - Anything else: null.
- **needs**, ordered as listed:
  1. Each `Pending` request becomes `kind: 'request'`. The title is `customName ?? getDocumentLabel(docType)` and the note is `details` (README B4).
  2. Each required type whose docs are **all** rejected, with no pending request for the same `docType`, becomes `kind: 'rejectedDoc'` with the note "We need a new copy of this document." (README B4, generic text).
  3. Each task with `assignedTo === userId && status === 'Open'` becomes `kind: 'question'`. The note is the title with the leading `"Info requested from applicant: "` stripped. If the remainder is empty, use the latest `InfoRequested` history note, or else "The credit team needs more information." (README B5).
  4. Draft only: missing required documents (`kind: 'missingDoc'`, to `/apply/documents`) and incomplete chapters (`kind: 'chapter'`, to `/apply/<chapter>`), using `chapterErrors` from phase 4.
- **latest:** history rows, newest first, labelled in client words: `toStatus` → `CLIENT_STATUS_COPY[toStatus].phase ?? 'Decision'` plus a short label from this map:
  `Submitted: 'Application submitted'`, `Screening: 'Screening started'`, `DueDiligence: 'Business checks started'`, `Evaluation: 'Assessment started'`, `InfoRequested: 'We asked you for something'`, `Approved: 'Approved'`, `BoardApproved: 'Approved'`, `Contracting: 'Contract being prepared'`, `Disbursed: 'Funds paid out'`, `InRepayment: 'Repayments started'`, `Closed: 'Loan repaid'`, `Rejected: 'Decision made'`.
  Collapse consecutive rows with the same label (Approved then BoardApproved shows once). Use `formatDate`, which gives `DD/MM/YYYY`. **Never show internal status names.** Put the label map in the PR for copy sign-off.
- **rejectionReason:** the `note` of the latest `Rejected` history row, or null.

### 4.3 Choosing the application

- Sort by `createdAt` descending. The default is the newest application that isn't `Rejected` or `Closed`, otherwise the newest overall.
- With 2 or more applications, show `AppSwitcher`: horizontal scrolling chips, one per application, labelled "{purpose category} · R {amount}" via `normalisePurposeCategory` and `stripPurposeCategory`. Use `aria-pressed`. Selection is stored in `?app=<id>` so it survives a reload and can be linked.

### 4.4 Layout

**Phone (< 768px), top to bottom:**
1. Hub header: the logo, then on the right the `NotificationsBell` and an account icon button (the sheet from phase 1, moved here).
2. "Hi {firstName}". Take the first name from `me` (profile full name split on the first space), falling back to nothing (just "Hi").
3. `<h1>`: `heading`.
4. `AppSwitcher` (when there are 2 or more applications).
5. The variant card:
   - **inProgress → `ProgressCard`:** the purpose category plus "R 250 000 · 6 mo", then a vertical `PhaseTimeline` with `current = phaseIndex`. Under the current phase: `sentence` (pending style when the tone is pending) and `slaLine`.
   - **draft → `ProgressCard` (draft mode):** "{chaptersDone} of 3 chapters" with segments, and the main button **"Continue application"**, going to `/apply` (which finds the first incomplete chapter).
   - **loan → `LoanSummaryCard`:** the next payment (first `repayment_schedule` row that isn't Paid: due date and amount), the balance (`outstandingPrincipal`), and a "View loan" link to `/loans/:loanId`.
   - **rejected → `OutcomeCard`:** "We can't fund this application." plus `rejectionReason` when present. No contact link (spec v1).
   - **none → `EmptyState`:** title "No applications yet", body "Get an estimate in seconds.", button "Get a quote" to `/`.
6. `NeedsCard` (hidden when `needs` is empty). Header: "What we need from you" and a `StatusPill tone="pending"` reading "{n} request(s)". Each item is a `RequestCard`:
   - title, note, and the action button:
     - Replace opens `UploadSheet` pre-bound to the `docType`, and the `requestId` when it's a request (passed through as `documentRequestId` on confirm, which marks the request Fulfilled).
     - Reply opens `ReplySheet`.
     - Add and Continue are links.
   - Footer note: "Requests from the credit team show up here."
7. `QuoteSummary`, a `<details>` (collapsed on phone, open on desktop): first instalment, total, interest and rate from `indicativeQuote(pricing, amount, term)`, plus the line "This is an estimate. Your final offer follows the credit assessment." Hide it for the loan and rejected variants.
8. `LatestActivity`: 3 rows, then "See all" expands in place to every row (a button with `aria-expanded`).
9. The tab bar (from the shell).

**Desktop (≥ 768px):** a two-column grid (2fr / 1fr). Left: the header block, `ProgressCard` (with `PhaseTimeline orientation="horizontal"`) and `NeedsCard`. Right: `QuoteSummary` and `LatestActivity`. Max width 1120px.

### 4.5 `PhaseTimeline` (ui-kit)

Props: `phases: string[]`, `current: number`, `orientation: 'vertical' | 'horizontal'`, `children?` (rendered under the current phase).
- Vertical: 24px dots joined by a 2px line. Done dots are filled brand-800 with a white check; the current dot is a 2px brand-800 ring with a bold label and "· now"; future dots and labels are `--muted`. Use an `<ol>` with `aria-current="step"` on the current item. Each done item has visually hidden text "completed".
- Horizontal: 5 segments of 6px, done and current in brand-800 and the rest `--line`, labels under the segments, and the current label bold.

### 4.6 Reply flow (`ReplySheet`)

A `BottomSheet` titled "Reply to the credit team". It shows the question (the note) and a required `TextArea` labelled "Your answer". "Send" calls `completeTask(taskId, answer)`. On success:
- Close the sheet and show the toast "Sent. We'll update you here."
- Invalidate `app-tasks` and `app`. The item disappears from needs, because the task is now Completed.
- Add a transient confirmation row in `NeedsCard`: "Sent: {first 60 chars of the answer}… We'll update you here." Keep it in local component state until the status changes (README B6). The paused SLA line stays until staff move the case.

On error: keep the sheet open with an inline error and keep the typed answer.

### 4.7 Notifications (`NotificationsBell` + `notificationCopy.ts`)

`NotificationsBell` props: `items: NotificationItem[]`, `onOpenItem(item)`, `onMarkRead(id)`, `renderItem(item) => { title; body; to }`.
- A 44px icon button with `aria-label="Notifications"` (plus ", {n} unread"), and a badge showing the unread count (`99+` cap).
- Desktop: a popover panel anchored to the button, closed with Esc or an outside click. Phone: a full-screen `BottomSheet` (`max-height: 100dvh`).
- Each item is a link. Activating it marks the notification read and navigates.

Render text from the payload, **never** the stored `message` (README B3):

| `type` | Title | Body | Link |
|---|---|---|---|
| `ApplicationStatusChanged` | `CLIENT_STATUS_COPY[status].phase ?? 'Decision'` (for example "Assess") | `CLIENT_STATUS_COPY[status].sentence` | `/home?app={applicationId}` |
| `DocumentRequested` | "We need a document" | `{customName ?? getDocumentLabel(docType)}` plus `details` when present | `/home?app={applicationId}` |
| `TaskReminder` | "Reminder" | "You have something to do on your application." | `/home` |
| `StaleApplicationFollowUp` | "Finish your application" | "Your application is waiting for you." | `/apply` |
| `ArrearsReminder` | "Payment overdue" | "A repayment on your loan is overdue." | `/loans` |
| anything else | `title` | `message` | `/home` |

**Collapsing:** consecutive `ApplicationStatusChanged` items for the same `applicationId` whose statuses map to the **same phase** collapse into one row showing the latest. Mark all of them read when the row is opened. That way Screening, DueDiligence and Evaluation read as one "Assess" update (BR-7's intent: phase changes only).

Gate: `env.VITE_ENABLE_NOTIFICATIONS === 'true' && activeTenant().features.inAppNotifications`. When it's off, the bell isn't rendered.

### 4.8 Documents page (`/documents`)

- For the selected application (the same `?app=` logic, with a switcher when there are 2 or more): required documents plus any `Pending` requests for non-required types (`docType === 'Other'` or a type not in the requirements).
- Two groups:
  - **"Needs your attention":** rejected, requested, and (draft only) missing items.
  - **"Received":** uploaded items with their files and upload dates.
- Rows are `DocumentRow` (phase 4), with the same states. Request rows show `details` as the sub-line.
- Actions: Replace or Add opens `UploadSheet` (with `documentRequestId` for requests). Each received file gets "View", which uses the existing `createSignedUrl` and opens in a new tab.
- Empty state, when there's no application: "Your documents will appear here once you start an application.", with "Get a quote" linking to `/`.

### 4.9 Routes

```tsx
<Route path="/home" element={<HomePage … />} />
<Route path="/status" element={<Navigate to="/home" replace />} />
<Route path="/applications" element={<Navigate to="/home" replace />} />
<Route path="/dashboard" element={<Navigate to="/home" replace />} />
```
Remove the `<Route element={<RequireClientProgress …/>}>` wrapper. Confirm no other route depends on it.

## 5. Edge cases

| Case | Behaviour |
|---|---|
| Status `InfoRequested` but no open client task and no pending request (legacy data) | The needs card shows one question-style item with the latest `InfoRequested` history note and no Reply button, plus the text "The credit team will contact you." No action is possible through the current backend. |
| Request for `docType: 'Other'` | Title `customName`. The upload uses `docType: 'Other'` and `documentRequestId`. |
| The client replies twice (double tap) | Disable Send while the request is in flight. The second complete call would act on an already-completed task, which is harmless. |
| History fetch fails | `ProgressCard` still shows the phase and sentence (from `status`), hides the SLA line, and shows an inline retry under it |
| `Disbursed` but no `loanId` yet | variant `inProgress` (Contract phase, "Your funds have been paid out.") |
| Multiple notifications for different applications | Each links with its own `?app=` |
| The client's applications list includes a Draft and a submitted case | The default is the submitted one (newest non-terminal). The Draft is reachable through the switcher. |

## 6. Tests

`client-ui/scripts/test-hub.mjs` (pure `hubModel` and `notificationCopy`):
- Variant selection for each of the 9 seeded scenarios (build inputs inline).
- A staff task (`assignedTo` another user) is **never** in `needs`.
- A question note with the prefix stripped: "Info requested from applicant: Please send your 2025 AFS" becomes "Please send your 2025 AFS".
- A rejected document with a pending request for the same `docType` appears once (as the request).
- The `latest` labels never contain a raw status name: assert none of the 13 enum strings appear, except where the word is also plain English, like "Approved".
- The SLA line for running, overdue, paused client and paused board matches the `SLA_LINE_COPY` text exactly. Hidden for met, missed and n/a.
- Notification collapsing: Screening, DueDiligence, Evaluation for app A collapse to one "Assess" row. Approved for app A plus Screening for app B stay as two rows.

Manual script (375px and 1280px):
1. `client.none`: empty state, and "Get a quote" goes to `/`.
2. `client.draft`: "Finish your application", "1 of 3 chapters", and Continue opens Money.
3. `client.submitted`: Apply phase current, with the line "…by {date 5 business days out}…".
4. **QA 6:** `client.info`. "What we need" shows 3 items (the request with its details, the rejected document, the question), the pill reads "3 requests", and the SLA line is the paused-client version.
   - Reply to the question: the toast appears and the confirmation row shows. In admin (or SQL), move the case back to Screening: the hub shows Assess with the running line, and the due date is later by the paused business days.
5. Replace the requested document: the request disappears from the list (Fulfilled).
6. `client.board`: the board-paused line. `client.overdue`: the overdue line, with no date.
7. `client.multi`: the switcher works, and `?app=` persists across a reload.
8. `client.loan`: the loan summary with next payment and balance. `client.rejected`: the outcome card with the reason.
9. Bell: statuses show as phase words, and opening one marks it read and navigates.
10. `/status` and `/applications` both land on `/home`.
11. `/documents` for `client.info`: grouping, view a received file, and replace the rejected one.

## 7. Acceptance (spec Screen 8 and Documents)

- [ ] `/status` and `/applications` redirect to `/home`; nothing exists only on the old pages (compare against phase 0's baseline screenshots).
- [ ] Phase and sentence match spec §6 for every status.
- [ ] The SLA line follows the spec §6 table: skips weekends and holidays, adds paused days, and disappears after payout.
- [ ] "What we need" is hidden when nothing is outstanding.
- [ ] No internal status name appears anywhere in client-ui (grep the rendered text with `client.info`, `client.board` and `client.overdue`).
- [ ] Staff tasks never appear to the client.

## 8. Rollback

Revert the PR. The old `StatusPage`, `ApplicationsPage` and `HomePage` return. No data is written by the hub except task completions and uploads, which use existing endpoints.

## 9. Out of scope

The loans pages restyle and deleting dead CSS (phase 6). Any change to which notifications the backend creates (README B3).
