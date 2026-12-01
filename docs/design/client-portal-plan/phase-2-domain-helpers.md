# Phase 2: Domain helpers (phases, client copy, holidays, the 5-day clock)

**Goal:** framework-free, tested helpers that phases 4 and 5 and the admin plan use to show *where a case is* and *how long it has left*. Nothing renders differently yet.
**Depends on:** phase 1 (only for the CI wiring pattern).
**Spec:** §2 BR-4, §6 (phase model, client wording, SLA line). README §6.1 defines the day arithmetic.
**PR title:** `feat(domain): phase model, client status copy, SA holiday calendar, slaClock`

---

## 1. Outcome

- `packages/domain/status.ts` exports `Phase`, `PHASES`, `PHASE_OF_STATUS`, `CLIENT_STATUS_COPY`, `SLA_LINE_COPY` and `isTerminal()`.
- `packages/domain/holidays.ts` exports `isPublicHoliday`, `publicHolidaysFor` and `ZA_ADDITIONAL_HOLIDAYS`.
- `packages/domain/sla.ts` exports `toSastDate`, `isBusinessDay`, `businessDaysBetween`, `addBusinessDays`, `SLA_PAUSED_STATUSES` and `slaClock`.
- Three new test scripts pass in CI.
- **Frontend only.** The API doesn't use these (README §4, B2). There's no backend mirror.

## 2. Before you start

- Read `packages/domain/status.ts` (header comment: the backend keeps its own copy of the transition graph, so don't touch `LOAN_STATUS_TRANSITIONS`), `packages/domain/milestones.ts` (to be replaced in phase 5) and `packages/domain/test-pricing.mjs` (the test pattern).
- The history row shape both apps receive from `GET /api/applications/:id/history` is `{ id, applicationId, fromStatus, toStatus, changedBy, changedAt, note }`, ordered by `changedAt` ascending.

## 3. Files

| Action | Path |
|---|---|
| Edit | `packages/domain/status.ts` |
| New | `packages/domain/holidays.ts` |
| New | `packages/domain/sla.ts` |
| New | `packages/domain/test-status.mjs`, `test-holidays.mjs`, `test-sla.mjs` |
| Edit | `.github/workflows/ci-cd.yml`: three new steps |

## 4. Steps

### 4.1 `status.ts` additions

Use the existing type name `LoanApplicationStatus`; the spec's `ApplicationStatus` refers to the same thing. Append:

```ts
export type Phase = 'Apply' | 'Assess' | 'Decide' | 'Contract' | 'Repay'
export const PHASES: readonly Phase[] = ['Apply', 'Assess', 'Decide', 'Contract', 'Repay']

export const PHASE_OF_STATUS: Record<LoanApplicationStatus, Phase> = {
  Draft: 'Apply', Submitted: 'Apply',
  Screening: 'Assess', DueDiligence: 'Assess', Evaluation: 'Assess', InfoRequested: 'Assess',
  Approved: 'Decide', BoardApproved: 'Decide',
  Contracting: 'Contract', Disbursed: 'Contract',
  InRepayment: 'Repay', Closed: 'Repay',
  Rejected: 'Decide', // terminal: shown as an outcome, not a phase (spec §6)
}

export type ClientStatusCopy = { phase: Phase | null; sentence: string; tone: 'neutral' | 'pending' }

/** Client-facing wording for each status (spec §6). Also shown in admin's Advance dialog. */
export const CLIENT_STATUS_COPY: Record<LoanApplicationStatus, ClientStatusCopy> = {
  Draft:         { phase: 'Apply',    tone: 'neutral', sentence: 'Finish your application to submit it.' },
  Submitted:     { phase: 'Apply',    tone: 'neutral', sentence: "We've received your application and will start screening it." },
  Screening:     { phase: 'Assess',   tone: 'neutral', sentence: "We're screening your documents." },
  DueDiligence:  { phase: 'Assess',   tone: 'neutral', sentence: "We're checking your business details." },
  Evaluation:    { phase: 'Assess',   tone: 'neutral', sentence: "We're assessing your application." },
  InfoRequested: { phase: 'Assess',   tone: 'pending', sentence: 'We need something from you. See below.' },
  Approved:      { phase: 'Decide',   tone: 'neutral', sentence: "Your application has been approved. We're preparing your offer." },
  BoardApproved: { phase: 'Decide',   tone: 'neutral', sentence: "Your application has been approved. We're preparing your offer." },
  Contracting:   { phase: 'Contract', tone: 'neutral', sentence: 'Your contract is being prepared.' },
  Disbursed:     { phase: 'Contract', tone: 'neutral', sentence: 'Your funds have been paid out.' },
  InRepayment:   { phase: 'Repay',    tone: 'neutral', sentence: 'Your loan is active.' },
  Closed:        { phase: 'Repay',    tone: 'neutral', sentence: 'Your loan is fully repaid.' },
  Rejected:      { phase: null,       tone: 'neutral', sentence: "We can't fund this application." },
}

/** Hub H1 per status (spec Screen 8 shows "We're assessing your application" as the example). */
export const CLIENT_STATUS_HEADING: Record<LoanApplicationStatus, string> = {
  Draft: 'Finish your application', Submitted: "We've got your application",
  Screening: "We're screening your documents", DueDiligence: "We're checking your business details",
  Evaluation: "We're assessing your application", InfoRequested: 'We need something from you',
  Approved: "You've been approved", BoardApproved: "You've been approved",
  Contracting: 'Your contract is being prepared', Disbursed: 'Your funds have been paid out',
  InRepayment: 'Your loan is active', Closed: 'Your loan is fully repaid', Rejected: "We can't fund this application",
}

export function isTerminal(s: LoanApplicationStatus) { return s === 'Rejected' || s === 'Closed' }
```

`CLIENT_STATUS_HEADING` isn't in the spec's table, but Screen 8 needs an H1 per status. The values above are the sentence shortened to a heading. **Put this table in the PR description for PO sign-off.** It's copy, not behaviour.

`SLA_LINE_COPY` holds the spec §6 SLA lines as functions:
```ts
export const SLA_LINE_COPY = {
  running: (dueAt: string) => `We aim to pay out within 5 business days of you submitting, so by ${dueAt} if you're approved.`,
  overdue: () => "This is taking longer than our 5-day target. We're on it, and we'll update you here.",
  pausedClient: () => "We're waiting for you. Our 5-day clock is paused until you reply.",
  pausedBoard: () => 'Your application is with our board, which meets weekly. Our 5-day clock is paused until they sign off.',
} as const
```

### 4.2 `holidays.ts`

Dates are handled as **ISO date strings** (`'2026-08-10'`) to keep timezones out of the calendar logic.

```ts
export type IsoDate = string // 'YYYY-MM-DD'

const FIXED: ReadonlyArray<readonly [month: number, day: number, name: string]> = [
  [1, 1, "New Year's Day"], [3, 21, 'Human Rights Day'], [4, 27, 'Freedom Day'], [5, 1, "Workers' Day"],
  [6, 16, 'Youth Day'], [8, 9, "National Women's Day"], [9, 24, 'Heritage Day'],
  [12, 16, 'Day of Reconciliation'], [12, 25, 'Christmas Day'], [12, 26, 'Day of Goodwill'],
]

/**
 * Once-off holidays declared by the government (e.g. election days). Add as a
 * code change with the Government Gazette reference. Not subject to the Sunday rule.
 */
export const ZA_ADDITIONAL_HOLIDAYS: ReadonlyArray<{ date: IsoDate; name: string; source: string }> = [
  // Check whether the 2026 local government election day was gazetted, and add it here.
]

const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const utc = (date: IsoDate) => new Date(`${date}T00:00:00Z`)
const addDaysIso = (date: IsoDate, n: number) => {
  const d = utc(date); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10)
}
export const dayOfWeek = (date: IsoDate) => utc(date).getUTCDay() // 0 = Sunday

/** Anonymous Gregorian algorithm. */
function easterSunday(y: number): IsoDate {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1
  return iso(y, month, day)
}

const cache = new Map<number, Map<IsoDate, string>>()

export function publicHolidaysFor(year: number): Map<IsoDate, string> {
  const hit = cache.get(year); if (hit) return hit
  const out = new Map<IsoDate, string>()
  for (const [m, d, name] of FIXED) {
    const date = iso(year, m, d)
    out.set(date, name)
    // Public Holidays Act s2(1): a holiday on a Sunday makes the following Monday a holiday.
    // No cascade: if that Monday is already a holiday, nothing further is added.
    if (dayOfWeek(date) === 0) {
      const monday = addDaysIso(date, 1)
      if (!out.has(monday)) out.set(monday, `${name} (observed)`)
    }
  }
  const easter = easterSunday(year)
  out.set(addDaysIso(easter, -2), 'Good Friday')
  out.set(addDaysIso(easter, 1), 'Family Day')
  for (const h of ZA_ADDITIONAL_HOLIDAYS) if (h.date.startsWith(`${year}-`)) out.set(h.date, h.name)
  cache.set(year, out)
  return out
}

export function isPublicHoliday(date: IsoDate): boolean {
  return publicHolidaysFor(Number(date.slice(0, 4))).has(date)
}
```

Watch for this: Christmas on a Sunday makes Monday the 26th "Christmas Day (observed)" by the loop, and then Goodwill also lands on the 26th. The `!out.has(monday)` check isn't enough there, because Goodwill is set **after** in the same loop, so it overwrites the name. That's harmless (the date is a holiday either way), but test the 2033 case, with Christmas on a Sunday, to confirm no extra Tuesday is created.

### 4.3 `sla.ts`

```ts
import { isPublicHoliday, dayOfWeek, type IsoDate } from './holidays'
import type { LoanApplicationStatus } from './status'

export const SLA_TARGET_BUSINESS_DAYS = 5
export const SLA_PAUSED_STATUSES: readonly LoanApplicationStatus[] = ['InfoRequested', 'Approved']

export type SlaState = 'running' | 'paused' | 'met' | 'missed' | 'overdue' | 'n/a'
export type SlaHistoryRow = { toStatus: LoanApplicationStatus | string; changedAt: string }
export type SlaClock = {
  startedAt: string | null          // timestamp of the first transition into Submitted
  elapsedBusinessDays: number
  pausedBusinessDays: number
  dueAt: IsoDate | null
  state: SlaState
  pauseReason: 'client' | 'board' | null
  daysOver: number                  // > 0 only when state is overdue or missed
  daysLeft: number                  // business days from today to dueAt (0 on the due date)
}

const SAST_OFFSET_MS = 2 * 60 * 60 * 1000
/** Calendar date in Africa/Johannesburg (UTC+2, no DST). */
export function toSastDate(ts: string | Date): IsoDate {
  const ms = (typeof ts === 'string' ? Date.parse(ts) : ts.getTime()) + SAST_OFFSET_MS
  return new Date(ms).toISOString().slice(0, 10)
}

export function isBusinessDay(d: IsoDate) { const w = dayOfWeek(d); return w !== 0 && w !== 6 && !isPublicHoliday(d) }

const nextDay = (d: IsoDate) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10) }

/** Business days d with a < d <= b. 0 when b <= a. */
export function businessDaysBetween(a: IsoDate, b: IsoDate): number {
  let n = 0
  for (let d = nextDay(a); d <= b; d = nextDay(d)) if (isBusinessDay(d)) n++
  return n
}

/** The n-th business day after `from` (from itself never counts). */
export function addBusinessDays(from: IsoDate, n: number): IsoDate {
  let d = from, left = n
  while (left > 0) { d = nextDay(d); if (isBusinessDay(d)) left-- }
  return d
}
```

`slaClock(history, now = new Date())`:
1. Sort a copy of `history` by `changedAt` ascending. Don't trust the server order.
2. `startIdx` = the first row with `toStatus === 'Submitted'`. If there's none, return the `n/a` clock (all numbers 0, nulls).
3. `current` = the last row's `toStatus`. If `current` is `Draft` or `Rejected`, return `n/a` but keep `startedAt` (the spec hides the line for these).
4. `startDate = toSastDate(rows[startIdx].changedAt)`. `disbursedIdx` = the first row after `startIdx` with `toStatus === 'Disbursed'`. `endDate` = that row's SAST date, or `toSastDate(now)`.
5. Walk rows from `startIdx` to `disbursedIdx` (or the end). For each row `i` whose `toStatus` is paused: `enter = toSastDate(rows[i].changedAt)` and `exit` = the SAST date of the next row, or `endDate` if there isn't one. Add `businessDaysBetween(enter, min(exit, endDate))`.
6. `elapsed = max(0, businessDaysBetween(startDate, endDate) − paused)`. `dueAt = addBusinessDays(startDate, 5 + paused)`.
7. State:
   - Disbursed found: `met` if `disbursedDate <= dueAt`, else `missed`, with `daysOver = businessDaysBetween(dueAt, disbursedDate)`.
   - Else `current` is in `SLA_PAUSED_STATUSES`: `paused`, with `pauseReason = current === 'InfoRequested' ? 'client' : 'board'`.
   - Else `today > dueAt`: `overdue`, with `daysOver = businessDaysBetween(dueAt, today)`.
   - Otherwise `running`, with `daysLeft = businessDaysBetween(today, dueAt)`.
   - `InRepayment` or `Closed` with **no** `Disbursed` row (legacy data): `n/a`.
8. Never throw on bad input. An unparsable `changedAt` gets that row skipped.

Display helpers, also exported:
```ts
export type SlaTone = 'verified' | 'pending' | 'rejected' | 'missing'
/** running → verified; ≤ 1 business day left → pending; overdue/missed → rejected; paused → missing (admin spec §5). */
export function slaTone(c: SlaClock): SlaTone | null
/** Admin pill text: "Day 3 of 5", "2 days over", "Paused · waiting on client", "Paused · waiting for board". */
export function slaLabel(c: SlaClock): string | null
/** DD/MM/YYYY for the client line (spec §6). */
export function formatDueDate(d: IsoDate): string
```

### 4.4 Tests

**`test-status.mjs`**
- Every `LoanApplicationStatus` (enumerate the keys of `PHASE_OF_STATUS`) has entries in `CLIENT_STATUS_COPY` and `CLIENT_STATUS_HEADING`. The 13 keys must match exactly.
- `PHASE_OF_STATUS` values are all in `PHASES`.
- `CLIENT_STATUS_COPY.InfoRequested.tone === 'pending'` and `Rejected.phase === null`.

**`test-holidays.mjs`** (all must equal the expected value)

| Case | Date | Expected |
|---|---|---|
| Good Friday 2026 | 2026-04-03 | true |
| Family Day 2026 | 2026-04-06 | true |
| Easter Sunday 2026 is a weekend, not a listed holiday | 2026-04-05 | false |
| Good Friday / Family Day 2027 | 2027-03-26 / 2027-03-29 | true / true |
| Good Friday / Family Day 2028 | 2028-04-14 / 2028-04-17 | true / true |
| Women's Day on a Sunday → Monday | 2026-08-10 | true |
| Human Rights Day on a Sunday → Monday | 2027-03-22 | true |
| Goodwill on a Sunday → Monday (Christmas 2027 is a Saturday) | 2027-12-27 | true |
| Heritage Day on a Sunday → Monday | 2028-09-25 | true |
| Saturday holiday, no substitute | 2026-03-23 (Mon after 21 Mar 2026) | false |
| Saturday holiday, no substitute | 2026-12-28 (Mon after 26 Dec 2026) | false |
| Saturday holiday, no substitute | 2028-01-03 | false |
| Christmas 2033 on a Sunday: 26th is a holiday, 27th isn't | 2033-12-26 / 2033-12-27 | true / false |
| Ordinary day | 2026-12-02 | false |
| `publicHolidaysFor(2026).size` | | 13 (10 fixed, 2 Easter-based, 1 observed Monday for Women's Day) |

These vectors were checked against a reference run of the algorithm on 2026-12-01.

**`test-sla.mjs`**: build histories with timestamps at 08:00 SAST (`T06:00:00Z`) unless the case is about time zones. `now` is passed explicitly in every case.

| # | History | `now` | Expect |
|---|---|---|---|
| 1 | no Submitted row (Draft only) | any | `state 'n/a'`, `dueAt null` |
| 2 | Submitted Mon 2026-11-02 | Mon 2026-11-02 | running, elapsed 0, dueAt 2026-11-09, daysLeft 5 |
| 3 | Submitted Mon 2026-11-02 | Mon 2026-11-09 | running, elapsed 5, daysLeft 0 (due today) |
| 4 | Submitted Mon 2026-11-02 | Tue 2026-11-10 | overdue, daysOver 1 |
| 5 | Submitted Sat 2026-11-07 | Mon 2026-11-09 | elapsed 1 (Saturday start) |
| 6 | Submitted Thu 2026-08-06 | Tue 2026-08-11 | elapsed 2 (Fri 7, Tue 11; Mon 10 is a holiday) |
| 7 | Submitted Mon 11-02; InfoRequested Tue 11-03; Screening Thu 11-05 | Thu 11-05 | paused 2, elapsed 1, dueAt 11-11 |
| 8 | as 7 but `now` Wed 11-04 (still InfoRequested) | Wed 11-04 | paused, pauseReason client, paused 1 |
| 9 | InfoRequested and back on the same day | | paused 0 |
| 10 | two separate pauses of 1 and 2 business days | | paused 3, dueAt shifted by 3 |
| 11 | admin QA 7: Submitted Wed 11-04; Approved Mon 11-09 (day 3); BoardApproved Mon 11-16 | Mon 11-16 | paused 5, elapsed 3, dueAt = addBusinessDays(11-04, 10) = 11-18 |
| 12 | as 11 with `now` Thu 11-12 | | paused, pauseReason board |
| 13 | Disbursed on dueAt | later date | met, clock frozen (elapsed unchanged by `now`) |
| 14 | Disbursed 2 business days after dueAt | | missed, daysOver 2 |
| 15 | Submitted then Rejected | | n/a |
| 16 | Time zone: Submitted `2026-11-02T22:30:00Z` (00:30 SAST Tue) | Tue 11-03 | startDate 2026-11-03, elapsed 0 |
| 17 | Rows given out of order | | same result as sorted |
| 18 | InRepayment with no Disbursed row | | n/a |

`slaLabel`: "Day 0 of 5" (case 2), "1 day over" (case 4, singular), "Paused · waiting on client" (case 8), "Paused · waiting for board" (case 12).
`slaTone`: case 3 gives `pending` (≤ 1 day left), case 4 `rejected`, case 8 `missing`, case 2 `verified`.

Admin QA 6 ("submitted Friday, paused Tue–Wed, paid out the following Wednesday") is ambiguous. Add it as a `// TODO(QA6)` case once the PO confirms the exact timestamps and the expected `met` or `missed`.

Add three CI steps: `node packages/domain/test-status.mjs`, `test-holidays.mjs` and `test-sla.mjs`.

## 5. Edge cases (covered above, listed for reviewers)

- A pause that starts before the clock and never ends (shouldn't happen) is clamped to `endDate`.
- A pause entered **after** `Disbursed` is ignored (the clock has stopped).
- `now` in the past relative to the history (clock skew): `businessDaysBetween` returns 0 for reversed ranges.
- Holidays far in the future: the cache is per year and unbounded. That's fine for a browser session.

## 6. Acceptance

- [ ] All three scripts pass locally and in CI.
- [ ] `npm run build` in both apps (the new exports are type-checked by both).
- [ ] No new import outside `packages/domain` (these files must stay framework-free).
- [ ] `CLIENT_STATUS_HEADING` copy listed in the PR for sign-off.

## 7. Out of scope

Any rendering, which happens in phases 4 and 5. Deleting `milestones.ts` happens in phase 5, once `StatusPage` is gone.
