# moFlow Client Portal Redesign: Design Spec

**Status:** Approved for build · **Date:** 2026-12-01 · **Scope:** `client-ui` (applicant portal) only
**Visual reference:** [moFlow UI Brainstorm canvas](https://claude.ai/artifact/NUkYxEi2MX82Nhv9whWX3e), page "Client portal · Grove" (a click-through phone prototype, screens 1–8)

> **For the development agent.** This document is the source of truth for the client portal redesign. Build what it says. When the canvas and this document disagree, **this document wins.** Each screen section ends with acceptance criteria; a screen is done when all of them pass. Section 13 lists things that are *not* decided, so don't invent answers for them. Ask instead.

---

## 1. Context and goals

moFlow is a lending / funding platform cloned from the PRDF LMS. The client portal is being redesigned first. The admin console comes later.

**Confirmed decisions**

| Decision | Value |
|---|---|
| Product | Still a lending / funding product |
| Priority user | Applicants (business owners applying for funding) |
| Device | Most applicants are on phones, so design **mobile-first** and enhance for desktop |
| Theming | Keep per-lender (tenant) theming via `packages/tenant-config` |
| Default theme | **Grove** (forest green, sand, burnt orange; Plus Jakarta Sans) |

**Goals**

1. **UX:** one clear main action per screen, plain language, nothing asked twice, accessible by default.
2. **Theme:** calm neutral surfaces, with brand colour only for actions and current state, and status never shown by colour alone.
3. **Flow:** cut the journey from about 11 screens to 6 steps, replace Home/Applications/Status with one hub, and save progress as the applicant goes.

**Problems this fixes (current app)**

- Anton all-caps headings everywhere, and five font families loaded in `global.css`.
- One saturated blue (`#1E40AF`) on the sidebar, header, links and *every border*.
- The calculator uses sliders only, so you can't type an exact amount.
- The eligibility result is its own dead-end page (`/eligibility/result`, `/eligibility/not-eligible`).
- The 5-step wizard asks for the loan amount again after the calculator.
- `/home`, `/applications` and `/status` overlap.
- Status relies on red/green alone; labels are tiny uppercase; targets are small.

---

## 2. Business rules (binding)

| # | Rule | Where it's enforced |
|---|---|---|
| BR-1 | **Every required document must be uploaded before an application can be submitted.** Submit is disabled until the checklist is complete. | Client (disable Submit) **and** API (reject submission with missing required docs) |
| BR-2 | **Loan amount is R 100 000 minimum and R 2 000 000 maximum.** | `loan_products.minAmount` / `maxAmount` (data, not code) |
| BR-3 | **Maximum term is 60 months.** | `loan_products.maxTermMonths` (data, not code) |
| BR-4 | **One 5-business-day clock per application, from submission to payout** (the SLA). The clock **pauses while the case is in `InfoRequested`** (waiting on the applicant) **or `Approved`** (waiting for the weekly board sign-off), and resumes when the case leaves that status. | `packages/domain` SLA helper; used for the client "expected payout by" date and the admin overdue flag |
| BR-5 | The eligibility pre-check is **3 questions**, one per criteria section, with the full criteria one tap away. | Tenant config `eligibility` |
| BR-6 | The purpose description needs **at least 50 words** (existing rule). | `packages/domain/constraints.ts` → `LIMITS.purpose.minWords` |
| BR-7 | **Notifications are in-app only for v1** (no email or SMS). The hub bell shows an unread badge and a list; each item links to the relevant screen. Applicant events: a new request from the credit team, the application moves to a new phase, a decision (approved or declined), and payout. Copy must not promise emails or texts. | Existing `notifications.service.ts` / `client-core/useNotifications.ts`; feature flag `inAppNotifications` |

**Implementation notes**

- BR-2 and BR-3: amount/term bounds already come from the active `loan_products` row via `useActiveLoanProduct()` in `packages/client-core/useLoanProduct.ts`. Update the **data** (min amount 100 000, max amount 2 000 000, max term 60). Don't hard-code it. The UI reads `minAmount`, `maxAmount`, `minTermMonths` and `maxTermMonths` from the product.
- BR-1: required documents come from the loan product's required-document list. "Complete" means every required `doc_type` has at least one uploaded file that hasn't been rejected. `expectedCount` (for example 3 bank statements) stays **advisory**: warn, don't block (see the comment in `packages/domain/documents.ts`).
- BR-4: add `packages/domain/sla.ts`, shared by both apps and the API:
  - `businessDaysBetween(a, b)` and `addBusinessDays(date, n)`, which skip **Saturdays, Sundays and South African public holidays**. Don't count those days anywhere in the SLA: not in elapsed days, paused days or the due date.
  - Add `packages/domain/holidays.ts` with `isPublicHoliday(date)` for South Africa (Public Holidays Act 36 of 1994):
    - Fixed dates: New Year's Day (1 Jan), Human Rights Day (21 Mar), Freedom Day (27 Apr), Workers' Day (1 May), Youth Day (16 Jun), National Women's Day (9 Aug), Heritage Day (24 Sep), Day of Reconciliation (16 Dec), Christmas Day (25 Dec) and Day of Goodwill (26 Dec).
    - Easter-based: Good Friday and Family Day (Easter Monday), computed from the Easter date.
    - **When a public holiday falls on a Sunday, the following Monday is a public holiday.**
    - `ZA_ADDITIONAL_HOLIDAYS`: a dated list for once-off holidays the government declares (for example election days). Add new ones as a code change, and comment where they come from.
  - Unit-test the holiday calendar for at least 2026–2028, including a Sunday-to-Monday case.
  - `SLA_PAUSED_STATUSES = ['InfoRequested', 'Approved']`, exported so the rule lives in one place.
  - `slaClock(statusHistory, now)` returns `{ startedAt, elapsedBusinessDays, pausedBusinessDays, dueAt, state, pauseReason }`:
    - `startedAt` is the first transition into `Submitted`.
    - Time spent in any paused status doesn't count, and `dueAt = addBusinessDays(startedAt, 5 + pausedBusinessDays)`.
    - The clock stops at the first transition into `Disbursed`.
    - `state` is one of `running`, `paused` (currently in a paused status), `met` (disbursed on or before `dueAt`), `missed` (disbursed after `dueAt`), `overdue` (still open, not paused, and past `dueAt`), or `n/a` (Draft, Rejected).
    - `pauseReason` is `'client'` (`InfoRequested`), `'board'` (`Approved`) or `null`.
  - Compute it from `status_history`. Don't store a second source of truth.

---

## 3. Scope

**In scope:** public quote page, eligibility pre-check, registration, the application (3 chapters + review), the "My funding" hub, the documents page, the app shell/navigation, the Grove tenant theme, and wiring type/radius/density tokens.

**Out of scope (do not change):** admin-ui, backend data model (beyond the submit guard in BR-1), pricing/credit calculations, auth provider, the loans pages' content (restyle them with the new tokens, but keep their structure), email/SMS notifications (in-app only for v1, BR-7; auth emails such as password reset are unchanged).

---

## 4. Design tokens (Grove)

### 4.1 Tenant config values

Create **`packages/tenant-config/tenants/moflow.ts`** (default tenant), validated by the existing `tenantConfigSchema`. Keep `prdf.ts` untouched.

```ts
color: {
  brand: {
    50:  '#EEF4EF',
    100: '#E3ECE4',  // soft brand fills: selected chips, success panels
    200: '#C5D8C9',
    400: '#6E9A7A',
    600: '#2F6B47',
    800: '#1F5135',  // PRIMARY: buttons, links, active states, progress
    900: '#163B27',  // hover/pressed
  },
  brandOn: '#FFFFFF',
  surface: '#FFFFFF',
  status: {
    verified: { fg: '#1F5135', bg: '#E3ECE4', icon: 'check' },     // received / done
    pending:  { fg: '#9A3412', bg: '#FCE9DE', icon: 'clock' },     // waiting on applicant
    rejected: { fg: '#B42318', bg: '#FDECEA', icon: 'x-circle' },  // needs a new copy / declined
    missing:  { fg: '#5A6157', bg: '#EFEAE0', icon: 'upload' },    // not uploaded yet
  },
},
radius: {
  mobile:  { control: 12, card: 16, pill: 999 },
  desktop: { control: 10, card: 16, pill: 999 },
},
type: {
  sans: "'Plus Jakarta Sans', system-ui, sans-serif",
  headingFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
  weights: { regular: 400, medium: 600 },          // headings use 800 (see 4.3)
  scale: {
    mobile:  { caption: 13, body: 16, subheading: 18, heading: 22, title: 28 },
    desktop: { caption: 13, body: 16, subheading: 20, heading: 26, title: 34 },
  },
  lineHeight: { tight: 1.2, body: 1.5 },
},
density: {
  mobile:  { gapRow: 16, padControl: '0 14px', padCard: '16px', padSection: '20px 16px' },
  desktop: { gapRow: 20, padControl: '0 14px', padCard: '24px', padSection: '40px 48px' },
},
```

### 4.2 Non-tenant tokens (fixed for every lender)

Add these as CSS custom properties in `global.css`. Tenants can't override them.

| Token | Value | Use |
|---|---|---|
| `--ground` | `#F5F1EA` (tenant may override; add `ground` to the schema as optional) | Page background (sand) |
| `--ink` | `#1B2A21` | Body text |
| `--muted` | `#5A6157` | Secondary text (5.9:1 on ground) |
| `--line` | `#E3DCCF` | Card borders, dividers |
| `--line-strong` | `#CFC6B5` | Input borders |
| `--attention` | `#C2410C` / text-safe `#9A3412` | "Needs you" states, word counter below minimum |
| `--focus-ring` | `0 0 0 3px rgba(31,81,53,.35)` | Every focusable element |
| `--tap-min` | `44px` | Minimum interactive height/width |
| `--tap-primary` | `52px` (mobile) / `48px` (desktop) | Main-action buttons |

### 4.3 Wiring (required code change)

`client-ui/src/lib/applyTenantTheme.ts` only applies colour today. Extend it to set:

- `--brand-*` from `color.brand`, plus `--brand-on` and `--surface`.
- `--status-{verified|pending|rejected|missing}-{fg|bg}`.
- `--radius-control`, `--radius-card` and `--radius-pill` (mobile values by default, desktop values inside a `@media (min-width: 768px)` block). Write them into a `<style>` tag rather than per-property, so the media query works.
- `--font-sans`, `--font-heading`, `--fs-caption|body|subheading|heading|title` (per breakpoint), `--lh-tight`, `--lh-body`.
- `--gap-row`, `--pad-control`, `--pad-card`, `--pad-section` (per breakpoint).

**Typography clean-up:** remove the Anton, Geist, IBM Plex Mono and Source Sans 3 imports from `client-ui/src/styles/global.css`. Load **only** Plus Jakarta Sans (weights 400, 600, 700, 800). No text is uppercase except optional small eyebrow labels (12–13px, 700, letter-spacing .06em). Headings use weight 800, sentence case.

**Money:** always `font-variant-numeric: tabular-nums`, formatted `R 250 000` (space thousands separator, `en-ZA`), with cents only where precision matters (instalments: `R 45 520,84`). Use the existing `lib/format.ts`.

### 4.4 Contrast guard (new)

Add a schema refinement: `color.brand[800]` must have ≥ 4.5:1 contrast against `#FFFFFF`, and `brandOn` must have ≥ 4.5:1 against `brand[800]`. If a tenant config fails, the build fails.

---

## 5. Global UI rules

1. **Mobile-first.** Design at 360–430px wide. Breakpoint `768px` = tablet/desktop enhancements. Max content width 720px for forms, 1120px for the hub on desktop.
2. **One main action per screen.** Exactly one filled `brand-800` button per view. Secondary actions are outlined (1px `--line`, white fill) or text links.
3. **Sticky action footer on mobile** for flow screens (1–7): the main button sits in a footer pinned to the bottom (`position: sticky; bottom: 0`), with a ground background and a 1px top border, and respects `env(safe-area-inset-bottom)`.
4. **Touch targets** ≥ 44×44px everywhere; main buttons 52px tall on mobile.
5. **Inputs:** 48px tall, 16px font size (prevents iOS zoom), visible label *above* the field (never placeholder-only), helper text below in `--muted` 13px, error text below in `rejected.fg` with an icon. Use the correct `inputmode`/`autocomplete`/`type` (`tel`, `email`, `numeric`, `new-password`, `given-name`, `family-name`).
6. **Status presentation:** always **colour + icon + word**, using the four status tokens. Never red/green alone.
7. **Focus:** every interactive element shows `--focus-ring` on `:focus-visible`.
8. **Copy:** plain language, second person ("your business"), sentence case, no internal jargon (write "Sole proprietor", not "Sole Prop."). Expand acronyms on first use where space allows (CIPC, SARS, CSD).
9. **Motion:** respect `prefers-reduced-motion`. Chapter transitions use `motion.wizardTransition` from the tenant config.
10. **Loading/empty/error:** every data view has a skeleton (reuse `Skeletons.tsx`), an empty state (`EmptyState.tsx`) and an inline error with a retry action.
11. **Semantics:** real `<button>`, `<a href>`, `<label for>`, `<fieldset>/<legend>` for grouped choices, and `aria-pressed` on toggle chips. Live results (quote estimate, eligibility result) sit in an `aria-live="polite"` region.

---

## 6. Phase model (shared with admin later)

The UI talks in **5 phases**; the 11+ statuses stay in the data. Add to `packages/domain/status.ts`:

```ts
export type Phase = 'Apply' | 'Assess' | 'Decide' | 'Contract' | 'Repay'

export const PHASE_OF_STATUS: Record<ApplicationStatus, Phase> = {
  Draft: 'Apply', Submitted: 'Apply',
  Screening: 'Assess', DueDiligence: 'Assess', Evaluation: 'Assess', InfoRequested: 'Assess',
  Approved: 'Decide', BoardApproved: 'Decide',
  Contracting: 'Contract', Disbursed: 'Contract',
  InRepayment: 'Repay', Closed: 'Repay',
  Rejected: /* terminal: shown as an outcome, not a phase */ 'Decide',
}
```

Client-facing wording for the current status:

| Status | Phase label shown | Sentence under it |
|---|---|---|
| Draft | Apply | "Finish your application to submit it." |
| Submitted | Apply | "We've received your application and will start screening it." |
| Screening | Assess | "We're screening your documents." |
| DueDiligence | Assess | "We're checking your business details." |
| Evaluation | Assess | "We're assessing your application." |
| InfoRequested | Assess | "We need something from you. See below." (pending style) |
| Approved / BoardApproved | Decide | "Your application has been approved. We're preparing your offer." |
| Contracting | Contract | "Your contract is being prepared." |
| Disbursed | Contract | "Your funds have been paid out." |
| InRepayment | Repay | "Your loan is active." |
| Closed | Repay | "Your loan is fully repaid." |
| Rejected | (none) | Outcome card: "We can't fund this application." plus the reason if one is provided. (No contact link in v1.) |

Under the current phase, the hub shows one SLA line, driven by `slaClock().state` (BR-4):

| `state` | Line shown |
|---|---|
| `running` | "We aim to pay out within 5 business days of you submitting, so by {dueAt} if you're approved." |
| `overdue` | "This is taking longer than our 5-day target. We're on it, and we'll update you here." (no blame, no date, no contact link in v1) |
| `paused`, `pauseReason: 'client'` | "We're waiting for you. Our 5-day clock is paused until you reply." (pending style) |
| `paused`, `pauseReason: 'board'` | "Your application is with our board, which meets weekly. Our 5-day clock is paused until they sign off." (neutral style) |
| `met` / `missed` / `n/a` | Hide the line |

`{dueAt}` is formatted `DD/MM/YYYY`.

---

## 7. Information architecture and routes

### 7.1 Route map

| New route | Replaces | Auth | Screen |
|---|---|---|---|
| `/` | `/` (landing + slider calculator) | Public | 1 · Get a quote |
| `/check` | `/eligibility`, `/eligibility/result`, `/eligibility/not-eligible` | Public | 2 · Three quick questions (result shown inline) |
| `/register` | `/register` | Public | 3 · Save your quote |
| `/apply/business` | `/apply` step 1 | Client | 4 · Chapter 1 |
| `/apply/money` | `/apply` steps 2–3 | Client | 5 · Chapter 2 |
| `/apply/documents` | `/apply` step 4 | Client | 6 · Chapter 3 |
| `/apply/review` | `/apply` step 5 | Client | 7 · Review & submit |
| `/home` | `/home`, `/status`, `/applications` | Client | 8 · My funding hub |
| `/documents` | `/documents` | Client | Documents (all uploads) |
| `/loans`, `/loans/:id` | unchanged | Client | Restyle only |

Redirects (keep old links working): `/eligibility*` → `/check`, `/status` → `/home`, `/applications` → `/home`, `/applications/:id` → `/apply/review?id=:id` (read-only after submit), `/apply` → the first incomplete chapter, `/dashboard` → `/home`.

`/apply/*` routes keep the existing draft mechanism in `ApplyPage.tsx` (`draftId`, autosave, "one active draft"). The chapters are a **re-grouping of the existing wizard steps**, not a new data model.

### 7.2 Wizard → chapter mapping

Extend the tenant config's `wizard` with an optional `chapters` grouping (schema change). Keep the `steps` enum as it is:

```ts
wizard: {
  steps: ['businessProfile', 'financials', 'loanDetails', 'documents', 'review'],
  chapters: [
    { id: 'business',  label: 'Business',  steps: ['businessProfile'] },
    { id: 'money',     label: 'Money',     steps: ['financials', 'loanDetails'] },
    { id: 'documents', label: 'Documents', steps: ['documents'] },
  ],
  // 'review' is always the final screen, outside the chapters
  screensPerStep: 1,
  showStepCounter: true,
}
```

### 7.3 Navigation

- **Mobile (< 768px), signed in:** a bottom tab bar with 3 items: **My funding** (`/home`), **Documents** (`/documents`), **Loans** (`/loans`). Each has an icon plus a label, a 56px tall target, and `aria-current="page"` on the active item. **Hide the tab bar inside `/apply/*`.** The flow screens have their own header with Back/Close.
- **Desktop (≥ 768px), signed in:** a left sidebar with the same 3 items. (No "Help & contact" item in v1.) The sidebar is light (`ground` with brand-800 active text on a white pill) per Grove. Remove the blue header bar.
- **Public screens (1–3):** a minimal header with the logo on the left and "Sign in" on the right. No marketing nav inside the flow.
- **Notifications:** a bell icon button (aria-label "Notifications") in the hub header. It replaces the "▶ 🔔" button.

---

## 8. Screens

Shared flow header for screens 2–7: back chevron (44px, aria-label "Back to {previous}"), title, and on 4–6 a "Saved" indicator (check icon + "Saved", in brand-800, 13px) that reads "Saving…" while a save is in flight and "Couldn't save. Retrying" (pending style) on failure. Screens 4–6 also show a 3-segment progress bar (6px tall, done segments brand-800, others `--line`) and "Chapter N of 3 · {label}".

### Screen 1 · Get a quote (`/`)

**Purpose:** give an estimate in seconds; nothing is saved.

**Content (top to bottom)**
1. Header: logo, plus a "Sign in" link (→ `/login`).
2. H1 "How much funding does your business need?" and sub "Get an estimate in seconds. Nothing is saved until you choose to apply."
3. **Amount:** label "Amount". A large input (56px tall, 22px bold, 2px brand-800 border) with a fixed "R" prefix, `inputmode="numeric"`, and a thousands separator as you type. Below it, a range slider bound to the same value (step R 10 000). Helper: "From R {minAmount}. Type an exact amount, or drag to estimate."
4. **Term:** fieldset legend "Pay it back over". Chips in a 3-column grid generated from the product: 6, 12, 24, 36, 48, 60 months (filter to `minTermMonths…maxTermMonths`), labelled "6 mo". Single select with `aria-pressed`. Default 6.
5. **Estimate card** (`aria-live="polite"`): "Estimated first instalment" (22px bold, brand-800), "Total to pay back", "Interest rate" ("18.5% a year"). Footnote: "An estimate only. Your real offer follows a credit check." Values come from the existing calculator logic (`lib/loanCalc.ts` / `creditQuote.ts`; don't change the maths).
6. Sticky footer: main button **"Check if I qualify →"** (→ `/check`), with "3 questions · about a minute" under it.

**Behaviour:** amount and term persist through `CalculatorContext` (already in sessionStorage). Clamp on blur, not while typing. Below the minimum, show an inline error "The minimum is R 100 000" and disable the main button. Above the maximum, show "The maximum is R {maxAmount}" and disable it.

**Below the fold (desktop and mobile):** a short "How it works" block (the 6 steps of the journey in one line each) and a "What you'll need" list (document labels from the product). It must not compete with the main button. No extra "Apply now" CTAs.

**Acceptance**
- [ ] Typing "250000" shows "250 000"; the slider and the input stay in sync both ways.
- [ ] Term chips come from product limits; 60 is the largest.
- [ ] Below R 100 000 shows the inline error and disables the CTA.
- [ ] The estimate updates in under 100ms and is announced by screen readers.
- [ ] There is exactly one main button on the screen.

### Screen 2 · Three quick questions (`/check`)

**Purpose:** replace the long eligibility checklist and its two result pages with 3 yes/no questions and an inline result.

**Content**
1. Header: back (→ `/`) plus a quote summary pill "Quote: **R 250 000 · 6 months**".
2. H1 "Three quick questions" and sub "These are must-haves for this fund. Answer honestly, and we'll tell you straight away."
3. Three question cards (`<fieldset>`), one per tenant `eligibility` section, in this order: **ownership, compliance, impact**. Each card has a small section label, the question (17px bold), help text (14px muted), and a 2-column **Yes / No** toggle (48px, `aria-pressed`).
4. Link "See the full criteria". It opens a bottom sheet (mobile) or dialog (desktop) listing every `items[]` string per section, in plain sentence case.
5. **Result panel** (`aria-live`), shown once all 3 are answered:
   - All Yes: success panel (verified colours, check-circle icon) "You're likely to qualify" + "Save your quote to start the application. It saves as you go, so you can stop and come back any time."
   - Any No: pending-style panel "This fund can't help with that one" + "It's a requirement of the fund, not a judgement on your business." (No contact link in v1.)
6. Sticky footer: **"Save my quote & apply"** (→ `/register`). It's disabled until all 3 are answered with Yes.

**Tenant config change:** add `question` and `help` to `eligibilitySectionSchema`. moFlow defaults:

| Section | question | help |
|---|---|---|
| ownership | Is the business more than 50.1% owned by Black women? | And run by South African directors who live in South Africa. |
| compliance | Is the business registered with CIPC and SARS? | You need a valid tax clearance or tax pin, and no director under debt review. |
| impact | Will this funding create jobs or other local impact? | For example hiring, training, or involving a rural community. |

**Behaviour:** store the answers with the quote (sessionStorage key alongside the calculator) and send them with the draft once the account exists. The feature flag `eligibilitySelfCheck: false` skips this screen (`/` → `/register`).

**Acceptance**
- [ ] No separate result or not-eligible page exists; the old routes redirect to `/check`.
- [ ] Answering No on any question shows the inline "can't help" panel and disables the CTA.
- [ ] The full criteria are reachable in one tap and readable by screen readers.
- [ ] Question text comes from the tenant config (not hard-coded).

### Screen 3 · Save your quote (`/register`)

**Purpose:** account creation, framed as saving the quote.

**Content**
1. Header: back (→ `/check`) plus a verified-style pill "✓ Likely to qualify · R 250 000".
2. H1 "Save your quote" and sub "Create an account so your answers are kept. You'll see every update here, in the app."
3. Fields (existing `RegisterPage.tsx` ids): `firstName` + `lastName` (2 columns, stacked below 360px), `phoneNumber` (no helper text; **don't verify the number in v1**: no SMS code and no OTP step), `email`, `password` (with a Show/Hide toggle button, helper "At least 8 characters.").
4. Consent checkbox card (22px box, whole card clickable): "I agree that my information may be processed to assess my application, as set out in the privacy notice (POPIA)." It maps to the existing `popia_processing` consent key.
5. Sticky footer: **"Create account & start"** → creates the account, creates the draft with the quote + eligibility answers, then → `/apply/business`. Secondary link "I already have an account" → `/login?next=/apply/business`.

**Acceptance**
- [ ] After sign-up the draft already contains the amount and term; the applicant never types them again.
- [ ] Errors appear inline per field; the form never clears on error.
- [ ] Signing in from this screen with an existing draft resumes at its first incomplete chapter.

### Screen 4 · Chapter 1: Business (`/apply/business`)

**Content:** H1 "Tell us about your business". Fields, using the existing state from `ApplyPage.tsx`:

| Label (new copy) | Field id | Input | Notes |
|---|---|---|---|
| Business name | `businessName` | text | helper "As registered with CIPC" |
| CIPC registration number | `registrationNo` | text | placeholder `2019/123456/07` |
| Industry | `industry` | `SearchableSelect` | |
| Years in operation | `yearsInOperation` + `monthsInOperation` | two numeric inputs side by side, "Years" / "Months" | |
| Number of employees | `numberOfEmployees` | numeric | |
| Address | existing `AddressFields` | street, line 2 (optional), city, province, country | stacked on mobile |
| Where does the business operate? | `spatialType` | select | |
| *(section)* **Ownership** | | | H2, 18px/800 |
| Primary director's gender | `gender` | select | |
| South African ownership (%) | `saCitizenshipPercentage` | numeric, 0–100 | |
| Tick everything that applies | existing impact/ownership checkboxes | checkbox **cards** (52px rows, whole row clickable) | "More than 50.1% Black women owned", "Historically disadvantaged person (HDP)", "Owned by a person with a disability" |

Footer: **"Continue to Money →"**. Close (✕) in the header = "Save & exit" → `/home`.

### Screen 5 · Chapter 2: Money (`/apply/money`)

**Content:** H1 "The funding and your finances".
1. **Quote card** (read-only): "From your quote" / "**R 250 000 · 6 months**", with a "Change" link that opens the Screen 1 calculator as a bottom sheet (mobile) or dialog (desktop) and writes back to the draft. **Don't** re-ask amount/term as form fields.
2. Fields:

| Label | Field id | Input | Notes |
|---|---|---|---|
| What is the funding for? | `loanPurposeCategory` | select | **Fix the typo** in `LOAN_PURPOSES`: "Exquipment purchase" → "Equipment purchase". Use sentence case for all options. |
| How will you use it? | `purpose` | textarea, 5 rows | helper "Say what you'll buy, from whom, and how it earns money." Live counter "15 / 50 words": pending colour below 50, verified colour at or above 50. |
| Average monthly revenue | `monthlyRevenue` | numeric with "R" prefix | |
| Business bank | `bankName` | select | |
| SARS tax pin | `sarsTaxPin` | text | helper "Find it on SARS eFiling under Tax Compliance Status." |

Footer: **"Continue to Documents →"**.

### Screen 6 · Chapter 3: Documents (`/apply/documents`)

**Content**
1. H1 "Your documents". Sub: "**{done} of {total}** uploaded. You need all of them before you can submit. Each one saves as soon as it uploads."
2. **Which documents:** the required list is the loan product's `document_requirements` rows where `required_at_status = 'Submitted'` and `is_required = true` (the same source the submit trigger `enforce_required_documents` uses). Don't hard-code it. For the default product that's all 10 types below, **for every loan purpose**; nothing depends on the purpose, so there's no "because you chose…" message. `allows_multiple = true` (bank statements, vendor quotations) means the row accepts several files.
3. Checklist, one row per required `doc_type` (labels/hints from `packages/domain/documents.ts`; shorten labels for mobile as below). Each row has a status circle, label + sub-line, and an action button (44px):

| State | Circle | Sub-line | Button |
|---|---|---|---|
| missing | `missing` colours + upload icon | hint text | **Add** (filled brand) |
| uploading | spinner | progress % (`UploadProgressRow`) | Cancel |
| uploaded | brand-800 + check | file name(s); for `expectedCount`, "2 of 3 files" plus an advisory note | Replace (outlined) |
| rejected (after review) | `rejected` colours + x-circle | reason from staff | **Replace** (filled) |

Short mobile labels: ID document · Proof of address · Company registration (CIPC) · Tax clearance · Bank statements · Financial statements · Vendor quotations · CSD report · Purchase order · Trade reference. Use the full label from `documents.ts` in the sheet.

4. **Add** opens a bottom sheet with the full label + hint, a "Choose a file" button, and the line "PDF or Word document, up to 5 MB". Reuse `FileDropzone` on desktop.
   - Accepted types and the size limit come from `packages/domain/constraints.ts`: `ALLOWED_DOCUMENT_EXTENSIONS` (`.pdf`, `.doc`, `.docx`), `ALLOWED_DOCUMENT_MIME_TYPES`, `DOCUMENT_MAX_SIZE_BYTES` (5 MB) and `DOCUMENT_MAX_SIZE_LABEL`. Use `DOCUMENT_ACCEPT_ATTRIBUTE` for `accept`. Never hard-code these.
   - Check the size and type in the browser **before** uploading, and show an inline error naming the file ("bank-june.pdf is 7.2 MB. The limit is 5 MB."). The storage bucket's `file_size_limit` stays the authoritative check.
   - **No "Take a photo" option in v1:** images aren't an accepted type (see section 13).

Footer: **"Review my application →"** (always enabled; blocking happens on Review).

### Screen 7 · Review & submit (`/apply/review`)

**Content**
1. H1 "Check everything once".
2. Three summary cards (Business, Money, Documents), each with an H2 and an **Edit** link → that chapter. Show 3–4 key rows each; Documents shows "Uploaded {n} of {total}" and, if incomplete, "Still needed: {k} documents" in pending colour.
3. Fieldset "Your agreement" with 3 grouped consent checkboxes, mapped to the existing consent keys in `packages/domain/consent.ts`:
   - **Use of my information (POPIA)**: `popia_processing`, `popia_credit_check`, `popia_retention`. "Read all 3" opens the full text.
   - **Lender policies**: the 7 `policy_*` keys. "Read all 7".
   - **Declaration**: `terms_accurate_info`, `terms_accept`. "Read all 2".
   Ticking a group records **every** key in it (same audit records as today).
4. Footer, depending on state:
   - **Documents incomplete (BR-1):** a status message (pending colours) "Add the {k} missing documents to submit. Everything else is ready." The main button is **"Add missing documents"** (→ `/apply/documents`). Below it, a **disabled** "Submit application" button.
   - **Complete, consents not all ticked:** "Submit application" disabled, with helper "Tick all three to submit."
   - **Ready:** **"Submit application"** enabled → submit → `/home` with a toast "Application submitted. We aim to pay out by {dueAt} if you're approved."
   - **Other chapter errors:** list the incomplete chapter(s) as links above the button.

**Acceptance (screens 4–7)**
- [ ] Every field autosaves (existing debounced autosave); "Saved" reflects real save state.
- [ ] Closing mid-chapter and signing in later resumes at the same chapter with all values intact.
- [ ] Submit is impossible (UI **and** API) while any required document is missing (BR-1).
- [ ] The purpose counter enforces 50 words (BR-6) and blocks "Continue" on Money with an inline error.
- [ ] No field asks for the loan amount or term in the wizard.

### Screen 8 · My funding hub (`/home`)

**Purpose:** the one place that answers "where is my application, and what do you need from me?" It replaces `/home`, `/status` and `/applications`.

**Content (mobile)**
1. Header: logo, plus the notifications bell.
2. Greeting "Hi {firstName}" and an H1 from the status table (for example "We're assessing your application").
3. **Progress card:** purpose category + "R 250 000 · 6 mo", then a **vertical** 5-phase timeline (24px dots joined by a 2px line; done = filled brand with a check, current = brand ring, label bold with "· now", future = muted). Under the current phase, the status sentence + the 5-business-day line (section 6).
4. **"What we need from you"** card, shown only when something is outstanding:
   - Before submit (Draft): missing documents and incomplete chapters, each with an action.
   - After submit: **requests from the credit team** (`InfoRequested`, rejected documents), each with what is needed, the staff note, and a main action (Replace / Reply). Badge "{n} request(s)" in pending colours. Footer note: "Requests from the credit team show up here."
   - Nothing outstanding: hide the card.
5. **Your quote** (collapsible on mobile): first instalment, total, interest, rate, plus "This is an estimate. Your final offer follows the credit assessment."
6. **Latest:** the last 3 status-history events (label + `DD/MM/YYYY`), with a "See all" link.
7. Bottom tab bar (section 7.3).

**Variants**
- **No application yet:** an empty state with "Get a quote" → `/`.
- **Draft in progress:** H1 "Finish your application". The progress card shows the chapters complete (for example "2 of 3 chapters"), and the main button is "Continue application".
- **Multiple applications:** a horizontal switcher (chips) above the progress card. The newest active application is the default.
- **Loan active (Disbursed+):** the progress card is replaced by a loan summary (next payment, balance) linking to `/loans/:id`.
- **Rejected:** the outcome card from section 6.

**Desktop:** a two-column layout, with the progress and "What we need" on the left (2fr) and the quote and latest activity on the right (1fr). The timeline becomes a horizontal 5-segment bar.

**Acceptance**
- [ ] `/status` and `/applications` redirect here; no information exists only on the old pages.
- [ ] The phase and sentence match the status table in section 6 for every status.
- [ ] The SLA line follows the `slaClock().state` table in section 6: the due date skips weekends, adds the days spent in `InfoRequested`, and the line disappears after payout.
- [ ] The "What we need" card is hidden when nothing is outstanding.

### Documents page (`/documents`)

Same row component and states as Screen 6, grouped into "Needs your attention" (missing/rejected), then "Received". Outside a draft it's mainly for credit-team re-requests and viewing what's been sent.

---

## 9. Components

Build in `client-ui/src/components/shared` (promote to `packages/ui-kit` when admin-ui needs them):

| Component | Notes |
|---|---|
| `Button` | variants `primary` (one per view), `secondary` (outlined), `text`; sizes `md` (44) / `lg` (52 mobile, 48 desktop); `loading` state |
| `TextField`, `MoneyField`, `SelectField`, `TextArea` | label, helper, error, counter; wraps the existing `NumericInput`/`SearchableSelect`/`FieldError` |
| `ChoiceChips` | single-select chips with `aria-pressed` (term); evolve `ChipSelect.tsx` |
| `YesNo` | the 2-button toggle used on `/check` |
| `CheckboxCard` | full-row clickable checkbox (impact ticks, consents) |
| `StatusPill` | colour + icon + word, from the status tokens; replaces `StatusBadge.tsx` |
| `FlowHeader` | back/close, title, "Saved" indicator, chapter progress |
| `StickyFooter` | mobile-pinned action area with safe-area padding |
| `PhaseTimeline` | vertical (mobile) / horizontal (desktop) 5-phase progress |
| `DocumentRow` + `UploadSheet` | Screen 6 rows and the add-file bottom sheet |
| `BottomSheet` | mobile modal pattern (focus-trapped, Esc and swipe/✕ to close); a dialog on desktop |
| `TabBar` / `Sidebar` | signed-in navigation (section 7.3) |
| `QuoteCard` | read-only quote with "Change" |

Remove once replaced: `WizardProgress.tsx` (→ `FlowHeader`), `KPIStatCard.tsx` usage on the client home, `EligibilityResultPage.tsx`, `NotEligiblePage.tsx`, `StatusPage.tsx`, `ApplicationsPage.tsx` (keep the files until redirects ship, then delete).

---

## 10. Accessibility checklist (all screens)

- [ ] Text contrast ≥ 4.5:1 (large text ≥ 3:1); the token values above already pass on white and sand.
- [ ] All targets ≥ 44×44px; main buttons 52px on mobile.
- [ ] Every input has a visible `<label>`; errors are linked with `aria-describedby` and `aria-invalid`.
- [ ] Grouped choices use `<fieldset>` + `<legend>`; toggles use `aria-pressed`.
- [ ] Live regions for the quote estimate, eligibility result, save status and upload progress.
- [ ] Bottom sheets/dialogs trap focus, return focus on close, and close on Esc.
- [ ] Usable at 200% zoom and at 320px width with no horizontal scroll.
- [ ] `prefers-reduced-motion` disables slide transitions.
- [ ] Status never relies on colour alone.

---

## 11. Build order (suggested PR slices)

1. **Tokens & shell:** `moflow.ts` tenant config, schema additions (`ground`, `wizard.chapters`, eligibility `question`/`help`, contrast guard), `applyTenantTheme` wiring for type/radius/density, font clean-up, `Button`/fields/`StatusPill`, `TabBar`/`Sidebar`.
2. **Domain helpers:** `PHASE_OF_STATUS`, client status copy, `sla.ts` (`slaClock`), the submit guard for missing documents in `backend-node` (BR-1).
3. **Public flow:** Screen 1 (quote) → Screen 2 (`/check`) → Screen 3 (register carries the quote + answers into the draft). Redirect the old eligibility routes.
4. **Application:** chapter routes over the existing `ApplyPage` draft logic, Screens 4–7, `UploadSheet`, grouped consents, the review-state footer.
5. **Hub:** Screen 8 with all variants; redirect `/status` and `/applications`; restyle `/documents`.
6. **Polish:** restyle `/loans` with tokens, desktop layouts, an accessibility pass, delete the dead pages.

Each slice must leave the app working end-to-end; don't merge a slice that breaks submission.

---

## 12. QA scenarios

1. New visitor, phone, R 250 000 / 6 months → all Yes → register → completes 3 chapters with all documents → submits → lands on the hub showing "Apply · now", then the 5-day date.
2. The same applicant leaves halfway through Money, signs in on desktop the next day, resumes at Money with the data intact.
3. The applicant reaches Review with 3 of 10 documents → Submit disabled, "Add missing documents" shown; the API rejects a forced submit.
4. Enters R 90 000 → blocked with "The minimum is R 100 000".
5. Answers No on ownership → inline "can't help" panel; can't continue.
6. The credit team sets `InfoRequested` with a note → the hub shows "1 request" with the note and an action, and the SLA line says the clock is paused. After the applicant responds, the due date moves later by the business days it was paused.
7. A tenant switch (prdf vs moflow hostname) changes the colours, fonts, radius and eligibility questions with no code change.
8. Keyboard-only run of scenario 1 with VoiceOver/TalkBack spot checks.

---

## 13. Open items (don't guess; ask the product owner)

**Resolved (2026-12-01):**
- Max loan amount is R 2 000 000 (BR-2).
- Required documents come from `document_requirements` and don't depend on the loan purpose (Screen 6).
- The mobile number isn't verified in v1 (Screen 3).
- Weekends and SA public holidays don't count toward the 5 business days (BR-4).
- Uploads are capped at 5 MB, with the existing types (Screen 6).
- "Talk to someone" and "Help & contact" are left out of v1.

**Still open:**
1. **Photo uploads from a phone:** the system only accepts PDF, DOC and DOCX, but most applicants are on phones, where taking a photo of a document is the easiest way to upload one. Should v1 also accept JPG/PNG (adding them to `ALLOWED_DOCUMENT_*` and the bucket's `allowed_mime_types`) and offer a "Take a photo" option? Until someone decides, build without it.
2. **Contact route** (deferred): when "Talk to someone" comes back, decide on phone, WhatsApp or email per tenant.

---

## 14. References

- Canvas (design source): https://claude.ai/artifact/NUkYxEi2MX82Nhv9whWX3e. Page "Client portal · Grove", screens `Mobile-1-Quote` … `Mobile-8-Hub`, plus `Grove-Tokens`. Page "Brainstorm" has the before/after analysis.
- Tenant schema: `packages/tenant-config/schema.ts`; existing tenant: `packages/tenant-config/tenants/prdf.ts`
- Theme bootstrap: `client-ui/src/lib/applyTenantTheme.ts`, `client-ui/src/main.tsx`
- Wizard and draft logic: `client-ui/src/pages/ApplyPage.tsx`
- Documents: `packages/domain/documents.ts`; consents: `packages/domain/consent.ts`; statuses: `packages/domain/status.ts`; limits: `packages/domain/constraints.ts`
- Loan product bounds: `packages/client-core/useLoanProduct.ts`
- Prior UX review: `prdf_ui_ux_review.md` (repo root)
