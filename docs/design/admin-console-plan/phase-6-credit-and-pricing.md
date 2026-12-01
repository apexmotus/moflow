# Phase 6: Credit & pricing tab (A5)

**Goal:** one tab where the Risk Analyst grades the case and sees the quote update live. It merges `CasePricing.tsx` and `DueDiligenceDecision.tsx`, removes the "Calculate quote" button, and recalculates as the inputs change.
**Depends on:** phase 4.
**Spec:** A5, §6 (the DueDiligence row). Out of scope per spec: the credit maths in `packages/domain/pricing.ts`, which is unchanged.
**PR title:** `feat(admin): credit & pricing tab with live quote and grade toggles`

---

## 1. Outcome

- `?tab=credit` renders `CreditTab`: a **Loan terms** card and a **Quote** card, side by side at ≥ 1024px and stacked below.
- The four risk grades are large toggles, each showing **its calculated rate** from the server's pricing config.
- The quote recalculates **300ms after the last input change** (spec).
- "Save risk decision: {grade}" saves through the existing endpoint. Only a RiskAnalyst at DueDiligence can edit (plus Admin, matching today's backend); everyone else sees the tab read-only.

## 2. Why the server quote, not the browser

`packages/domain/pricing.ts` can price in the browser, but the browser has **no grade ladder**: `GET /api/pricing/public-config` deliberately returns only the cheapest and dearest margins (see the comment in `packages/client-core/usePricingConfig.ts`). The per-grade margins live in the `risk_grades` table behind `POST /api/pricing/quote`. So the live quote calls that existing endpoint, debounced, with TanStack Query caching each distinct input. No backend change.

## 3. Files

| Action | Path |
|---|---|
| New | `admin-ui/src/features/case/tabs/CreditTab.tsx` |
| New | `admin-ui/src/features/case/credit/{GradeToggles,LoanTermsCard,QuoteCard,useLiveQuote}.ts(x)` |
| Reuse | `requestPricingQuote`, `saveRiskGrade` and the `RISK_GRADES` / `monthsToDays` exports (move these two exports into `features/case/credit/gradeConstants.ts`) |
| Edit | `CasePage.tsx`: `credit` tab renders `CreditTab` |
| Delete | `features/applications/CasePricing.tsx`, `features/applications/DueDiligenceDecision.tsx` |
| New | `admin-ui/scripts/test-credit.mjs` |

## 4. Steps

### 4.1 Who can edit

```ts
const canEdit = app.status === 'DueDiligence' && !app.loanId &&
  (hasAnyRole(roles, ['RiskAnalyst']) || hasAnyRole(roles, ['Admin', 'SuperAdmin']))
```
The backend (`setRiskGrade()`) is looser: **any internal user** may save a grade at **any status** until a loan is booked, and the rate must be above 0 and at most 100. The UI is deliberately stricter, to match spec A5 ("Other roles see the tab read-only"). That's allowed, because the UI never offers something the server rejects (README §7). Admin keeps edit rights as the operational override. Once a loan exists (`loanId`), the server refuses, so show "Locked: the loan was booked at {grade}, {rate}% a year." (today's `hasBookedLoan` behaviour). The rate field is sent as `interestRatePct`. Copy the exact payload from `DueDiligenceDecision.tsx`'s save mutation.

### 4.2 Loan terms card

| Field | Control | Default | Validation |
|---|---|---|---|
| Principal (R) | `MoneyField` | `app.requestedAmount` | > 0 |
| Days financed | `TextField inputMode="numeric"` | `monthsToDays(app.termMonths)` | 1–3,650 |
| Risk grade | `GradeToggles`: 4 buttons (Low · Moderate · High · Worst) in a 2×2 grid on phone and 4-up on desktop, each 72px tall with `aria-pressed`; text: grade name (bold) and "{rate}% a year" | `app.riskGrade` or none | required to save |
| Interest rate override (% a year, optional) | `TextField inputMode="decimal"`, placeholder = the calculated rate of the selected grade | `app.interestRateOverride` | above 0 and up to 100 (existing rule) |
| Days late (optional) | `TextField inputMode="numeric"`, helper "For the late-payment scenario." | empty | ≥ 0 |

**The rate on each grade button:** four quote calls keyed `['grade-rate', g]`, each with `{ principal: 100000, daysFinanced: 365, riskGrade: g }`, reading `annualRatePct`. The rate doesn't depend on principal or days. `staleTime: 10 minutes`. While loading, show "…% a year". These rates come from the pricing config (prime plus the grade margin), so nothing is hard-coded.

**Ungraded banner** (`pending` style, shown when `app.riskGrade` is null): "**Not graded yet.** Set the risk grade before advancing to Evaluation." The server already enforces this (README §2.2).

### 4.3 Live quote (`useLiveQuote`)

```ts
export function useLiveQuote(input: { principal: number | null; days: number | null; grade: RiskGrade | null; override: number | null; daysLate: number | null }) {
  const debounced = useDebouncedValue(input, 300)
  const valid = debounced.principal! > 0 && debounced.days! > 0 && !!debounced.grade
  return useQuery({
    queryKey: ['live-quote', debounced],
    queryFn: () => requestPricingQuote(token, {
      principal: debounced.principal!, daysFinanced: debounced.days!, riskGrade: debounced.grade!,
      daysLate: debounced.daysLate ?? 0, ...(debounced.override ? { annualRatePct: debounced.override } : {}),
    }),
    enabled: valid,
    placeholderData: keepPreviousData,   // keep showing the last quote while the next loads
    staleTime: 60_000,
  })
}
```
`useDebouncedValue` is a 10-line hook in `packages/ui-kit/hooks/`.

### 4.4 Quote card (`aria-live="polite"`, `aria-busy` while fetching)

- **Hero:** "Client repays **{formatCurrency(totalDueToFunder + totalFees)}**", then the sub "over {days} days at {annualRatePct}% a year".
- **Rows** (a `<dl>`, tabular): Interest · Initiation fee · Management fee · **Total client revenue** (bold).
- `<details>` "Late-payment scenarios": a table of `latePaymentScenarios` (days late, penalty, total revenue).
- **Main button: "Save risk decision: {grade}"** (disabled without a grade, or when `!canEdit`). Note under it: "Saving records the grade, rate and quote on the case history. The client sees the final offer only after approval."
- **Save:** `saveRiskGrade(token, id, …)` with the same arguments `DueDiligenceDecision` passes today (grade plus `interestRatePct`, where null clears the override). On success: toast "Risk decision saved: {grade}.", invalidate `['app', id]`, and the Next step panel's `risk-graded` check turns on.
- **Errors:** a quote failure shows "Couldn't calculate. Check the inputs." with the last good quote dimmed. A save failure shows the API message inline.
- No "Calculate quote" button anywhere.

### 4.5 Read-only view

For everyone who can't edit: the same two cards with inputs replaced by values ("Risk grade: Moderate · 17.0% a year", "Override: none"), and the quote computed once from the saved values. No save button. Before grading: "Not graded yet." plus "The Risk analyst sets this at Due diligence."

## 5. Edge cases

| Case | Behaviour |
|---|---|
| Override set, then cleared | The quote goes back to the grade rate (the `annualRatePct` key is omitted) |
| Principal typed as 0 | No quote call; the card shows "Enter a principal" |
| Grade saved, then the case moves past DueDiligence | Read-only, with the saved values |
| A pricing config change between loads | The grade rates refresh after 10 minutes, or on reload |

## 6. Tests

`admin-ui/scripts/test-credit.mjs`:
- `canEdit` truth table: RiskAnalyst at DueDiligence without a loan is true; at Evaluation false; with a loan false; ProgramOfficer false; Admin at DueDiligence true.
- Building the quote input omits `annualRatePct` when the override is null, 0 or empty.
- The debounce hook (fake timers): 3 changes inside 300ms produce one emitted value.

Manual:
1. Ubuntu (RiskAnalyst, ungraded): the banner shows and the four buttons show rates. Choose Moderate: the quote appears without pressing anything. Change the principal: the quote updates about 0.3s after you stop typing. Save: the banner goes, and the Next step's "Risk grade saved" ticks.
2. Enter an override of 19.5: the hero uses 19.5%. Clear it: back to the grade rate.
3. Open as a ProgramOfficer: read-only.
4. Khanya (booked loan): locked message.
5. Phone: the cards stack and the grade grid is 2×2 with 72px buttons.

## 7. Acceptance (spec A5)

- [ ] Grade, rate and quote live in one tab; `DueDiligenceDecision` is merged and deleted.
- [ ] Each grade button shows its calculated rate from the config.
- [ ] The quote recalculates as inputs change (300ms), with no Calculate button.
- [ ] Late-payment scenarios are in a collapsible `<details>`.
- [ ] Every figure comes from the existing pricing engine (server quote endpoint); no maths in the UI.
