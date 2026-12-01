# Phase 3: Public flow (Screens 1–3: quote, three questions, save your quote)

**Goal:** a visitor gets an estimate, answers three yes/no questions with an inline result, creates an account, and lands in the application with the amount, term and answers already saved in their draft.
**Depends on:** phases 1 and 2.
**Spec:** Screens 1, 2 and 3; §5 global rules; §7.1 routes and redirects; §12 QA 1 (public half), 4, 5 and 7.
**PR title:** `feat(client): quote, three-question check and save-your-quote screens`

---

## 1. Outcome

| Route | Before | After |
|---|---|---|
| `/` | `LandingPage` (marketing sections plus the slider-only `LoanCalculator`) | `QuotePage` (Screen 1) |
| `/check` | n/a | `CheckPage` (Screen 2) |
| `/eligibility`, `/eligibility/result`, `/eligibility/not-eligible` | 3 pages | redirect to `/check` |
| `/register` | `RegisterPage` (then `/apply`) | Screen 3 (then `/apply/business`, or `/apply` until phase 4 merges) |
| `/login` | always goes to `/apply` | honours `?next=` |

New ui-kit components: `ChoiceChips`, `YesNo`, `CheckboxCard` and `QuoteCard` (`QuoteCard` is used in phase 4).

## 2. Before you start

- Phase 0 §5 says whether moflow requires email confirmation. That decides which branch of §4.6 runs in production. **Build both branches regardless.**
- Read `client-ui/src/contexts/CalculatorContext.tsx` (sessionStorage key `prdf_calc`), `components/shared/LoanCalculator.tsx` (product and pricing loading, `indicativeQuote`), `lib/creditQuote.ts`, `pages/EligibilityCheckPage.tsx`, `pages/RegisterPage.tsx` and `pages/LoginPage.tsx`.
- **Don't change any maths.** All figures come from `indicativeQuote(pricing, amount, termMonths)`.

## 3. Files

| Action | Path |
|---|---|
| New | `packages/ui-kit/components/ChoiceChips.tsx`, `YesNo.tsx`, `CheckboxCard.tsx`, `QuoteCard.tsx` |
| New | `client-ui/src/features/quote/QuoteForm.tsx` (amount, term, estimate; reused in phase 4's "Change" sheet) |
| New | `client-ui/src/features/quote/useQuote.ts` (product, pricing, validation, estimate) |
| New | `client-ui/src/pages/QuotePage.tsx`, `client-ui/src/pages/CheckPage.tsx` |
| New | `client-ui/src/features/eligibility/EligibilityChecklist.tsx` (today's checklist body, extracted for the Q1 fallback) |
| New | `client-ui/src/lib/pendingQuote.ts` |
| Edit | `client-ui/src/contexts/CalculatorContext.tsx`: add eligibility answers |
| Rewrite | `client-ui/src/pages/RegisterPage.tsx` (same field ids and validation) |
| Edit | `client-ui/src/pages/LoginPage.tsx`: `next` support |
| Edit | `client-ui/src/pages/ApplyPage.tsx`: consume the pending quote; keep eligibility in `draftState` (§4.7) |
| Edit | `client-ui/src/App.tsx`: routes and redirects |
| Delete (end of phase) | `LandingPage.tsx`, `EligibilityCheckPage.tsx`, `EligibilityResultPage.tsx`, `NotEligiblePage.tsx` and their CSS blocks in `global.css` |
| New | `client-ui/scripts/test-quote.mjs` |

`LoanCalculator.tsx` and `ChipSelect.tsx` stay until phase 6, because the old wizard step 3 still uses them until phase 4.

## 4. Steps

### 4.1 Quote state (`CalculatorContext.tsx`)

Keep the `prdf_calc` key and shape so people mid-journey keep their quote. Add a second key:

```ts
export type EligibilityAnswers = { ownership?: boolean; compliance?: boolean; impact?: boolean }
const ELIGIBILITY_KEY = 'prdf_eligibility'
// context value gains:
eligibility: EligibilityAnswers
setEligibility: (next: EligibilityAnswers) => void
```

Read and write it the same way as the calculator (try/catch around sessionStorage). Add `clearQuote()`, which removes both keys. It's called after the draft has been created (§4.6).

### 4.2 `useQuote()` (`features/quote/useQuote.ts`)

```ts
type QuoteValidation = { ok: true } | { ok: false; message: string }
export function useQuote(): {
  ready: boolean                       // product and pricing loaded
  product: LoanProduct | undefined
  amount: number | null; term: number
  setAmount(v: number | null): void; setTerm(m: number): void
  termOptions: number[]               // [6,12,24,36,48,60] filtered to product min..max
  validation: QuoteValidation
  estimate: IndicativeQuote | null    // null when invalid or not ready
}
```
- `termOptions = [6, 12, 24, 36, 48, 60].filter(m => m >= product.minTermMonths && m <= product.maxTermMonths)`. If the stored term isn't in the list, use the first option.
- Validation messages (spec Screen 1): below min, "The minimum is R {formatGroups(min)}"; above max, "The maximum is R {formatGroups(max)}"; empty, "Enter an amount".
- `estimate = indicativeQuote(pricing, amount, term)` only when valid. Memoise on `[amount, term, pricing]`. It's pure arithmetic, so the spec's "under 100ms" needs no debounce.
- First load with no stored amount: seed with `product.minAmount`, as `LoanCalculator` does today.
- **No clamping of typed values** (README §4; spec QA 4 wins over "clamp on blur").

### 4.3 Components

**`ChoiceChips`** (`.ui-chips`): `legend`, `options: { value: string; label: string }[]`, `value`, `onChange`, `columns?: 2 | 3`. Render a `<fieldset>` with a `<legend>` and `<button type="button" aria-pressed>` items, each at least 44px. The selected chip uses a brand-100 fill, brand-800 text and border, and a check icon. Arrow keys move focus between chips (roving tabindex is optional; Tab through each is acceptable).

**`YesNo`** (`.ui-yesno`): `name`, `value: boolean | undefined`, `onChange(boolean)`, `labelledBy` (the question id). Two 48px buttons in 2 columns with `aria-pressed`. "Yes" selected is brand-filled; "No" selected uses the `pending` tokens. Colour is never the only signal: the selected button also shows a check icon.

**`CheckboxCard`** (`.ui-checkbox-card`): a `<label>` wrapping a real `<input type="checkbox">` (22px) plus `title`, `description?` and `action?` (for example a "Read all 3" link rendered outside the label so clicking it doesn't toggle). The whole card is clickable, at least 52px tall, with the focus ring on the card when the input has `:focus-visible` (use `:has()` or a wrapper class).

**`QuoteCard`** (`.ui-quote-card`): `amount`, `termMonths`, `onChange?`, `eyebrow = 'From your quote'`. Shows "**R 250 000 · 6 months**" and a "Change" text button when `onChange` is given. Used in phase 4.

### 4.4 Screen 1: `QuotePage` (`/`)

Layout, top to bottom (max-width 720px, centred):

1. `PublicHeader`. Its right slot shows "Sign in" (to `/login`), or "My funding" (to `/home`) when `session` exists. `App.tsx` already passes `session` to the `/` element; keep that.
2. `<h1>`: "How much funding does your business need?" Sub: "Get an estimate in seconds. Nothing is saved until you choose to apply."
3. `QuoteForm` contents:
   - `MoneyField size="xl" label="Amount"`, with the helper "From R {min}. Type an exact amount, or drag to estimate." and the error from `validation`.
   - `<input type="range">` with `min = product.minAmount`, `max = product.maxAmount`, `step = 10000` (spec; the current calculator uses 50 000). Bind it to the same value. If the typed value is out of range, the slider shows the nearest end but doesn't overwrite the typed value. `aria-label="Amount slider"`, `aria-valuetext="R 250 000"`.
   - `ChoiceChips legend="Pay it back over" columns={3}` with labels "6 mo" and so on, default 6.
   - Estimate card, `<section aria-live="polite" aria-atomic="true">`:

     | Row | Value |
     |---|---|
     | Estimated first instalment | `estimate.monthlyInstalment`, 22px bold brand-800, `formatCurrency` with cents |
     | Total to pay back | `estimate.totalRepaymentExclFees`. This is what today's hero shows (capital plus interest; fees excluded on purpose, see the comment in `creditQuote.ts`). Flag the label in the PR: if the PO wants fees included, switch to `totalRepayable`. |
     | Interest rate | `From ${pricing.indicativeAnnualRatePct.toFixed(1)}% a year` (it's a floor, because the public quote uses the cheapest grade) |

     Footnote: "An estimate only. Your real offer follows a credit check."
     While invalid, show "—" in each row and keep the region mounted so screen readers don't lose it.
4. `StickyFooter`: `Button size="lg"` "Check if I qualify →", disabled while invalid, going to `/check`. Or straight to `/register` when `features.eligibilitySelfCheck === false`. Or, for a signed-in user, to `/apply`. The note under it reads "3 questions · about a minute" (hidden when the self-check is off).
5. Below the fold, separated by a 1px `--line` rule:
   - "How it works": an `<ol>` of 6 one-line steps: Get a quote · Answer 3 questions · Create your account · Tell us about your business · Add your documents · Track your application.
   - "What you'll need": a `<ul>` of document labels from `useDocumentRequirements(product.id)` filtered by `requiredForSubmission()` (phase 4 adds the helper; in this phase filter inline on `isRequired`).
   - No buttons in this section (spec: no extra "Apply now" CTAs).

Delete the old marketing sections (`#about`, `#eligibility`, `#how-it-works`) with `LandingPage.tsx`.

### 4.5 Screen 2: `CheckPage` (`/check`)

1. Header: back chevron (44px, `aria-label="Back to your quote"`, to `/`) and a pill "Quote: **R 250 000 · 6 months**", read from the context. With no quote in context, redirect to `/`.
2. `<h1>` "Three quick questions". Sub: "These are must-haves for this fund. Answer honestly, and we'll tell you straight away."
3. For `key` of `['ownership', 'compliance', 'impact']` (this exact order):
   ```tsx
   <fieldset className="ui-question-card" aria-describedby={`${key}-help`}>
     <legend><span className="ui-eyebrow">{section.label}</span><span id={`${key}-q`} className="ui-question">{section.question}</span></legend>
     <p id={`${key}-help`} className="ui-help">{section.help}</p>
     <YesNo name={key} labelledBy={`${key}-q`} value={answers[key]} onChange={(v) => setEligibility({ ...answers, [key]: v })} />
   </fieldset>
   ```
   Question text is 17px bold and help text 14px `--muted` (spec).
4. "See the full criteria" (a text button) opens a `BottomSheet` titled "Full criteria". Each section gets an `<h3>` with its label and a `<ul>` of `items`.
5. Result panel `<div aria-live="polite">`, rendered once all 3 are answered:
   - All yes: `verified` tokens, check-circle icon, **"You're likely to qualify"**, then "Save your quote to start the application. It saves as you go, so you can stop and come back any time."
   - Any no: `pending` tokens, **"This fund can't help with that one"**, then "It's a requirement of the fund, not a judgement on your business."
6. `StickyFooter`: "Save my quote & apply" goes to `/register`. It's **disabled until all 3 are answered yes**. A signed-in user goes to `/apply` instead.

**Q1 fallback** (a tenant without `question` on any section, so prdf and kgolo today): render `EligibilityChecklist`, which is today's checkbox list moved out of `EligibilityCheckPage.tsx` unchanged. Treat "every item ticked" as all yes. The same result panel and footer apply. Store the answers as `{ ownership: allTicked(section), … }`.

### 4.6 Screen 3: `RegisterPage` (`/register`)

Keep the field ids, `validateRegistration`, `attributeSignUpError` and `focusFirstInvalidField`. Change the layout and the submit flow.

1. Header: back (to `/check`, or to `/` when the self-check is off) plus a `StatusPill tone="verified"` reading "Likely to qualify · R 250 000". Hide the pill if the answers aren't all yes (direct visits).
2. `<h1>` "Save your quote". Sub: "Create an account so your answers are kept. You'll see every update here, in the app."
3. Fields in order:
   - `firstName` and `lastName` in 2 columns, stacking below 360px. Use `autoComplete` `given-name` and `family-name`.
   - `phoneNumber`: `type="tel"`, `autoComplete="tel"`, no helper text.
   - `email`: `type="email"`, `autoComplete="email"`.
   - `password`: `autoComplete="new-password"`, helper "At least 8 characters.", plus a Show/Hide toggle (a `Button variant="text"` with `aria-pressed` and `aria-controls`).
4. `CheckboxCard`: "I agree that my information may be processed to assess my application, as set out in the privacy notice (POPIA)." It's required. Without it the submit shows an inline error on the card.
5. `StickyFooter`: "Create account & start" (`loading` while working), plus a text link "I already have an account" to `/login?next=/apply/business`.

**Submit flow:**
```ts
const { data, error } = await supabase.auth.signUp({ email, password, options: { data: {…unchanged} } })
if (error) { /* existing attribution, unchanged */ return }
const pending = { amount, term, eligibility, consentAt: new Date().toISOString() }
if (data.session) {
  await createDraftFromQuote(data.session.access_token, pending) // see below
  clearQuote()
  navigate('/apply/business')               // '/apply' until phase 4 merges
} else {
  savePendingQuote(pending)                 // localStorage, see pendingQuote.ts
  setCheckEmail(true)                       // swap the form for "Check your email to confirm your account."
}
```

`createDraftFromQuote(token, pending)` in `lib/pendingQuote.ts`:
1. `applicationsUseCases.saveDraft(null, { requestedAmount: amount, termMonths: term, purpose: '', currentStep: 1, draftState: { step1: null, step2: null, step3: { requestedAmount: amount, termMonths: term, purpose: '', loanPurposeCategory: '' }, currentStep: 1, eligibility } })`. Drafts accept blank fields (`AllowBlank` in the API).
2. `applicationsUseCases.recordConsent(draftId, { version: CONSENT_VERSION, items: [{ key: 'popia_processing', section: 'POPIA', prompt: <the item's prompt from CONSENT_ITEMS>, answer: true }] })`. This appends a consent row. The full set is recorded again at submit (phase 4), as today.
3. If a draft already exists (`getMyDraft()` returns one, because of the one-active-draft rule), **don't create a second one**. Update the existing draft's amount, term and eligibility instead.

`lib/pendingQuote.ts`:
```ts
const KEY = 'moflow_pending_quote'
export type PendingQuote = { amount: number; term: number; eligibility: EligibilityAnswers; consentAt: string; savedAt: string }
export function savePendingQuote(q: Omit<PendingQuote, 'savedAt'>): void   // localStorage, try/catch
export function takePendingQuote(maxAgeDays = 7): PendingQuote | null      // read + remove; drop if older than maxAgeDays
export async function createDraftFromQuote(token: string, q: Omit<PendingQuote, 'savedAt'>): Promise<string>
```
localStorage is used (not sessionStorage) because the confirmation email link usually opens a new tab.

### 4.7 Consuming the pending quote, and keeping the eligibility answers

In `ApplyPage.tsx` `init()` (moved into `useApplicationDraft` in phase 4):
- Before hydrating, `const pending = takePendingQuote()`. If it exists and the user has no draft, call `createDraftFromQuote(session.access_token, pending)`, then continue hydrating that id. If they already have a draft, apply only the amount, term and eligibility, and only when the draft's own amount is empty.
- **Critical:** `buildDraftPayload()` writes the **whole** `draftState` on every autosave (`{ step1, step2, step3, currentStep }`), which would erase `eligibility` on the first save. Add `eligibility` to `WizardFormState` (optional), hydrate it from `ds.eligibility`, and include it in `buildDraftPayload`'s `draftState`. Test it: create a draft through Screen 3, type one field, wait for the autosave, then check `GET /api/applications/draft` still has `draftState.eligibility`.

### 4.8 `LoginPage` `next`

```ts
function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return '/apply'
  return raw
}
```
After a successful sign-in, `navigate(safeNext(params.get('next')), { replace: true })`. Restyle `LoginPage` with `PublicHeader`, `TextField`, `Button` and the "Forgot password" link (unchanged).

### 4.9 Routes (`App.tsx`)

```tsx
<Route path="/" element={<QuotePage session={session} />} />
<Route path="/check" element={<CheckPage session={session} />} />
<Route path="/eligibility/*" element={<Navigate to="/check" replace />} />
<Route path="/eligibility" element={<Navigate to="/check" replace />} />
```
Wrap the public routes in the existing `CalculatorProvider` (it's already at the App level; confirm).

## 5. Edge cases

| Case | Behaviour |
|---|---|
| Product or pricing still loading | The form shows a skeleton (`Skeletons.tsx`). The CTA is disabled. |
| Product fails to load | Inline error "We couldn't load the loan details." with a Retry button (refetch). The CTA stays disabled. |
| Amount typed as "250 000,50" | `MoneyField` keeps digits only, so whole rands. Show `250 000`. |
| Amount pasted as "R2,000,000" | Digits only, so `2000000`, which is valid at the maximum |
| Visitor opens `/check` directly with no quote | Redirect to `/` |
| Visitor opens `/register` without answering | Allowed (direct link). No eligibility pill; the draft is created without `eligibility`. |
| Sign-up error "User already registered" | The existing attribution puts it on the email field. Add the hint "Sign in instead" linking to `/login?next=/apply/business`. |
| Sign-in through `?next=` with an existing draft | Phase 4's `/apply/*` routing sends them to the first incomplete chapter (QA, Screen 3 acceptance 3) |
| `eligibilitySelfCheck: false` | `/check` itself redirects to `/register`. The Screen 1 CTA goes to `/register`. |
| Pending quote older than 7 days | Discarded. The user sees an empty draft started from the product minimum. |

## 6. Tests

`client-ui/scripts/test-quote.mjs` (esbuild-bundled):
- `formatGroups('250000') === '250 000'`, `formatGroups('2000000') === '2 000 000'`, `formatGroups('') === ''`.
- `caretAfterDigits('250 000', 4) === 5` (after "250 0").
- Term filtering: product 1–60 gives `[6, 12, 24, 36, 48, 60]`; product 1–36 gives `[6, 12, 24, 36]`.
- Validation: 90 000 with min 100 000 gives `{ ok: false, message: 'The minimum is R 100 000' }`; 2 000 001 gives the maximum message; 250 000 is ok.
- `safeNext`: `'/apply/business'` passes through. `'//evil.com'`, `'https://evil.com'`, `'/\\evil'` and `null` all return `'/apply'`.
- `takePendingQuote` with a stub `localStorage`: returns the value once and then null; drops anything older than 7 days.

Manual script (moflow, 375px and 1280px):
1. **QA 4:** type `90000`. The error reads "The minimum is R 100 000" and the CTA is disabled. Type `250000`: the field shows "250 000", the slider moves, and the estimate updates. VoiceOver announces the new instalment.
2. Drag the slider: the field follows in steps of R 10 000.
3. Term chips: 6 is selected by default and 60 is the largest. Choosing 12 updates the estimate.
4. "Check if I qualify" goes to `/check`, and the pill shows the quote.
5. **QA 5:** answer No on ownership. The pending panel appears and the CTA is disabled. Change it to Yes and answer all Yes: the success panel appears and the CTA is enabled.
6. "See the full criteria" opens a sheet; Esc closes it and focus returns to the link.
7. Register with a new email:
   - With confirmation off: you land in the application, and `GET /api/applications/draft` has the amount, term and `draftState.eligibility`.
   - With confirmation on: you see "Check your email". Confirm in a new tab and sign in, and the draft exists with the quote.
8. Type in the business name, wait 2 seconds and reload. `draftState.eligibility` is still there (§4.7).
9. `/eligibility`, `/eligibility/result` and `/eligibility/not-eligible` all land on `/check`.
10. **QA 7:** with `VITE_TENANT_ID=prdf`, `/check` shows the checklist fallback (Q1) in PRDF colours.
11. Keyboard only: complete steps 1–7 without a mouse (part of QA 8).

## 7. Acceptance (spec Screens 1–3)

- [ ] Typing "250000" shows "250 000", and the slider and input stay in sync both ways.
- [ ] Term chips come from the product limits; 60 is the largest.
- [ ] Below R 100 000 shows the inline error and disables the CTA.
- [ ] The estimate updates instantly and is announced by screen readers.
- [ ] Exactly one main (filled) button per screen.
- [ ] No separate result or not-eligible page; the old routes redirect to `/check`.
- [ ] Any No shows the inline panel and disables the CTA.
- [ ] The full criteria are one tap away and readable by screen readers.
- [ ] Question text comes from the tenant config.
- [ ] After sign-up the draft contains the amount and term; the applicant never types them again.
- [ ] Errors appear inline per field; the form never clears on error.
- [ ] Signing in from Screen 3 with an existing draft resumes it (the chapter-level check is completed in phase 4).

## 8. Rollback

Revert the PR. Drafts created through the new path are ordinary drafts with one extra `draftState` key, which the old wizard ignores.

## 9. Out of scope

Chapter routes (phase 4). The `/home` behaviour after sign-up stays as it is until phase 5.
