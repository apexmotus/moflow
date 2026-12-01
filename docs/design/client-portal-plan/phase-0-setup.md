# Phase 0: Setup and baseline

**Goal:** a working local and test environment for the moflow tenant, seed data for every screen state, and "before" screenshots, so later phases can be built and checked against something real.
**Depends on:** nothing. **Code changes:** none to the app. Only seed SQL, `.env.example` and docs.
**PR title:** `chore(client): moflow dev setup, seed variants, baseline screenshots`

---

## 1. Outcome

- Any developer can run client-ui as **moflow** locally against the dev database.
- The dev/test database has moflow's loan limits and a seeded application for each hub variant.
- `docs/screenshots/redesign-baseline/` holds the current UI at 360px and 1280px, to compare against later.
- Three facts are recorded in this file (§5): the Supabase "Confirm email" setting, the open-case count, and whether workflow-role users can see cases.

## 2. Before you start

Read:
- `README.md` (repo root): the quickstart.
- `packages/tenant-config/index.ts`: why there's no default tenant, and how `VITE_TENANT_ID` works.
- `infra/supabase/seed/seed-test-users.sql` and `seed-test-applications.sql`.
- `infra/supabase/migrations/20260925120000_client_portal_loan_band.sql`: how the product limits were last changed. Copy its check queries, **not** its approach (a migration runs on every tenant).

## 3. Files

| Action | Path |
|---|---|
| Edit | `.env.example`: add `VITE_TENANT_ID=moflow` with a comment that it's a local-dev override only |
| New | `infra/supabase/seed/moflow-loan-product.sql`: the data update in §4.2 (run by hand against the moflow database; never a migration) |
| Edit | `infra/supabase/seed/seed-test-applications.sql`: add the hub variants in §4.3 |
| New | `docs/screenshots/redesign-baseline/*.png` |

## 4. Steps

### 4.1 Local environment

1. Copy `.env.example` to `.env` and fill in the Supabase dev values (existing process).
2. Add `VITE_TENANT_ID=moflow` to `client-ui/.env.local` and `admin-ui/.env.local`.
   **Until phase 1 adds the moflow tenant, this override makes both apps render `UnknownTenant`.** Leave it on `prdf` for this phase and switch to `moflow` at the start of phase 1.
3. Start the API (`cd backend-node && npm run start:dev`), then client-ui (port 5173) and admin-ui (port 5174).

### 4.2 moflow loan product data (BR-2, BR-3)

The UI reads the limits from the active `loan_products` row through `useActiveLoanProduct()`. The spec values are **data**. Write `infra/supabase/seed/moflow-loan-product.sql`:

```sql
-- moflow tenant only. Run against the moflow database by hand.
-- NOT a migration: migrations run on every tenant and would change PRDF's limits.
begin;

update public.loan_products
   set min_amount      = 100000,
       max_amount      = 2000000,
       min_term_months = 1,      -- unchanged; the term chips start at 6
       max_term_months = 60
 where is_active = true;          -- check the column name against the baseline before running

-- Sanity: no live application now falls outside the band.
select a.id, a.requested_amount, a.term_months
  from public.loan_applications a
  join public.loan_products p on p.id = a.loan_product_id
 where a.status <> 'Draft'
   and (a.requested_amount < p.min_amount or a.requested_amount > p.max_amount
        or a.term_months < p.min_term_months or a.term_months > p.max_term_months);

commit;
```

Check the `document_requirements` rows for the active product: there should be 10 types with `required_at_status = 'Submitted'` and `is_required = true`, and `allows_multiple = true` for bank statements and vendor quotations. If any are missing, add `insert … on conflict do nothing` statements to the same file.

Run the script on the **dev** database too, so local runs match moflow.

### 4.3 Seed data for every screen state

Add one client user and one application per state to `seed-test-applications.sql`, reusing the existing `seed_test_user()` helper. Name the users so testers can tell them apart:

| User email | Application state | Used to check |
|---|---|---|
| `client.none@moflow.test` | no application | hub empty state (phase 5) |
| `client.draft@moflow.test` | `Draft`; business chapter complete, money half done, 3 of 10 documents | resume and first-incomplete chapter (phase 4), draft hub (phase 5) |
| `client.submitted@moflow.test` | `Submitted` today | SLA line "by {dueAt}" |
| `client.info@moflow.test` | `InfoRequested` from `Screening`: one pending document request with `details`, one open client task, one rejected document | "What we need from you", Reply, Replace (phase 5) |
| `client.board@moflow.test` | `Approved` | board pause line |
| `client.overdue@moflow.test` | `Screening`, submitted 9 business days ago | overdue line |
| `client.multi@moflow.test` | two applications (one `Evaluation`, one `Draft`) | application switcher |
| `client.loan@moflow.test` | `InRepayment` with a loan | loan summary card |
| `client.rejected@moflow.test` | `Rejected` with a history note "Turnover below the fund minimum." | outcome card |

Each non-draft application needs matching `application_status_history` rows, because the 5-day clock is computed from history, not from `submitted_at`. Back-date `changed_at` with `now() - interval 'n days'`, and choose weekday dates.

### 4.4 Baseline screenshots

With `VITE_TENANT_ID=prdf`, capture these at 360px and 1280px: `/`, `/eligibility`, `/register`, `/apply` (each of the 5 steps), `/home`, `/status`, `/applications`, `/documents`, `/loans`. Save them as `docs/screenshots/redesign-baseline/<route>-<width>.png`.

## 5. Facts to record here before phase 1

| Fact | How to find it | Result |
|---|---|---|
| moflow Supabase "Confirm email" | Dashboard → Authentication → Providers → Email | _fill in_ (decides the phase 3 sign-up path) |
| Open (non-terminal) cases in production | `select count(*) from loan_applications where status not in ('Draft','Rejected','Closed')` | _fill in_ (admin plan, board SLA strategy) |
| Can a workflow-only user see an assigned case? | Sign in to admin-ui as `intakeclerk@prdf.test` with a case assigned | _fill in_ (admin plan prerequisite) |

## 6. Acceptance

- [ ] `.env.example` documents `VITE_TENANT_ID`.
- [ ] The moflow product reads 100 000 / 2 000 000 / 60 from `GET /api/loan-products/active` on dev.
- [ ] All 9 seeded users can sign in, and each sees the expected application status on the **current** UI.
- [ ] Baseline screenshots committed.
- [ ] §5 table filled in.

## 7. Out of scope

Production moflow provisioning: the backend `TENANTS` entry, Vercel domains and DNS. That's an ops checklist owned outside this plan. Note that `docs/outstanding-work.md` item A7 says production still runs in legacy single-tenant mode, which has to be fixed before moflow can go live.
