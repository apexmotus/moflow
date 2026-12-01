-- ===========================================================================
-- moFlow loan product limits (client portal redesign spec BR-2, BR-3)
-- ===========================================================================
-- moflow tenant only. Run by hand against the moflow database (and the dev
-- database, so local runs match):
--   psql "<connection string>" -f infra/supabase/seed/moflow-loan-product.sql
--
-- NOT a migration: migrations run on every tenant's database and would change
-- PRDF's limits. The UI reads these values from the active loan_products row
-- through useActiveLoanProduct(), so the spec's band is data, not code.
--
-- The 20260724120000 migration dropped the old hard-coded CHECK constraints,
-- and validate_loan_application_against_product() reads min/max from this row,
-- so nothing else needs changing for the 100k floor.
-- ===========================================================================

begin;

update public.loan_products
   set min_amount      = 100000,
       max_amount      = 2000000,
       min_term_months = 1,      -- unchanged; the term chips start at 6
       max_term_months = 60
 where is_active = true;

-- Every required document type the spec expects at submission. There is no
-- unique constraint on (product, status, type), so dedupe with not exists.
insert into public.document_requirements (loan_product_id, required_at_status, doc_type, is_required, allows_multiple)
select p.id, 'Submitted', v.doc_type, true, v.allows_multiple
  from public.loan_products p
 cross join (values
   ('IDDocument', false), ('ProofOfAddress', false), ('BusinessRegistration', false),
   ('TaxClearance', false), ('BankStatement', true), ('Financials', false),
   ('VendorQuotation', true), ('RfqSupplierSpec', false), ('PurchaseOrder', false),
   ('TradeReference', false)
 ) as v(doc_type, allows_multiple)
 where p.is_active = true
   and not exists (
     select 1 from public.document_requirements r
      where r.loan_product_id = p.id and r.required_at_status = 'Submitted' and r.doc_type = v.doc_type
   );

commit;

-- Check: the active product, and the required-document count (expect 10).
select p.name, p.min_amount, p.max_amount, p.min_term_months, p.max_term_months,
       (select count(*) from public.document_requirements r
         where r.loan_product_id = p.id and r.required_at_status = 'Submitted' and r.is_required) as required_docs
  from public.loan_products p
 where p.is_active = true;

-- Check: no live application now falls outside the band. Any row returned will
-- fail the product-limits trigger on its next update; re-quote it deliberately.
select a.id, a.status, a.requested_amount, a.term_months
  from public.loan_applications a
  join public.loan_products p on p.id = a.loan_product_id
 where a.status <> 'Draft'
   and (a.requested_amount < p.min_amount or a.requested_amount > p.max_amount
        or a.term_months < p.min_term_months or a.term_months > p.max_term_months);
