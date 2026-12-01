-- ===========================================================================
-- PRDF LMS — test loan applications (credit-model scenarios + redesign hub states)
-- ===========================================================================
-- Idempotent QA seed. Creates five client businesses (owned by the seeded
-- client@prdf.test portal user) and five loan applications spread across the
-- lifecycle, each mapped to a scenario from
-- PRDF_Credit_Model_With_Total_Client_Revenue.xlsx so QA can reproduce the
-- pricing breakdown on the Pricing tab.
--
-- Prereqs: run seed-test-users.sql first (needs client@prdf.test + the stage
-- owner test users) and the product config migration (needs "PRDF Standard").
--
-- SAFETY: TEST DATA ONLY. Deterministic UUIDs + on-conflict upserts, so
-- re-running converges. Do not run against production. Amounts/terms respect
-- the DB constraints (non-Draft: R250k–R5m, 1–60 months).
--
-- Scenario map (principal · risk grade · days financed -> term months used):
--   1. R250,000  · Low      · 90d  -> 3mo   (Purchase Order Funding — worked example, 15.5%)
--   2. R500,000  · Moderate · 180d -> 6mo   (Short-Term Contract Funding, 17%)
--   3. R750,000  · High     · 365d -> 12mo  (Short-Term Contract Funding, 19%)
--   4. R1,000,000· Worst    · 730d -> 24mo  (Short-Term Contract Funding, 21%)
--   5. R400,000  · Moderate · 90d  -> 3mo   (Purchase Order Funding, 17%)
-- On the Pricing tab, enter the principal, the risk grade, days financed, and
-- (optionally) days late = 30/60/90/120 to match the Excel late-payment table.
-- ===========================================================================

do $$
declare
  v_product_id uuid;
  v_client_user uuid := md5('prdf-test:client@prdf.test')::uuid;
begin
  select id into v_product_id from public.loan_products where name = 'PRDF Standard' limit 1;
  if v_product_id is null then
    raise exception 'PRDF Standard product not found — apply the product config migration first.';
  end if;

  -- Client businesses (deterministic ids so re-runs converge).
  insert into public.clients (id, user_id, business_name, registration_no, address, province, spatial_type, industry, gender, is_black_women_owned, is_hdp, cipc_registered)
  values
    (md5('prdf-test:app-client-1')::uuid, v_client_user, 'Thuli Manufacturing (Pty) Ltd', '2019/123456/07', '12 Industrial Rd, Johannesburg', 'Gauteng',      'City',     'Manufacturing',  'Female', true,  true,  true),
    (md5('prdf-test:app-client-2')::uuid, v_client_user, 'Sizwe Logistics CC',            '2016/654321/23', '5 Harbour Ave, Durban',          'KwaZulu-Natal','City',     'Logistics',      'Male',   false, true,  true),
    (md5('prdf-test:app-client-3')::uuid, v_client_user, 'Kagiso Agri Supplies',          '2020/222333/07', '88 Farm Rd, Polokwane',          'Limpopo',      'Rural',    'Agriculture',    'Male',   false, true,  true),
    (md5('prdf-test:app-client-4')::uuid, v_client_user, 'Naledi Construction Group',     '2015/999888/07', '3 Builders Park, Cape Town',     'Western Cape', 'City',     'Construction',   'Female', true,  true,  true),
    (md5('prdf-test:app-client-5')::uuid, v_client_user, 'Bongani Trading Enterprise',    '2021/111222/07', '17 Market St, Mbombela',         'Mpumalanga',   'Township', 'Wholesale',      'Male',   false, true,  true)
  on conflict (id) do update set
    business_name   = excluded.business_name,
    registration_no = excluded.registration_no,
    address         = excluded.address,
    province        = excluded.province,
    spatial_type    = excluded.spatial_type,
    industry        = excluded.industry,
    gender          = excluded.gender,
    is_black_women_owned = excluded.is_black_women_owned,
    is_hdp          = excluded.is_hdp,
    cipc_registered = excluded.cipc_registered,
    user_id         = excluded.user_id;

  -- Loan applications, one per scenario, spread across the lifecycle and
  -- assigned to the workflow role that owns that stage.
  insert into public.loan_applications
    (id, client_id, loan_product_id, requested_amount, term_months, purpose, status, submitted_at, assigned_to_user_id, created_at)
  values
    (md5('prdf-test:app-1')::uuid, md5('prdf-test:app-client-1')::uuid, v_product_id,  250000,  3,
     'Purchase Order Funding — supply of manufactured goods (Excel worked example: Low grade, 15.5%, 90 days).',
     'Submitted',   now() - interval '9 days',  md5('prdf-test:intakeclerk@prdf.test')::uuid,     now() - interval '9 days'),
    (md5('prdf-test:app-2')::uuid, md5('prdf-test:app-client-2')::uuid, v_product_id,  500000,  6,
     'Short-Term Contract Funding — logistics contract working capital (Moderate, 17%, 180 days).',
     'Screening',   now() - interval '7 days',  md5('prdf-test:programofficer@prdf.test')::uuid,  now() - interval '7 days'),
    (md5('prdf-test:app-3')::uuid, md5('prdf-test:app-client-3')::uuid, v_product_id,  750000, 12,
     'Short-Term Contract Funding — seasonal agri inputs (High, 19%, 365 days). Risk grade set at Due Diligence.',
     'DueDiligence',now() - interval '5 days',  md5('prdf-test:riskanalyst@prdf.test')::uuid,     now() - interval '5 days'),
    (md5('prdf-test:app-4')::uuid, md5('prdf-test:app-client-4')::uuid, v_product_id, 1000000, 24,
     'Short-Term Contract Funding — infrastructure sub-contract (Worst, 21%, 730 days).',
     'Evaluation',  now() - interval '3 days',  md5('prdf-test:reviewcommittee@prdf.test')::uuid, now() - interval '3 days'),
    (md5('prdf-test:app-5')::uuid, md5('prdf-test:app-client-5')::uuid, v_product_id,  400000,  3,
     'Purchase Order Funding — wholesale stock order (Moderate, 17%, 90 days).',
     'Approved',    now() - interval '2 days',  md5('prdf-test:board@prdf.test')::uuid,           now() - interval '2 days')
  on conflict (id) do update set
    client_id           = excluded.client_id,
    loan_product_id     = excluded.loan_product_id,
    requested_amount    = excluded.requested_amount,
    term_months         = excluded.term_months,
    purpose             = excluded.purpose,
    status              = excluded.status,
    submitted_at        = excluded.submitted_at,
    assigned_to_user_id = excluded.assigned_to_user_id;
end $$;

-- Verify.
select a.status,
       c.business_name,
       a.requested_amount,
       a.term_months,
       a.assigned_to_user_id
from public.loan_applications a
join public.clients c on c.id = a.client_id
where a.id in (
  md5('prdf-test:app-1')::uuid, md5('prdf-test:app-2')::uuid, md5('prdf-test:app-3')::uuid,
  md5('prdf-test:app-4')::uuid, md5('prdf-test:app-5')::uuid
)
order by a.requested_amount;

-- ===========================================================================
-- Client portal redesign — one application per hub state
-- ===========================================================================
-- docs/design/client-portal-plan/phase-0-setup.md §4.3. Owners are the
-- client.*@moflow.test users from seed-test-users.sql.
--
-- The 5-day clock is computed from application_status_history, not
-- submitted_at, so every non-draft row carries a history trail back-dated in
-- BUSINESS days (weekends skipped; public holidays ignored, so a seed run in a
-- holiday week can be one day off).
--
-- Amounts sit inside both the PRDF band (250k–1m, 1–36 mo) and the moflow band
-- (100k–2m, 1–60 mo), so this runs against either database.
--
-- Rows are insert-only (on conflict do nothing): re-running with "do update"
-- would push status changes through the transition trigger. To reset a state,
-- delete the application and re-run.
-- ===========================================================================

-- n business days before today, at 10:00 Johannesburg time.
create or replace function pg_temp.bdays_ago(n int) returns timestamptz
language plpgsql as $$
declare
  d date := (now() at time zone 'Africa/Johannesburg')::date;
  left_ int := n;
begin
  while left_ > 0 loop
    d := d - 1;
    if extract(isodow from d) < 6 then left_ := left_ - 1; end if;
  end loop;
  return (d + time '10:00') at time zone 'Africa/Johannesburg';
end $$;

do $$
declare
  v_product_id uuid;
  v_staff uuid := md5('prdf-test:intakeclerk@prdf.test')::uuid;
  u_draft uuid     := md5('prdf-test:client.draft@moflow.test')::uuid;
  u_submitted uuid := md5('prdf-test:client.submitted@moflow.test')::uuid;
  u_info uuid      := md5('prdf-test:client.info@moflow.test')::uuid;
  u_board uuid     := md5('prdf-test:client.board@moflow.test')::uuid;
  u_overdue uuid   := md5('prdf-test:client.overdue@moflow.test')::uuid;
  u_multi uuid     := md5('prdf-test:client.multi@moflow.test')::uuid;
  u_loan uuid      := md5('prdf-test:client.loan@moflow.test')::uuid;
  u_rejected uuid  := md5('prdf-test:client.rejected@moflow.test')::uuid;
begin
  select id into v_product_id from public.loan_products where is_active order by created_at limit 1;
  if v_product_id is null then
    raise exception 'No active loan product — apply the product config migration first.';
  end if;

  insert into public.clients (id, user_id, business_name, registration_no, address, province, spatial_type, industry, gender, is_black_women_owned, is_hdp, cipc_registered)
  values
    (md5('moflow-test:client-draft')::uuid,     u_draft,     'Dineo Bakery (Pty) Ltd',        '2021/310001/07', '4 Oven St, Soweto',           'Gauteng',       'Township', 'Food and beverage', 'Female', true, true, true),
    (md5('moflow-test:client-submitted')::uuid, u_submitted, 'Sipho Cleaning Services',       '2019/310002/07', '22 Long St, Cape Town',       'Western Cape',  'City',     'Services',          'Male',   false, true, true),
    (md5('moflow-test:client-info')::uuid,      u_info,      'Inga Textiles (Pty) Ltd',       '2018/310003/07', '9 Loom Rd, East London',      'Eastern Cape',  'City',     'Manufacturing',     'Female', true, true, true),
    (md5('moflow-test:client-board')::uuid,     u_board,     'Bontle Agri Co-op',             '2017/310004/07', '1 Farm Rd, Mahikeng',         'North West',    'Rural',    'Agriculture',       'Female', true, true, true),
    (md5('moflow-test:client-overdue')::uuid,   u_overdue,   'Olwethu Transport CC',          '2016/310005/23', '7 Depot Ave, Pietermaritzburg','KwaZulu-Natal','City',     'Logistics',         'Male',   false, true, true),
    (md5('moflow-test:client-multi')::uuid,     u_multi,     'Mpho Construction (Pty) Ltd',   '2015/310006/07', '15 Site Rd, Polokwane',       'Limpopo',       'City',     'Construction',      'Female', true, true, true),
    (md5('moflow-test:client-loan')::uuid,      u_loan,      'Lerato Print Studio',           '2020/310007/07', '3 Press Lane, Bloemfontein',  'Free State',    'City',     'Printing',          'Female', true, true, true),
    (md5('moflow-test:client-rejected')::uuid,  u_rejected,  'Refilwe Trading Enterprise',    '2022/310008/07', '11 Market St, Kimberley',     'Northern Cape', 'Township', 'Wholesale',         'Female', true, true, true)
  on conflict (id) do nothing;

  insert into public.loan_applications
    (id, client_id, loan_product_id, requested_amount, term_months, purpose, status, submitted_at, created_at,
     monthly_revenue, years_in_operation, number_of_employees, current_step, last_saved_at)
  values
    -- Draft: business chapter done, money half done (no bank yet), 3 of 10 documents.
    (md5('moflow-test:app-draft')::uuid,     md5('moflow-test:client-draft')::uuid,     v_product_id, 300000, 12,
     'Second oven and delivery bakkie.', 'Draft', null, now() - interval '2 days',
     85000, 4, 6, 2, now() - interval '2 days'),
    (md5('moflow-test:app-submitted')::uuid, md5('moflow-test:client-submitted')::uuid, v_product_id, 250000, 6,
     'Cleaning equipment for a new office-park contract.', 'Submitted', pg_temp.bdays_ago(0), pg_temp.bdays_ago(1),
     120000, 6, 14, 5, null),
    (md5('moflow-test:app-info')::uuid,      md5('moflow-test:client-info')::uuid,      v_product_id, 450000, 12,
     'Fabric stock for a school-uniform tender.', 'InfoRequested', pg_temp.bdays_ago(4), pg_temp.bdays_ago(5),
     210000, 7, 22, 5, null),
    (md5('moflow-test:app-board')::uuid,     md5('moflow-test:client-board')::uuid,     v_product_id, 600000, 24,
     'Irrigation for 12 hectares.', 'Approved', pg_temp.bdays_ago(6), pg_temp.bdays_ago(7),
     160000, 8, 30, 5, null),
    (md5('moflow-test:app-overdue')::uuid,   md5('moflow-test:client-overdue')::uuid,   v_product_id, 500000, 18,
     'Second truck for a retail distribution contract.', 'Screening', pg_temp.bdays_ago(9), pg_temp.bdays_ago(10),
     260000, 9, 11, 5, null),
    (md5('moflow-test:app-multi-1')::uuid,   md5('moflow-test:client-multi')::uuid,     v_product_id, 900000, 36,
     'Materials for a municipal clinic build.', 'Evaluation', pg_temp.bdays_ago(4), pg_temp.bdays_ago(5),
     400000, 10, 40, 5, null),
    (md5('moflow-test:app-multi-2')::uuid,   md5('moflow-test:client-multi')::uuid,     v_product_id, 350000, 12,
     'Plant hire for a road-repair sub-contract.', 'Draft', null, now() - interval '1 day',
     null, null, null, 1, now() - interval '1 day'),
    (md5('moflow-test:app-loan')::uuid,      md5('moflow-test:client-loan')::uuid,      v_product_id, 400000, 12,
     'Large-format printer.', 'InRepayment', pg_temp.bdays_ago(40), pg_temp.bdays_ago(41),
     140000, 5, 8, 5, null),
    (md5('moflow-test:app-rejected')::uuid,  md5('moflow-test:client-rejected')::uuid,  v_product_id, 250000, 6,
     'Stock for a new spaza branch.', 'Rejected', pg_temp.bdays_ago(8), pg_temp.bdays_ago(9),
     30000, 1, 2, 5, null)
  on conflict (id) do nothing;

  -- History trails. Deterministic ids so a re-run doesn't duplicate.
  insert into public.application_status_history (id, application_id, from_status, to_status, changed_by, changed_at, note)
  select md5('moflow-test:hist:' || h.app || ':' || h.seq)::uuid, md5('moflow-test:app-' || h.app)::uuid,
         h.from_status, h.to_status, coalesce(h.by_user, v_staff), pg_temp.bdays_ago(h.days_ago), h.note
    from (values
      ('submitted', 1, 'Draft', 'Submitted',       u_submitted, 0, null),
      ('info',      1, 'Draft', 'Submitted',       u_info,      4, null),
      ('info',      2, 'Submitted', 'Screening',   null,        3, null),
      ('info',      3, 'Screening', 'InfoRequested', null,      1, 'Please send your latest tax clearance pin letter.'),
      ('board',     1, 'Draft', 'Submitted',       u_board,     6, null),
      ('board',     2, 'Submitted', 'Screening',   null,        5, null),
      ('board',     3, 'Screening', 'DueDiligence', null,       4, null),
      ('board',     4, 'DueDiligence', 'Evaluation', null,      3, null),
      ('board',     5, 'Evaluation', 'Approved',   null,        1, null),
      ('overdue',   1, 'Draft', 'Submitted',       u_overdue,   9, null),
      ('overdue',   2, 'Submitted', 'Screening',   null,        7, null),
      ('multi-1',   1, 'Draft', 'Submitted',       u_multi,     4, null),
      ('multi-1',   2, 'Submitted', 'Screening',   null,        3, null),
      ('multi-1',   3, 'Screening', 'DueDiligence', null,       2, null),
      ('multi-1',   4, 'DueDiligence', 'Evaluation', null,      1, null),
      ('loan',      1, 'Draft', 'Submitted',       u_loan,     40, null),
      ('loan',      2, 'Submitted', 'Screening',   null,       39, null),
      ('loan',      3, 'Screening', 'DueDiligence', null,      37, null),
      ('loan',      4, 'DueDiligence', 'Evaluation', null,     35, null),
      ('loan',      5, 'Evaluation', 'Approved',   null,       33, null),
      ('loan',      6, 'Approved', 'Disbursed',    null,       25, null),
      ('loan',      7, 'Disbursed', 'InRepayment', null,       24, null),
      ('rejected',  1, 'Draft', 'Submitted',       u_rejected,  8, null),
      ('rejected',  2, 'Submitted', 'Screening',   null,        7, null),
      ('rejected',  3, 'Screening', 'Rejected',    null,        5, 'Turnover below the fund minimum.')
    ) as h(app, seq, from_status, to_status, by_user, days_ago, note)
  on conflict (id) do nothing;

  -- Documents. storage_path points nowhere: list views work, downloads 404.
  insert into public.loan_documents (id, application_id, doc_type, storage_path, status, verification_note, uploaded_by, uploaded_at)
  values
    (md5('moflow-test:doc:draft:1')::uuid, md5('moflow-test:app-draft')::uuid, 'IDDocument',           'seed/moflow/draft/id.pdf',           'Pending', null, u_draft, now() - interval '2 days'),
    (md5('moflow-test:doc:draft:2')::uuid, md5('moflow-test:app-draft')::uuid, 'ProofOfAddress',       'seed/moflow/draft/address.pdf',      'Pending', null, u_draft, now() - interval '2 days'),
    (md5('moflow-test:doc:draft:3')::uuid, md5('moflow-test:app-draft')::uuid, 'BusinessRegistration', 'seed/moflow/draft/cipc.pdf',         'Pending', null, u_draft, now() - interval '2 days'),
    (md5('moflow-test:doc:info:1')::uuid,  md5('moflow-test:app-info')::uuid,  'BankStatement',        'seed/moflow/info/bank-march.pdf',    'Rejected',
     'The statement is cut off on page 2. Please send the full 3 months.', u_info, pg_temp.bdays_ago(4))
  on conflict (id) do nothing;

  -- InfoRequested: one pending document request, one open client task, one note.
  -- Mirrors what ApplicationsService.createInfoRequestedFollowUp writes.
  insert into public.document_requests (id, application_id, doc_type, details, file_type, status, requested_by, requested_at)
  values (md5('moflow-test:docreq:info:1')::uuid, md5('moflow-test:app-info')::uuid, 'TaxClearance',
          'Your SARS tax compliance status pin letter, dated in the last 3 months.', 'pdf', 'Pending', v_staff, pg_temp.bdays_ago(1))
  on conflict (id) do nothing;

  insert into public.tasks (id, application_id, title, status, assigned_to, due_date)
  values (md5('moflow-test:task:info:1')::uuid, md5('moflow-test:app-info')::uuid,
          'Info requested from applicant: Please send your latest tax clearance pin letter.', 'Open', u_info,
          (pg_temp.bdays_ago(1))::date + 7)
  on conflict (id) do nothing;

  insert into public.notes (id, application_id, body, created_by, created_at)
  values (md5('moflow-test:note:info:1')::uuid, md5('moflow-test:app-info')::uuid,
          'Additional information has been requested. Please review tasks and provide requested documents/details. Note: Please send your latest tax clearance pin letter.',
          v_staff, pg_temp.bdays_ago(1))
  on conflict (id) do nothing;

  -- InRepayment: the loan behind the loan summary card.
  insert into public.loans (id, application_id, principal_amount, interest_rate, term_months, status, disbursed_at, outstanding_principal)
  values (md5('moflow-test:loan:1')::uuid, md5('moflow-test:app-loan')::uuid, 400000, 18.5, 12, 'InRepayment', pg_temp.bdays_ago(25), 400000)
  on conflict (id) do nothing;
end $$;

-- Verify: one row per hub state.
select u.email, a.status, a.requested_amount, a.term_months,
       (select count(*) from public.application_status_history h where h.application_id = a.id) as history_rows
  from auth.users u
  left join public.clients c on c.user_id = u.id
  left join public.loan_applications a on a.client_id = c.id
 where u.email like 'client.%@moflow.test'
 order by u.email, a.status;
