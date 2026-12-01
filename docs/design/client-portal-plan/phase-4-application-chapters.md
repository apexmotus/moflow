# Phase 4: Application chapters (Screens 4–7)

**Goal:** replace the 5-step wizard at `/apply` with three chapter routes and a review route, on top of the **existing** draft logic. No data-model change: drafts saved by the old wizard resume in the new one, and the other way round.
**Depends on:** phases 1–3.
**Spec:** Screens 4–7, §7.1–7.2 (routes, chapter mapping), BR-1, BR-6, §10.
**Shipped as a stack of two PRs:**
- **4a** `refactor(apply): extract useApplicationDraft and ApplyLayout (no behaviour change)`
- **4b** `feat(apply): chapter routes, save indicator, documents checklist, review & submit`

---

## 1. Outcome

| Route | Screen | Replaces |
|---|---|---|
| `/apply` | redirects to the first incomplete chapter | the wizard |
| `/apply/business` | 4 · Chapter 1 | step 1 (plus three step 2 fields) |
| `/apply/money` | 5 · Chapter 2 | steps 2–3 (minus the amount and term inputs) |
| `/apply/documents` | 6 · Chapter 3 | step 4 |
| `/apply/review` | 7 · Review & submit | step 5 and `ConsentModal` |
| `/applications/:id` | redirects to `/apply/review?id=:id` (read-only) | `ApplicationReviewPage` |

`WizardProgress.tsx`, `ConsentModal.tsx` (client) and `ApplicationReviewPage.tsx` are no longer used once 4b merges. Delete them in phase 6.

## 2. Before you start

- Read all of `client-ui/src/pages/ApplyPage.tsx`. In particular:
  - `saveProgress` and `saveChain`: saves are serialised so rapid autosaves never race the one-active-draft unique index.
  - `scheduleAutosave` (about 1.4s debounce), `ensureDraft`, `handleUploadDoc`, `handleRemoveDoc`, `handleViewDoc`, `discardDraft`, `handleFinalSubmit`.
  - `init()` hydration from `draftState`.
- Read `features/applications/validation.ts` (`step1Schema`, `step2Schema`, `buildStep3Schema`), `features/applications/reviewModel.ts`, `components/shared/ApplicationReview.tsx`, `packages/domain/consent.ts` and `packages/domain/documents.ts`.
- **Q3 and Q4 need answers before 4b merges** (defaults in the README).

## 3. PR 4a: extraction with no behaviour change

### 3.1 Files

| Action | Path |
|---|---|
| New | `client-ui/src/features/applications/useApplicationDraft.ts` |
| New | `client-ui/src/features/applications/ApplyLayout.tsx` |
| Edit | `client-ui/src/pages/ApplyPage.tsx`: becomes a thin component that calls the hook and renders `Step1`–`Step5` exactly as before |

### 3.2 The hook contract

Move these **unchanged** into `useApplicationDraft(session)`: the reducer, `init()` (including phase 3's pending-quote handling), `buildDraftPayload`, `saveProgress`, `saveChain`, `scheduleAutosave`, `ensureDraft`, the upload, remove and view handlers, `discardDraft` and `handleFinalSubmit`. It returns:

```ts
export type DraftApi = {
  hydrating: boolean
  draftId: string | null
  state: { currentStep: number; data: WizardFormState }      // as today
  dispatch: React.Dispatch<WizardAction>
  documents: ApplicationDocument[]; requiredDocTypes: string[]; uploads: UploadProgress[]
  scheduleAutosave(stepNum: 1 | 2 | 3, snapshot: Step1Data | Step2Data | Step3Data): void
  saveNow(): Promise<string | null>                           // flushes the debounce, awaits the chain
  uploadDoc(docType: string, file: File, opts?: { documentRequestId?: string }): Promise<void>
  removeDoc(doc: ApplicationDocument): Promise<void>
  viewDoc(doc: ApplicationDocument): Promise<void>
  discardDraft(): Promise<void>
  submit(consent: ConsentPayload): Promise<{ ok: true; appId: string } | { ok: false; error: string; fieldErrors: FieldErrorItem[] }>
}
```

`submit` no longer navigates. The caller does, which lets phase 4b navigate to `/home` with a toast.

### 3.3 Acceptance for 4a

The old wizard works identically. Re-test:
- (a) Type quickly across fields on step 1, then reload: no duplicate draft, and the values persist.
- (b) Upload during an in-flight save.
- (c) Resume at the same step.
- (d) Discard the draft.
- (e) Submit.
- (f) Disconnect the network mid-save: the console warning appears as before.

## 4. PR 4b: chapters

### 4.1 Files

| Action | Path |
|---|---|
| New | `client-ui/src/pages/apply/BusinessChapter.tsx`, `MoneyChapter.tsx`, `DocumentsChapter.tsx`, `ReviewPage.tsx` |
| New | `client-ui/src/features/applications/chapters.ts` (field map, validity, first incomplete) |
| New | `client-ui/src/features/applications/requiredDocuments.ts` (`requiredForSubmission`, `docState`) |
| New | `packages/ui-kit/components/FlowHeader.tsx`, `ProgressSegments.tsx`, `DocumentRow.tsx`, `UploadSheet.tsx`, `SummaryCard.tsx` |
| Edit | `packages/client-core/useLoanProduct.ts`: map `requiredAtStatus` |
| Edit | `packages/domain/constraints.ts`: `LOAN_PURPOSES` (moved here, fixed) and `normalisePurposeCategory` |
| Edit | `client-ui/src/features/applications/useApplicationDraft.ts`: `saveState`, retry, chapter-aware resume |
| Edit | `client-ui/src/App.tsx`: nested `/apply/*` routes, the `/applications/:id` redirect |
| Edit | `admin-ui`: wherever the purpose category is displayed, wrap it in `normalisePurposeCategory` (grep `stripPurposeCategory` and `split(':')`) |
| New | `client-ui/scripts/test-chapters.mjs` |

### 4.2 Routing

```tsx
<Route path="/apply" element={<ApplyLayout session={session} me={me} />}>
  <Route index element={<FirstIncompleteRedirect />} />
  <Route path="business" element={<BusinessChapter />} />
  <Route path="money" element={<MoneyChapter />} />
  <Route path="documents" element={<DocumentsChapter />} />
  <Route path="review" element={<ReviewPage />} />
</Route>
<Route path="/applications/:id" element={<ApplicationIdRedirect />} />  // → /apply/review?id=:id
```

`ApplyLayout` calls `useApplicationDraft(session)` once and passes the result down through `<Outlet context={draft} />`. Chapters read it with `useOutletContext<DraftApi>()`. Because the hook lives in the layout, **moving between chapters never re-hydrates or re-creates the draft**.

- `ApplyLayout` renders a skeleton while `hydrating`. If the draft id comes back as a non-Draft application (`?id=` of a submitted case), it only allows `review` in read-only mode and redirects any chapter route to it.
- Keep `?draft=<id>` support on `/apply` for old links.

### 4.3 The chapter field map (`chapters.ts`)

The chapters regroup fields across the stored step slices. **Storage keys don't change**: each field is read from and written to the slice it lives in today.

| Chapter | Field (spec label) | Stored in | Input |
|---|---|---|---|
| business | Business name (`businessName`) | step1 | `TextField`, helper "As registered with CIPC", `autoComplete="organization"` |
| business | CIPC registration number (`registrationNo`) | step1 | `TextField`, placeholder `2019/123456/07` |
| business | Industry (`industry`) | step1 | `SelectField searchable`, options `INDUSTRIES` |
| business | Years in operation (`yearsInOperation`), Months (`monthsInOperation`) | **step2** | two `TextField inputMode="numeric"` side by side |
| business | Number of employees (`numberOfEmployees`) | **step2** | `TextField inputMode="numeric"` |
| business | Address (`addressLine1`, `addressLine2`, `city`, `province`, `country`) | step1 | existing `AddressFields`, stacked on mobile |
| business | Where does the business operate? (`spatialType`) | step1 | `SelectField`, options `SPATIAL_TYPES` |
| business | H2 "Ownership" | n/a | |
| business | Primary director's gender (`gender`) | step1 | `SelectField`, options `GENDERS` |
| business | South African ownership (%) (`saCitizenshipPercentage`) | step1 | `TextField inputMode="decimal"`, 0–100 |
| business | Tick everything that applies (`isBlackWomenOwned`, `isHdp`, `isDisabled`) | step1 | three `CheckboxCard`s: "More than 50.1% Black women owned", "Historically disadvantaged person (HDP)", "Owned by a person with a disability" |
| business | (Q3) `isRural`, `isDirectorOperational`, `cipcRegistered`, `insolventOrDebtReview` | step1 | **not rendered** (Q3 default). The stored value is kept, or `false` when there's none. |
| money | `QuoteCard` (amount and term) | step3 | read-only, with "Change" |
| money | What is the funding for? (`loanPurposeCategory`) | step3 | `SelectField`, options `LOAN_PURPOSES` |
| money | How will you use it? (`purpose`) | step3 | `TextArea rows={5}` with a word counter (min `LIMITS.purpose.minWords`) |
| money | Average monthly revenue (`monthlyRevenue`) | step2 | `MoneyField` |
| money | Business bank (`bankName`) | step2 | `SelectField`, options from the existing `SA_BANKS` (move to `constraints.ts`) |
| money | SARS tax pin (`sarsTaxPin`) | **step1** | `TextField`, helper "Find it on SARS eFiling under Tax Compliance Status." |

**`impactFields` flag:** when `features.impactFields === false`, hide the Ownership checkbox cards, which matches today's behaviour in `ApplyPage`.

**Writing a field:**

```ts
function setField<K extends keyof AllFields>(key: K, value: AllFields[K]) {
  const slice = FIELD_SLICE[key]                 // 'step1' | 'step2' | 'step3'
  const next = { ...(state.data[slice] ?? emptySlice(slice)), [key]: value }
  dispatch({ type: SLICE_ACTION[slice], payload: next })
  scheduleAutosave(SLICE_STEP[slice], next)
}
```
`emptySlice()` returns the same defaults the current step components initialise with. Copy them from `Step1` and `Step2`'s initial state.

**Validity per chapter** (`chapterErrors(chapter, data, docs, required)` → `FieldErrorItem[]`):
- business: `step1Schema.pick({ businessName, registrationNo, industry, addressLine1, city, province, country, spatialType, gender, saCitizenshipPercentage })` plus `step2Schema.pick({ yearsInOperation, monthsInOperation, numberOfEmployees })`. When `impactFields` is on, the booleans validate as booleans (they always do).
- money: `buildStep3Schema(product).pick({ purpose, loanPurposeCategory })` (purpose ≥ 50 words, BR-6) plus `step2Schema.pick({ monthlyRevenue, bankName })` plus `step1Schema.pick({ sarsTaxPin })`. Amount and term are checked against the product (they come from the quote, so they're normally valid; if they're out of band, show the error on the `QuoteCard` with "Change").
- documents: every required type is complete (§4.6).
- `firstIncomplete(...)`: the first chapter of business, money, documents with errors, otherwise `'review'`.

**Resume:** keep writing `currentStep` as 1–5 (business 1, money 3, documents 4, review 5) so the old wizard can still resume a new-style draft during a rollback. On load, `/apply` goes to `firstIncomplete`, **not** to `currentStep`. The spec says resume at the first incomplete chapter, and QA 2 resumes "at Money" because Money is the first incomplete one.

### 4.4 Shared chrome: `FlowHeader`, progress and save state

`FlowHeader` props: `back: { to, label }`, `title`, `close?: { onClick, label: 'Save & exit' }`, `chapter?: { index: 1 | 2 | 3; label: string }`, `saveState?: SaveState`.

- Back chevron (44px, `aria-label="Back to {label}"`) and the title.
- Close ✕ (44px, `aria-label="Save and exit"`): `await saveNow()`, then go to `/home`.
- On chapters only: `ProgressSegments` (3 segments, 6px tall; done ones brand-800, the rest `--line`) and the text "Chapter {n} of 3 · {label}". Chapter labels come from `tenant.wizard.chapters` when present, otherwise "Business", "Money" and "Documents".
- The save indicator lives in an `aria-live="polite"` span:

  | `saveState` | Shows |
  |---|---|
  | `idle` / `saved` | check icon + "Saved" (brand-800, 13px) |
  | `saving` | "Saving…" |
  | `error` | `pending` tokens: "Couldn't save. Retrying" |

`saveState` is new in the hook: set it to `saving` when a save starts on the chain, `saved` when it resolves, and `error` when it rejects. On error, retry with backoff (2s, 5s, 15s, then every 30s). Any new edit resets the backoff. Today a failure is only a `console.warn`. Keep that warning as well.

`StickyFooter` on each chapter holds the "Continue to …" button.

### 4.5 Chapter screens

**Screen 4 · Business** (`/apply/business`)
- Header: back to `/home`, title "Your application", chapter 1.
- `<h1>` "Tell us about your business", then the fields in table order.
- Footer: "Continue to Money →". On click, run the business validation. If it fails: put inline errors on each field, focus the first invalid field, and show no toast. If it passes: `saveNow()`, then navigate.

**Screen 5 · Money** (`/apply/money`)
- `<h1>` "The funding and your finances".
- `QuoteCard` "From your quote", "R 250 000 · 6 months", with "Change". It opens a `BottomSheet` titled "Change your quote" holding phase 3's `QuoteForm` plus a "Use this quote" button, which writes `step3.requestedAmount` and `termMonths`, calls `setCalculator()` and autosaves. Cancel discards the change. **No amount or term fields anywhere in the wizard** (acceptance criterion).
- Purpose counter: `countWords(purpose)` from `constraints.ts`, showing "15 / 50 words". On Continue with fewer than 50 words, the error reads "Describe how you'll use the funding in at least 50 words." (reuse `buildStep3Schema`'s message if it already has one).
- `LOAN_PURPOSES` moves to `packages/domain/constraints.ts`, in sentence case with the typo fixed:
  `Purchase order · Transport (trucking) · Equipment purchase · Infrastructure · Working capital · Inventory (stock) · Short contracts of 3 years or less · Renovations · Expansion · Marine transport · Other`.
  "Short contracts not greater than 3 years" is reworded to plain language. List this in the PR for copy sign-off.
- `normalisePurposeCategory(raw)`: trim and compare case-insensitively against `LOAN_PURPOSES`. It has an alias map from the old labels (`'Exquipment purchase'` → `'Equipment purchase'`, `'Short contracts not greater than 3 years'` → `'Short contracts of 3 years or less'`, plus the case-only changes) and returns the canonical label, or the raw string if it's unknown. Apply it when hydrating a draft (so the select shows the value) and in admin wherever the category is shown.
- Footer: "Continue to Documents →".

**Screen 6 · Documents** (`/apply/documents`): see §4.6.

**Screen 7 · Review** (`/apply/review`): see §4.7.

### 4.6 Documents chapter

**Which documents** (`requiredDocuments.ts`):
```ts
export function requiredForSubmission(reqs: DocumentRequirement[]) {
  return reqs.filter((r) => r.requiredAtStatus === 'Submitted' && r.isRequired)
}
export type DocState = 'missing' | 'uploading' | 'uploaded' | 'rejected'
export function docState(docType: string, docs: ApplicationDocument[], uploads: UploadProgress[]): DocState
//  uploading: any in-flight upload for this type
//  uploaded:  ≥1 doc of this type with status !== 'Rejected'          (README §4, B1)
//  rejected:  docs exist and every one is Rejected
//  missing:   no docs
export function isDocComplete(state: DocState) { return state === 'uploaded' }
```
`useLoanProduct.ts`: add `requiredAtStatus: string` to `DocumentRequirement` and its mapping. The API already returns it.

**Screen:**
- `<h1>` "Your documents". Sub: "**{done} of {total}** uploaded. You need all of them before you can submit. Each one saves as soon as it uploads."
- One `DocumentRow` per required type, in the order of `DOCUMENT_TYPES`.

`DocumentRow` props: `label`, `subline`, `state`, `files?: { name; uploadedAt }[]`, `progress?: number`, `onAdd`, `onReplace`, `onCancel`.

| State | Circle | Sub-line | Action (44px) |
|---|---|---|---|
| missing | `missing` tokens + upload icon | `getDocumentHint(type)` | **Add** (primary) |
| uploading | spinner | "{progress}%" (from `UploadProgressRow`) | Cancel (secondary) |
| uploaded | brand-800 circle + check | file name(s). If `expectedFileCount(type)` > count: "2 of 3 files", plus the advisory line "We usually need 3. Add more if you have them." | Replace (secondary) |
| rejected | `rejected` tokens + x-circle | "We need a new copy" (the reason appears on the hub in phase 5) | **Replace** (primary) |

Short mobile labels (spec Screen 6) go in `SHORT_DOC_LABELS` in `documents.ts`: ID document · Proof of address · Company registration (CIPC) · Tax clearance · Bank statements · Financial statements · Vendor quotations · CSD report · Purchase order · Trade reference. Show the short label below 768px and the full label from 768px up.

**Spec "one main action per screen" vs a primary "Add" on every missing row:** the spec's own table makes Add a filled button per row. Treat rows as list items, so the screen's one main action is the footer button. Note this in the PR.

**`UploadSheet`** (`BottomSheet`): the full label and hint, a "Choose a file" button (hidden `<input type="file" accept={DOCUMENT_ACCEPT_ATTRIBUTE} multiple={allowsMultiple}>`), and the line "PDF or Word document, up to {DOCUMENT_MAX_SIZE_LABEL}". On desktop, render the existing `FileDropzone` inside it.

Validate in the browser **before** uploading, for each file:
- Extension not in `ALLOWED_DOCUMENT_EXTENSIONS`, or MIME type not in `ALLOWED_DOCUMENT_MIME_TYPES` (when the browser provides one): "{name} isn't a PDF or Word document."
- Size over `DOCUMENT_MAX_SIZE_BYTES`: "{name} is {x.x} MB. The limit is 5 MB."
- Show errors inside the sheet next to the file name. Valid files still upload.

Upload uses the hook's `uploadDoc(docType, file)`, the existing presign → upload → confirm flow. The sheet closes when every file has started. Progress shows on the row.

**No "Take a photo"** (spec §13 open item 1).

Footer: "Review my application →", **always enabled** (the spec puts the blocking on Review).

### 4.7 Review & submit

- `<h1>` "Check everything once".
- Three `SummaryCard`s (an H2 plus an **Edit** link to the chapter), built from `reviewModel.ts`:
  - Business: business name, CIPC number, industry, years in operation.
  - Money: "R 250 000 · 6 months", purpose category, monthly revenue, bank.
  - Documents: "Uploaded {n} of {total}". If incomplete: "Still needed: {k} documents" in `pending` text.
- **"Your agreement"** `<fieldset>` with a `<legend>` and 3 `CheckboxCard`s built from `CONSENT_SECTIONS` and `CONSENT_ITEMS`:

  | Card | Section | Keys recorded when ticked | Action link |
  |---|---|---|---|
  | Use of my information (POPIA) | `POPIA` | `popia_processing`, `popia_credit_check`, `popia_retention` | "Read all 3" |
  | Lender policies | `Policy` | the 7 `policy_*` keys (Q4 default: all 7) | "Read all 7" |
  | Declaration | `Terms` | `terms_accurate_info`, `terms_accept` | "Read all 2" |

  Each "Read all" link opens a `BottomSheet` listing every `prompt` in that section. The counts come from the data (`CONSENT_ITEMS.filter(i => i.section === s).length`), never hard-coded. On submit, the `ConsentPayload` is `{ version: CONSENT_VERSION, items: CONSENT_ITEMS.map(i => ({ key: i.key, section: i.section, prompt: i.prompt, answer: true })) }`. That's the same shape `ConsentModal` sends today, which keeps the audit record identical.
- **Footer states**, evaluated in this order:

  | Condition | Status message (above the buttons) | Main button | Second button |
  |---|---|---|---|
  | Read-only (not Draft) | n/a | "Back to My funding" (to `/home`) | n/a |
  | Other chapters have errors | `pending`: "Finish these first:" plus links to each incomplete chapter | Disabled "Submit application" | n/a |
  | Documents incomplete (BR-1) | `pending`: "Add the {k} missing documents to submit. Everything else is ready." | **"Add missing documents"** (to `/apply/documents`) | "Submit application", rendered disabled (`aria-disabled="true"`, with `aria-describedby` pointing at the message) |
  | Consents not all ticked | n/a | "Submit application", disabled, with the helper "Tick all three to submit." | n/a |
  | Ready | n/a | **"Submit application"** (loading while working) | n/a |

- **Submit:**
  1. `await draft.submit(consentPayload)`.
  2. On success, fetch `GET /api/applications/:id/history`, compute `slaClock(history)` and `formatDueDate(clock.dueAt)`.
  3. Invalidate `['home-applications']`, `['applications']` and `['draft-documents', id]`.
  4. Navigate to `/home` with the toast "Application submitted. We aim to pay out by {dueAt} if you're approved."
  5. On failure, show the error above the footer. Map `fieldErrors` to the chapter that owns each field (from `FIELD_SLICE` plus the chapter map) and list them as links to that chapter.
- `/apply/review?id=` in read-only mode hides the checkboxes and the edit links and shows "Submitted on {date}". It's reached through the `/applications/:id` redirect.

## 5. Edge cases

| Case | Behaviour |
|---|---|
| A draft saved by the old wizard with `currentStep: 3` | `/apply` goes to the first incomplete chapter. Every value appears (test with seeded `client.draft@moflow.test`). |
| `loanPurposeCategory: 'Exquipment purchase'` in an old draft | Shows as "Equipment purchase". Saving writes the new label. |
| A user with no draft and no pending quote opens `/apply/business` | The hook creates the draft on the first meaningful edit (unchanged `hasMeaningfulData` rule), with the amount and term from `CalculatorContext`. If the context is empty (amount 0), redirect to `/` to get a quote first. |
| Two tabs open on the same draft | Unchanged from today (last write wins). Not in scope. |
| An upload fails mid-way | The row returns to its previous state, with an inline error and "Try again" |
| The applicant deletes an uploaded file | Use the existing `removeDoc` (allowed only while Draft). Reachable from the sheet opened by "Replace", which lists files with a remove action. |
| `features.impactFields === false` | The Ownership checkbox cards are hidden. Validation is unaffected. |
| Server-side submit errors for fields on other chapters | Listed as links (§4.7) |
| Network drop while on Review | `saveState` shows the retry state. Submit stays possible, because `submit` awaits the chain and saves again. |

## 6. Tests

`client-ui/scripts/test-chapters.mjs`:
- `FIELD_SLICE` covers every key of `step1Schema` and `step2Schema`, plus `purpose`, `loanPurposeCategory`, `requestedAmount` and `termMonths`. No field is lost.
- `chapterErrors('business', …)` with a full step1 but an empty step2 reports `yearsInOperation` and `numberOfEmployees`, and **not** `monthlyRevenue` or `bankName` (those belong to money).
- `chapterErrors('money', …)`: 49 words gives a purpose error; 50 words doesn't. A missing `sarsTaxPin` gives a money error.
- `firstIncomplete` gives business when step1 is empty; money when business is complete and money isn't; documents when only documents are missing; review when everything is complete.
- `docState`: no docs → missing; one Rejected → rejected; one Rejected plus one Pending → uploaded; an in-flight upload → uploading.
- `normalisePurposeCategory`: `'Exquipment purchase'` → `'Equipment purchase'`; `'working capital'` → `'Working capital'`; `'Something new'` → `'Something new'`.
- `requiredForSubmission` drops rows with `requiredAtStatus !== 'Submitted'` or `!isRequired`.

Manual script (moflow, 375px and 1280px):
1. **QA 2:** sign in as `client.draft@moflow.test` on a phone. `/apply` opens Money. Fill half the fields, close (✕), and sign in on desktop: you resume at Money with the values intact.
2. "Saved" changes to "Saving…" and back as you type. Set the network to offline in dev tools: "Couldn't save. Retrying" appears. Back online, it reads "Saved" within 30 seconds.
3. Money: the amount and term appear only in the `QuoteCard`. Change the quote to R 300 000 / 12 months, then check the network payload and the review card.
4. Type 49 words and press Continue: the inline error appears and the counter is in the pending colour. At 50 words, the counter turns verified and you can continue.
5. Documents: upload a 7 MB PDF and see the named error. Upload a `.png` and see the type error. Upload 2 bank statements and see "2 of 3 files" with the advisory note.
6. **QA 3 (UI):** Review with 3 of 10 documents shows "Add the 7 missing documents…", the main button goes to Documents, and Submit is disabled.
7. Complete everything, tick only 2 of the 3 consents: "Tick all three to submit." Tick the third: Submit is enabled. Submitting lands on `/home` with the toast showing a date 5 business days out.
8. `/applications/<id>` of the submitted case opens Review read-only.
9. Keyboard only: chapter 1 through to submit (part of QA 8).

## 7. Acceptance (spec Screens 4–7)

- [ ] Every field autosaves, and "Saved" reflects the real save state.
- [ ] Closing mid-chapter and signing in later resumes at the same chapter with all values intact.
- [ ] Submit is impossible in the UI while any required document is missing or only rejected. The API also blocks missing ones (README §4, B1 for rejected-only).
- [ ] The purpose counter enforces 50 words and blocks Continue on Money with an inline error.
- [ ] No field asks for the loan amount or term.
- [ ] Grouped consents record every key in each group.
- [ ] Old-wizard drafts resume correctly (edge case 1).

## 8. Rollback

Revert 4b and the old wizard returns. Drafts written by 4b keep the same `draftState` shape, with `currentStep` still 1–5, so the old wizard resumes them. 4a can stay, because it's a pure refactor.

## 9. Out of scope

The hub (phase 5). Deleting `WizardProgress`, `ConsentModal`, `ApplicationReviewPage` and `WizardCostCard` (phase 6).
