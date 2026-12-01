# Phase 0: Access check, test data and baseline

**Goal:** confirm the console can be tested for every role, seed a case in every status, and capture the current UI.
**Depends on:** client plan phase 0 (local env, moflow loan product data).
**Code changes:** none to the app. Seed SQL and docs only.
**PR title:** `chore(admin): role test users, case-per-status seed, baseline screenshots`

---

## 1. Steps

### 1.1 The workflow-role access check (README §2.4)

1. Check `infra/supabase/seed/seed-test-users.sql`. It already creates users with **only** workflow roles (for example `intakeclerk@prdf.test` with `['IntakeClerk']`, password `Prdf-Test-2026!`). Make sure all 8 workflow roles, Admin and SuperAdmin exist. Add any that are missing using the same `seed_test_user()` call.
2. As Admin in the current admin-ui, assign a `Submitted` case to `intakeclerk@prdf.test`.
3. Sign in as `intakeclerk@prdf.test` and open `/pipeline`, then the case URL directly.
4. Record the result in §3:
   - **Sees the case:** the console can be tested by stage workers. Carry on.
   - **Sees nothing, or gets a 404 on the case:** the RLS gap is real. Raise the backend ticket (README Q1). Continue building; test stage-worker behaviour with Admin plus a role that also holds a legacy role (e.g. grant `Originator` alongside `ProgramOfficer` on the test user only), and mark stage-worker QA as blocked in each phase PR.

### 1.2 Seed one case per status

Add to `infra/supabase/seed/seed-test-applications.sql`, using clients distinct from the client plan's hub seeds. Each row needs matching `application_status_history` rows (the SLA is computed from history), `loan_documents` with the given states, and an `assigned_to_user_id`.

| Case (business name) | Status | Assigned to | Documents | Extra |
|---|---|---|---|---|
| Thaba Fresh Produce | Submitted (today) | unassigned | 10 Pending | n/a |
| Lekker Bakes | Submitted (6 business days ago) | intakeclerk | 10 Pending | overdue |
| Mamello Transport | Screening | programofficer | 9 Verified, 1 Pending | QA 2 |
| Kasi Print Co | Screening | intakeclerk (**wrong role**) | 10 Pending | "Needs reassigning" |
| Ubuntu Solar | DueDiligence | riskanalyst | 10 Verified | no risk grade |
| Naledi Textiles | DueDiligence | riskanalyst | 10 Verified | risk grade Moderate |
| Sizwe Builders | Evaluation | reviewcommittee | 10 Verified | graded |
| Amandla Foods | InfoRequested (from Screening) | programofficer | 1 Rejected | open client task (question) |
| Isibane Logistics | Screening | programofficer | 10 Verified | one **pending document request** (`TaxClearance`, details) |
| Rivoni Crafts | Approved | unassigned | 10 Verified | board pause |
| Khanya Tech | BoardApproved | legal | 10 Verified | loan booked |
| Pula Agri | Contracting | financeofficer | 10 Verified | loan PendingDisbursement |
| Ithemba Retail | InRepayment | financeofficer | 10 Verified | loan with schedule |
| Dikeledi Salon | Rejected | n/a | n/a | history note with a reason |

Business names are fictitious. Check that none matches a real client in the production database before committing.

### 1.3 Facts to record

| Fact | Result |
|---|---|
| Workflow-only user sees an assigned case (1.1) | _fill in_ |
| Open (non-terminal) cases in production: `select count(*) from loan_applications where status not in ('Draft','Rejected','Closed')` | _fill in_ (phase 7: above about 150 means the simple clock on the board) |
| `GET /api/users/assignable` returns `roles` for each user (as Admin) | _fill in_ (the phase 3 picker depends on it) |
| Does `GET /api/applications` for staff return `businessName` and `applicantFullName`? | _fill in_ (yes per `applications.service.ts list()`) |

### 1.4 Baseline screenshots

As Admin, at 360px and 1280px: `/dashboard`, `/pipeline`, `/case/:id` (each of the 8 tabs), `/loans`, `/portfolio`, `/reports`, `/user-access`, `/profile`, `/login`. Save them to `docs/screenshots/redesign-baseline/admin-<route>-<width>.png`.

## 2. Acceptance

- [ ] All 10 internal test users can sign in.
- [ ] All 14 seeded cases appear for Admin with the stated status and assignee.
- [ ] §1.3 filled in. If the RLS check fails, a backend ticket exists and is linked here.
- [ ] Baseline screenshots committed.

## 3. Results

_(fill in during the phase)_
