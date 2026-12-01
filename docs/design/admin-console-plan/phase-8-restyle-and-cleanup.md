# Phase 8: Restyle-only pages and clean-up

**Goal:** bring every remaining admin page onto the new tokens and components **without changing behaviour**, merge Portfolio and Reports under one item, then delete everything the redesign made obsolete.
**Depends on:** phases 1–7.
**Spec:** §3 (restyle-only list), §9, §10 step 9.
**PR title:** `chore(admin): restyle loans, reports, user access, profile and login; remove legacy pages`

---

## 1. Pages and what changes

Every page keeps its data, actions, permissions and validation. Only markup classes and layout change.

| Page | Route | Changes |
|---|---|---|
| Loans list | `/loans` | `AdminPageHeader` (FinanceOfficer sub per phase 2: "Loans on cases assigned to you"). `.ui-table` with columns Business · Principal · Outstanding · Status (`StatusPill`: PendingDisbursement → missing "Awaiting payout", Disbursed and InRepayment → verified "Active", Closed → verified "Repaid", an arrears flag → rejected "In arrears") · Next due. Phone cards. |
| Loan detail | `/loan/:loanId` | Already a `LoanRedirect` to the case Money tab (check it). Nothing to restyle beyond the redirect. |
| Portfolio & reports | `/reports` | One page with tabs (`?tab=portfolio\|reports`, default `portfolio`). Portfolio = today's `PortfolioPage` body; Reports = today's `ReportsPage` body. **Every chart and every report stays.** Recharts colours: the series palette moves to tokens (brand-800, brand-400, brand-200, `--status-pending-fg`, `--status-rejected-fg`, `--muted`), defined once in `features/reports/chartPalette.ts`. Tables use `.ui-table`. Export buttons (Excel through `workbook.ts`) keep their behaviour. `/portfolio` stays a redirect to `/reports?tab=portfolio`. |
| User access | `/user-access` | `AdminPageHeader`, `.ui-table`, role chips as neutral pills, phone cards. **Keep** the masking and elevation rules exactly as they are (Client role not grantable; SuperAdmin hidden; Admin-only actions). Review the diff line by line for any change to a condition. |
| Profile & MFA | `/profile` | `TextField`, `Button`, MFA enrolment and challenge in cards. "Sign out" stays here. |
| Login | `/login` | A centred card (max 420px) on the ground background, the tenant logo (`activeTenant().logoPath`, with the wordmark fallback from client phase 1), `TextField`, and one primary button. MFA challenge flow unchanged. |
| Reset password | `/reset-password` | The same card treatment. `usePasswordRecovery` is unchanged. |
| Consent modal (admin) | n/a | Restyle to `BottomSheet` if it's still used by assisted onboarding. Otherwise leave it. |

## 2. Deletions

Delete each one after `grep -rn "<Name>" admin-ui/src` returns no imports:

| Delete | Replaced by (phase) |
|---|---|
| `pages/DashboardPage.tsx` | `QueuePage` (3) |
| `pages/PortfolioPage.tsx` (body moved into the reports tabs) | `/reports?tab=portfolio` |
| `components/shared/KPIStatCard.tsx` | `TotalsStrip` (7) |
| `components/shared/SlaBadge.tsx` | `SlaPill` (1) |
| `components/shared/LifecycleRail.tsx` (if not done in 4) | `PhaseBar` (4) |
| `components/shared/StatusBadge.tsx` | `StatusPill` |
| `components/shared/CaseDrawer.tsx` (if unused) | n/a |
| `features/applications/CaseNotes.tsx`, `CaseTasks.tsx` | `ActivityTab` (4) |
| `features/applications/RequestDocumentModal.tsx`, `CaseDocuments.tsx`, `CasePricing.tsx`, `DueDiligenceDecision.tsx` (if not done earlier) | phases 5 and 6 |
| `lib/stageLabels.ts` (once every import uses domain directly) | `packages/domain/status.ts` |
| `app/AppShell.tsx` (a 1-line re-export) if unused | n/a |

**CSS sweep:** copy client phase 6's `find-unused-css.mjs` to `admin-ui/scripts/`, point it at `admin-ui/src/styles/global.css`, review the output and delete the unused blocks one area per commit. Target: under 900 lines, down from 2,547.

**Docs:** in `docs/roles-and-access.md`, add a short "Console navigation by role" section that mirrors phase 2 §4's table, so support staff know what each role sees.

## 3. Final checks

- The phase 2 manual role run, repeated on every route.
- Accessibility table (same as client phase 6 §2.3) for admin routes, attached to the PR.
- Spec §11 QA 1–10 run end to end with the README §4 adjustments, and the results recorded in the PR.
- Before and after screenshots against phase 0's baseline for every restyled page.
- Release notes: README §4 (F1–F16) as "Behaviour that differs from the design spec", plus the README §2.4 RLS ticket status.

## 4. Acceptance

- [ ] Every restyle-only page works exactly as before: same data, actions and permissions.
- [ ] Portfolio and Reports are one nav item with tabs, and every chart and report is present.
- [ ] No file from §2 remains. The CSS sweep has been reviewed.
- [ ] `grep -rn "allowedNextStatuses\|SlaBadge\|KPIStatCard\|LifecycleRail" admin-ui/src` returns nothing.
- [ ] QA results recorded.

## 5. Rollback

Each page restyle and each deletion area is its own commit. Revert the commit that regressed.
