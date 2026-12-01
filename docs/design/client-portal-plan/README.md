# Client Portal Redesign: Implementation Plan (overview)

**Status:** Draft for review · **Date:** 2026-12-01
**Spec:** [`../client-portal-redesign-spec.md`](../client-portal-redesign-spec.md)
**Companion:** [`../admin-console-plan/README.md`](../admin-console-plan/README.md). The admin plan reuses phases 1 and 2 of this plan.
**Supersedes:** `docs/client-ui-design-implementation-plan.md` (the blue/Anton direction).

---

## 1. Scope rule: frontend only

The product owner confirmed on 2026-12-01 that the new UI **must run on the current backend**. This is a restyle and re-flow of what already exists.

| Allowed | Not allowed |
|---|---|
| `client-ui/**`, `admin-ui/**` (theme wiring only in this plan) | Any change under `backend-node/**` |
| `packages/domain`, `packages/tenant-config`, `packages/ui-kit`, `packages/client-core` | New or edited migrations in `infra/supabase/migrations` |
| New `.mjs` test scripts and CI steps that run them | New endpoints, new request or response fields |
| Test seed data (`infra/supabase/seed/seed-test-*.sql`) | Changing what an existing endpoint does |

Where the spec assumes backend behaviour that doesn't exist, the phase files say what the UI does instead. The full list is in §4. **On those points this plan wins over the spec.** Everywhere else the spec is the source of truth, and its acceptance criteria apply.

---

## 2. Phases

| Phase | File | Ships | Depends on |
|---|---|---|---|
| 0 | [phase-0-setup.md](./phase-0-setup.md) | moflow tenant data, local dev setup, test users and seed data, baseline screenshots | n/a |
| 1 | [phase-1-tokens-theme-shell.md](./phase-1-tokens-theme-shell.md) | Grove tenant, theme wiring, fonts, ui-kit base components, new navigation | 0 |
| 2 | [phase-2-domain-helpers.md](./phase-2-domain-helpers.md) | Phases, client status copy, SA holidays, the 5-day clock, tests | 1 (CI wiring only) |
| 3 | [phase-3-public-flow.md](./phase-3-public-flow.md) | Screens 1–3: quote, three questions, save your quote | 1, 2 |
| 4 | [phase-4-application-chapters.md](./phase-4-application-chapters.md) | Screens 4–7: four chapter routes over the existing draft logic | 1, 2, 3 |
| 5 | [phase-5-funding-hub.md](./phase-5-funding-hub.md) | Screen 8 hub, notifications bell, Documents page, redirects | 1, 2, 4 |
| 6 | [phase-6-polish.md](./phase-6-polish.md) | Loans restyle, desktop layouts, accessibility pass, deleting dead code and CSS | 1–5 |

Each phase is **one PR** (phase 4 is a stack of two). Every phase must leave the app working end to end: a new applicant can always get from the landing page to a submitted application. **Don't merge a phase that breaks submission.**

---

## 3. Conventions used by every phase

### 3.1 Code layout

| Kind | Location | Notes |
|---|---|---|
| Reusable components (used by both apps) | `packages/ui-kit/components/` | Class names only, no inline styles. Re-export shims in `client-ui/src/components/shared/` where existing imports point. |
| Shared styles | `packages/ui-kit/styles/base.css`, `components.css` | New classes are prefixed `ui-` so they can't collide with legacy `.btn` and similar rules. |
| Framework-free logic | `packages/domain/` | No React, no fetch. Importable by both apps. |
| Client-only pages | `client-ui/src/pages/` | |
| Client-only features | `client-ui/src/features/<area>/` | Hooks, view models |
| Data access | existing `client-ui/src/logic/usecases/*` → `lib/data/repositories/*` → `lib/data/adapters/api/*` | Add no new adapters. Every call already exists. |

Packages are consumed as **source through relative imports** (`'../../../packages/domain/sla'`). Any new bare import used inside `packages/*` must be added to **both** apps' `vite.config.ts` `resolve.dedupe` list, or the build fails. Today none is needed: the new code only imports `react`, `react-router-dom`, `@tanstack/react-query` and `zod`, which are already listed.

### 3.2 CSS import order (set in phase 1)

```ts
// client-ui/src/main.tsx
import '../../packages/ui-kit/styles/base.css'      // fonts, fixed tokens, focus ring, reduced motion
import './styles/global.css'                         // legacy rules, shrinking phase by phase
import '../../packages/ui-kit/styles/components.css' // new components win over legacy rules
```

### 3.3 Tests

There's no test framework, by deliberate repo choice. Tests are `.mjs` scripts that bundle TypeScript with esbuild from `client-ui/node_modules`, exactly like `packages/domain/test-pricing.mjs`. Copy its `check`/`eq` helpers and its esbuild bundling block. Every new script gets a CI step in `.github/workflows/ci-cd.yml` (`build-test` job, next to `node packages/tenant-config/test-resolution.mjs`).

UI acceptance is checked by hand with the manual script in each phase file, at **360px, 768px and 1280px** widths, on both `VITE_TENANT_ID=moflow` and `VITE_TENANT_ID=prdf`.

### 3.4 Definition of done (every phase)

- [ ] `npm run build` passes in `client-ui` **and** `admin-ui`. Both import the shared packages, so a type error in one breaks the other.
- [ ] Every new `.mjs` test passes locally and in CI.
- [ ] The phase's manual script passes at 360, 768 and 1280px.
- [ ] No new `console.error` or React key warnings in the browser console.
- [ ] Keyboard check: every new control is reachable by Tab and shows the focus ring.
- [ ] Screenshots of changed screens are attached to the PR, for moflow and prdf.
- [ ] Old routes touched by the phase still resolve (redirects work).

---

## 4. Spec features that need the backend, and what the UI does instead

| # | Spec | Current backend | UI behaviour | Phase |
|---|---|---|---|---|
| B1 | BR-1: a required document counts only if it isn't rejected; the API rejects a submit otherwise | The API and DB trigger check **presence only** | The UI uses the stricter rule to enable Submit. A forced API call with only rejected copies would succeed: a known gap. | 4 |
| B2 | BR-4: SLA helper shared with the API | No SLA in the API | `packages/domain/sla.ts` runs in the browser from `GET /api/applications/:id/history`, which clients can read | 2, 5 |
| B3 | BR-7: client notified only on phase, decision, payout and request | The backend notifies on every status change with internal names | The bell renders its own text from `payload.status` and collapses same-phase rows | 5 |
| B4 | A rejected document shows the staff reason | `GET …/documents` doesn't return `verification_note` | The reason is read from the matching document request's `details` (admin "Ask for a new copy" always creates one). Otherwise a generic line. | 5 |
| B5 | Requests can be questions, answered with "Reply" | A question is the `InfoRequested` status plus a **client task** | "Reply" completes the client's open task with a note (`POST /api/tasks/:id/complete`) | 5 |
| B6 | The case returns automatically after the client replies | Staff move it back by hand | The hub shows "Sent. We'll update you here." on the item and keeps the paused line until the status changes | 5 |
| B7 | A draft is created at sign-up | Works only if sign-up returns a session | If there's no session (email confirmation on), the quote is handed over through localStorage and the draft is created on the first signed-in load | 3 |

---

## 5. Open questions (product owner)

Each has a default, so no phase is blocked.

| # | Question | Default | Affects |
|---|---|---|---|
| Q1 | prdf and kgolo have no question copy for `/check`. Write it (that means editing prdf.ts), or keep their checklist? | `/check` shows the current checklist body for tenants without `question` | Phase 3 |
| Q2 | Fonts for prdf and kgolo once only Plus Jakarta Sans is loaded: add an optional font URL to the tenant config, or accept the system-ui fallback? | Fallback | Phase 1 |
| Q3 | `isRural`, `isDirectorOperational`, `cipcRegistered` and `insolventOrDebtReview` aren't in Chapter 1. Show, derive or drop them? | Keep stored values; don't render | Phase 4 |
| Q4 | `policy_phahla_referral` is PRDF wording. Should moflow applicants see it? | Show all 7, as the spec says | Phase 4 |
| Q5 | moflow's full eligibility criteria text ("See the full criteria") | PRDF items in sentence case, marked `TODO(Q5)` | Phase 1 |
| Q6 | Accept the §4 differences from the spec (especially B1 and B6) as known gaps? | Yes, listed in release notes | All |

---

## 6. Shared definitions

### 6.1 The 5-day clock (used by phases 2, 4 and 5, and by the admin plan)

Fixed here because the spec leaves it open:

- All dates are **calendar dates in `Africa/Johannesburg`** (UTC+2 all year; no daylight saving).
- A **business day** is Monday to Friday and not `isPublicHoliday()`.
- `businessDaysBetween(a, b)` counts business days `d` with `a < d ≤ b`. The start date doesn't count, so a Saturday submission is "day 1" on Monday.
- Paused days: for each period spent in `InfoRequested` or `Approved`, add `businessDaysBetween(enterDate, exitDate ?? today)`.
- `elapsed = businessDaysBetween(startDate, endDate) − paused`, where `endDate` is the first `Disbursed` date or today. Never below 0.
- `dueAt = addBusinessDays(startDate, 5 + paused)`. The case is **overdue** from the business day after `dueAt`.

### 6.2 Glossary

| Term | Meaning |
|---|---|
| Chapter | One of the 3 application screens (Business, Money, Documents). Review is separate. |
| Step | The existing wizard slice the data is stored under (`step1`, `step2`, `step3`) |
| Required document | A `document_requirements` row with `required_at_status = 'Submitted'` and `is_required = true` for the active product |
| Complete (document) | At least one uploaded file of that type whose `status !== 'Rejected'` (B1) |
| Phase (status) | One of `Apply, Assess, Decide, Contract, Repay` from `PHASE_OF_STATUS` |
