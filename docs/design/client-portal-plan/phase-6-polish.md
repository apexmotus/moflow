# Phase 6: Polish, accessibility and clean-up

**Goal:** finish the redesign: restyle the loans pages, tune the desktop layouts, pass the full accessibility checklist, and delete every page, component and CSS rule the new flow made obsolete.
**Depends on:** phases 1–5 merged and checked on the dev environment.
**Spec:** §5 (global rules), §9 (components to remove), §10 (accessibility checklist), §12 QA 8.
**PR title:** `chore(client): loans restyle, a11y pass, remove legacy pages and CSS`

---

## 1. Outcome

- `/loans` and `/loans/:id` use the new tokens and components, with **no structural change** (spec §3).
- Desktop layouts hit the spec widths: 720px for forms, 1,120px for the hub.
- Every item in spec §10 passes, with evidence in the PR.
- `client-ui/src/styles/global.css` contains only rules still used by a live selector. Target: under 1,500 lines, down from 5,570.
- No dead files.

## 2. Steps

### 2.1 Loans pages

`pages/LoansPage.tsx`:
- The `<h1>` "Your loans".
- Each loan is a card: purpose category, "R {principal}", a `StatusPill` (map loan status to tone: `PendingDisbursement` → `missing` "Being paid out", `Disbursed` → `verified` "Paid out", `InRepayment` → `verified` "Active", `Closed` → `verified` "Repaid"; an arrears flag → `rejected` "Payment overdue"), and the next payment.
- Empty state: "No active loans yet."

`pages/LoanDetailsPage.tsx`: keep the sections and data. Restyle:
- A summary `<dl>`: principal, outstanding, rate and term.
- The repayment schedule as a table at ≥ 768px and stacked cards below. The header row style comes from the admin table token (12px, 700, uppercase eyebrow), and money is tabular.
- Each instalment status is a `StatusPill`: Paid → verified, Pending → missing, Overdue → rejected.
- Add a back link "← My funding".

### 2.2 Desktop layouts

| Screen | Rule |
|---|---|
| Screens 1–7 (public and apply) | Content column max-width 720px, centred. `StickyFooter` becomes a static row aligned to the column. |
| Hub | Max-width 1,120px with a two-column grid (phase 5) |
| Documents | Max-width 880px. Rows show the full labels. |
| Loans | Max-width 1,120px |
| Sheets | Centred dialog, max-width 560px (`BottomSheet` already does this) |

Check 1024px and 1440px as well as 1280px.

### 2.3 Accessibility pass (spec §10)

Do each check and record the result as a table in the PR description:

| Check | How | Pass criteria |
|---|---|---|
| Contrast ≥ 4.5:1 (≥ 3:1 for large text) | axe DevTools on every route, as moflow and prdf | 0 contrast violations |
| Targets ≥ 44×44, main buttons 52px on mobile | dev tools element inspector at 375px. Spot-check every new component. | Pass |
| Labels | axe "form elements must have labels" | 0 violations. Every error linked through `aria-describedby`, with `aria-invalid` set. |
| Grouping | inspect the term chips, the YesNo questions and the consents | `<fieldset>`/`<legend>`; toggles have `aria-pressed` |
| Live regions | VoiceOver (iOS Safari) and TalkBack (Android Chrome) | The estimate, eligibility result, save status and upload progress are announced |
| Dialogs and sheets | keyboard plus VoiceOver | Focus is trapped, returns on close, and Esc closes |
| 200% zoom | browser zoom at 1280px | No clipped content, no horizontal scroll |
| 320px width | dev tools | No horizontal scroll on any route |
| Reduced motion | emulate `prefers-reduced-motion` | No slide transitions (chapters, sheets) |
| Colour alone | grayscale emulation | Every status still reads (icon + word) |
| QA 8 | keyboard only, QA 1 end to end | Completed without a mouse |

Fix every failure in this PR. If a fix needs a backend change, list it as a known issue instead.

### 2.4 Chapter transitions (spec §5.9)

When `tenant.motion.wizardTransition === 'slide'` and reduced motion isn't requested, chapter routes animate with a 220ms translate-x plus fade (`motion.durationMs.base`, `motion.easing`). Implement it with a CSS class on the outlet wrapper, keyed by `location.pathname`. `'fade'` uses opacity only, and `'none'` turns it off.

### 2.5 Deletions

Delete each item after `grep` confirms it has no imports:

| Delete | Replaced by |
|---|---|
| `pages/LandingPage.tsx`, `EligibilityCheckPage.tsx`, `EligibilityResultPage.tsx`, `NotEligiblePage.tsx` (if not done in phase 3) | `QuotePage`, `CheckPage` |
| `pages/StatusPage.tsx`, `ApplicationsPage.tsx`, `ApplicationReviewPage.tsx` | hub, `ReviewPage` |
| `components/shared/WizardProgress.tsx` | `FlowHeader` |
| `components/shared/WizardCostCard.tsx` | `QuoteCard` |
| `components/shared/LoanCalculator.tsx`, `ChipSelect.tsx` | `QuoteForm`, `ChoiceChips` |
| `components/shared/StatusBadge.tsx` | `StatusPill` |
| `components/shared/KPIStatCard.tsx` (client copy) | n/a |
| `components/shared/ConsentModal.tsx`, `DocumentCheckModal.tsx` (if unused) | grouped consents, `UploadSheet` |
| `components/shared/RequestedDocuments.tsx` (if not done in phase 5) | `RequestCard` + `UploadSheet` |
| `packages/domain/milestones.ts` (if not done in phase 5) | `PHASE_OF_STATUS` |
| The old `ApplyPage.tsx` `Step1`–`Step5` components | chapter pages |

**CSS sweep:** write `client-ui/scripts/find-unused-css.mjs`. It collects every class selector in `global.css`, greps `client-ui/src` and `packages/ui-kit` for each class name as a string, and prints the unused ones. Review the list by hand: classes built dynamically (`` `chip--${x}` ``) show up as false positives, so search for the prefix. Delete the unused rule blocks in reviewed chunks, one commit per area (landing, wizard, status, sidebar and topbar, KPI).

### 2.6 Final visual QA

Compare every route against the canvas ("Client portal · Grove", screens 1–8) at 375px and against the phase 0 baseline. Attach before and after pairs to the PR.

## 3. Acceptance

- [ ] Loans pages restyled, with every data point from the baseline still shown.
- [ ] The §2.3 table is in the PR with every row passing.
- [ ] `find-unused-css.mjs` reports nothing unreviewed.
- [ ] No file listed in §2.5 remains.
- [ ] Spec §12 QA 1–8 run end to end on dev as moflow, with the README §4 differences noted.
- [ ] Release notes list the README §4 gaps (B1, B3–B6) for the product owner.

## 4. Rollback

Deletions and CSS removals are isolated commits, so revert the commit for the area that regressed.
