# Phase 5: Documents review (A4), Request info (A7), Advance/Approve/Decline (A6)

**Goal:** the three working surfaces of a case. Reviewing documents one by one with Verify and "Ask for a new copy". Asking the client for a document or an answer with a live preview of what they'll see. Moving a case on (or declining it) through a guided dialog with confirmations, a handover note and a "next case" hand-off. Replaces phase 4's interim actions.
**Depends on:** phase 4.
**Spec:** A4, A6, A7, §6 (confirmations). README §2.2–2.3, §4 F3, F4, F6, F14, §5 copy.
**PR title:** `feat(admin): documents review, request-info dialog, advance/approve/decline dialogs`

---

## 1. Outcome

| Surface | Calls (all existing) |
|---|---|
| Verify | `verifyDocument(appId, docId)` |
| Ask for a new copy | `requestDocument(appId, { docType, details, fileType: 'any' })`, then `rejectDocument(appId, docId, reason)` |
| Request a document | `requestDocument(appId, { docType, customName?, details, fileType })` |
| Ask a question | `transitionStatus(appId, 'InfoRequested', question)` (Submitted, Screening, DueDiligence only) |
| Advance or approve | `transitionStatus(appId, to)`, then `createNote(appId, confirmations + handover)` |
| Decline | `transitionStatus(appId, 'Rejected', clientReason)`, then optional `createNote` |

## 2. Files

| Action | Path |
|---|---|
| New | `admin-ui/src/features/case/tabs/DocumentsTab.tsx` (replaces the use of `CaseDocuments.tsx`) |
| New | `admin-ui/src/features/case/documents/{DocList,DocReviewer,NewCopyForm,DocPreview}.tsx` |
| Extract | `CaseDocuments.tsx` preview logic (`previewKind`, the signed-URL frame) → `DocPreview.tsx` |
| New | `admin-ui/src/features/case/dialogs/RequestInfoDialog.tsx` |
| New | `admin-ui/src/features/case/dialogs/AdvanceDialog.tsx`, `DeclineDialog.tsx` |
| New | `admin-ui/src/features/case/dialogs/reasons.ts` (new-copy reasons, decline reasons) |
| Use | ui-kit `RequestCard` (client phase 5) for the client preview |
| Edit | `NextStepPanel.tsx`, the phone footer: open the new dialogs |
| Delete | `features/applications/RequestDocumentModal.tsx`, `features/applications/CaseDocuments.tsx` (after extraction) |
| New | `admin-ui/scripts/test-dialogs.mjs` |

## 3. Documents review (A4)

### 3.1 Layout (desktop)

- **Header bar:** "← Case", the title "{business} · Documents", the status line "{phase} · {stageLabel} · {v} of {n} verified", and on the right a secondary button "Request another document" (opens `RequestInfoDialog` with the document kind preselected).
- **Left list** (340px, `DocList`): one `<button>` per required type plus any type with a pending request.
  - Order: **To check**, then **New copy asked**, then **Not uploaded**, then **Verified** (the spec says unchecked first, then new-copy-asked, then verified; not-uploaded sits with unchecked).
  - Each row shows the label, the file count ("2 files") and the state pill from `DOC_STATE_PILL` (phase 1).
  - The selected row has a 2px brand-800 border and `aria-current="true"`.
- **Right reviewer** (`DocReviewer`):
  - Title (full label) and the hint (`getDocumentHint`).
  - "{n} files · uploaded {date of the newest}".
  - `DocPreview`, a large preview using the existing signed-URL embed. Multiple files are paged with "File 1 of 3" and previous/next buttons.
  - Actions, in this order:
    1. **Verify** (primary). It verifies **the file being shown**. Afterwards, refetch the documents and **auto-select the next "To check" type**. If none are left, show the all-verified banner (§3.3).
    2. `NewCopyForm`: the label "If it's not right, tell the client why", a `SelectField` of reasons and a secondary button with red text, **"Ask for a new copy"**.

### 3.2 "Ask for a new copy" (README F6)

Reasons (`reasons.ts`, spec A4): Unreadable or blurry · Out of date · Wrong document · Incomplete (pages missing) · Other (add a note). "Other" shows a required `TextArea` labelled "What's wrong?".

The client-facing reason text is "{reason}." plus the note when present. For example: "Out of date. Statements must be from the last 3 months."

**Order of calls** (a failure must never leave the client without a request):
1. `requestDocument(appId, { docType, details: reasonText, fileType: 'any' })`.
   - On a 409 (an open request already exists for this type, from the unique index), treat it as success and carry on. The client already has a request; tell staff: "There was already an open request for this document. The client still sees it."
   - Other errors: stop and show the error. Nothing has changed.
2. `rejectDocument(appId, docId, reasonText)`.
   - On failure: an inline error "The request was sent, but the document couldn't be marked. Try again.", with a **Retry** that repeats step 2 only.
3. Success: toast "Asked {client first name} for a new copy." The row becomes "New copy asked". The case **status doesn't change** (README F4/F6). Auto-select the next "To check" type.

`docType: 'Other'` files can't be re-requested this way (the request needs a `customName`). For those, the button opens `RequestInfoDialog` prefilled instead.

### 3.3 All verified

When every required type is verified, show a `verified` banner: "All documents verified. This case is ready for {stageLabel(forward.to)}."
- If `nextStep.forward?.enabled`, the banner holds the forward button, which opens `AdvanceDialog`.
- If another check blocks (for example no risk grade), show the next blocker's label as a link instead.

### 3.4 Phone

- The list is full width. Each row has an inline **Verify** button (44px) that verifies the newest non-rejected file.
- Tapping the row label opens a full-screen preview (a `BottomSheet` at 100dvh), with a bottom action bar: Verify (primary) and "Ask for a new copy" (it opens the reason select inside the sheet).

### 3.5 Keyboard

The list is buttons in reading order. The reviewer actions follow in order: Verify, reason select, Ask for a new copy. After Verify, focus moves to the newly selected list item (and screen readers hear "{label} selected").

## 4. Request info dialog (A7)

`RequestInfoDialog` props: `app`, `onSent(kind)`, `initialKind?`, `initialDocType?`.

Layout: desktop is two columns (form | live client preview). Phone is one column with the preview in `<details>` "Preview". Use `BottomSheet` (a dialog at ≥ 768px, widened to 880px for the two columns).

**Form:**
1. Title "Ask the client for something", with the sub "{business} · {client name}".
2. Kind toggle (`ChoiceChips`, 2 options): **A document** | **An answer to a question**.
   - When the status isn't Submitted, Screening or DueDiligence, the question option is disabled, with the helper "Questions can only be sent before Evaluation. Ask for a document instead, or add a task." (README F4).
3. Document kind:
   - "Which document?" `SelectField`: the required doc types plus "Other document (name it below)".
   - "Document name" (`TextField`) when Other, which maps to `customName`.
   - "File type": hidden, always `'any'` (accepts everything the API accepts).
   - Types with an open request are shown disabled, labelled "(already requested)".
4. Message `TextArea`: "Why you need it" (document) or "Your question" (question). Required, with the helper "Written to the client. Keep it plain and specific." 10–500 characters.
5. The notice (`pending` style), README §5 copy:
   - question: "The case moves to **Info requested** and the 5-day clock pauses. When the client replies, move it back from the case page."
   - document: "The client sees this request on their hub. The case stays where it is."
6. **Preview** (right column): ui-kit `RequestCard` rendered exactly as on the client hub. Include the card header "What we need from you", the pill "1 request" (or "{existing + 1} requests", counting the pending ones), the title (`customName` or `getDocumentLabel(docType)`, or "Reply to the credit team" for a question), the message, and the action button ("Add" or "Reply"; inert here).
7. Buttons: Cancel (secondary) and **"Send request"** (primary, loading while working).

**Send:**
- Document: `requestDocument(…)`. A 409 gives the inline error "There's already an open request for this document."
- Question: `transitionStatus(id, 'InfoRequested', message)`. The backend creates the client task and a note. A 400 on an invalid transition gives the inline error "This case can't be put on hold for a question from {stage}."
- Success: close, then navigate to `/queue` (or stay on the case when it wasn't opened from the queue), with the toast "Request sent." and the action "Add another request" (it reopens the dialog on the same case).
- Invalidate the case keys and `['applications']`.

## 5. Advance and Approve dialog (A6)

`AdvanceDialog` props: `app`, `nextStep`, `viewer`, `onDone(nextCase | null)`.

1. Title: "Send to {stageLabel(to)}?". For Evaluation → Approved and Approved → BoardApproved: **"Approve this application?"** Sub: "{business} · R {amount}".
2. A checklist summary panel (brand-100): every `nextStep.checks` item with a tick.
3. **Confirmations:** each `nextStep.confirmations` item as a required `CheckboxCard`. The main button stays disabled until all are ticked.
4. **Destination card** (README §5 copy), `ownerOfNext = STAGE_OWNER[to]`:
   - The viewer holds an owner role for `to`: "It stays with you. You'll see it in your queue at {stageLabel(to)}."
   - `to` is `Approved`: "It goes to the Board's queue for the weekly sign-off. The 5-day clock pauses until then." (Approved needs no assignment.)
   - Otherwise: "It stays assigned to you until a manager assigns it to a {friendly role name}."
   - No "Keep it" checkbox (README F14).
5. "Handover note (optional)": a `TextArea` with the helper "For staff. Saved to the case activity."
6. "The client will see: '{CLIENT_STATUS_COPY[to].sentence}'". Show it only when the phase changes or `to` is a decision (Approved or BoardApproved). Otherwise show "The client's status doesn't change." Note that the backend sends a notification on **every** status change, and the client app collapses them (client README B3).
7. Buttons: Cancel and **"Send & open next case"** (for approvals: **"Approve & open next case"**).

**Submit:**
1. `transitionStatus(app.id, to)`. **No note on the status change**, because history notes are readable by the client.
2. If there are confirmations or a handover note: `createNote(app.id, body)`, with body:
   ```
   Moved to {stageLabel(to)} by {viewer name}.
   Confirmed: I've confirmed the intake details.            ← one line per confirmation
   Handover: {note}                                         ← if provided
   ```
   If step 2 fails after step 1 succeeded: show a warning in the success state, "Moved on, but the note didn't save. Copy it:", followed by the text in a read-only textarea. Never roll back the move.
3. Invalidate the case keys and `['applications']`, recompute `useCaseRows`, then show the **success state** inside the dialog:
   - "Sent to {stageLabel(to)}" (or "Approved"), then "{business} is now at {stageLabel(to)}." (README §5).
   - If `slaClock` is overdue: "This case is {daysOver} business days over the 5-day target."
   - The next row in Needs my action (`nextCaseAfter`, falling back to the first row): "Next in your queue: **{name}**, {slaLabel}", with the main button "Open next case →".
   - An empty queue: "You're all caught up" with "Back to queue".

**Errors** from step 1: show inline and keep the dialog open. Map the known backend messages:
- "Set the risk grade before advancing to Evaluation." links to the Credit tab.
- "Cannot approve application: document(s) not verified: X" lists the documents, with a link to Documents.
- `Only … can advance this application from …` reads "Your role can't move this case on."

## 6. Decline dialog

`DeclineDialog`. Shown only when `nextStep.canDecline`.

1. Title "Decline this application?", sub "{business} · R {amount}".
2. "Reason" `SelectField`, required. **The spec doesn't list the options.** Default list for PO sign-off: Doesn't meet the fund's criteria · Can't afford the repayments · Information couldn't be verified · Outside the fund's sectors or regions · Other (add a note).
3. "Note for the client" `TextArea` (required when Other, otherwise optional), with the helper "The client will see this reason."
4. "Internal note (optional)": a `TextArea` saved as a staff note.
5. Preview: "The client will see: 'We can't fund this application. {reason}. {note}'".
6. A red primary button, **"Decline application"**. It switches to a second confirmation step in the same dialog: "Decline {business}? This can't be undone." with "Yes, decline" (red) and "Go back".
7. Submit: `transitionStatus(id, 'Rejected', clientReasonText)`. The history note is what the client hub's outcome card shows (client phase 5). Then `createNote` with the internal note, if given. Success: toast "Application declined." and navigate to `/queue`.

## 7. Wiring

- `NextStepPanel`: forward opens `AdvanceDialog`, "Ask the client" opens `RequestInfoDialog`, and Decline opens `DeclineDialog`. Remove phase 4's interim `ConfirmDialog` and `RequestDocumentModal` usage.
- The phone footer and the chat icon open the same dialogs (they're full-height bottom sheets on phone).
- `WaitingPanel` (phase 4) is unchanged.

## 8. Edge cases

| Case | Behaviour |
|---|---|
| The viewer loses rights mid-dialog (someone else advanced first) | Step 1 returns 400 "Invalid status transition". Show "This case has already moved on." and refetch. |
| A document request for a type that isn't required | Allowed (the API accepts any `docType`) |
| A new copy for a type whose only file is already Rejected | Allowed. The request is the important part. |
| Verify fails (for example network) | An inline error in the reviewer. The selection doesn't change. |
| Very long previews (PDF over 20 pages) | The existing embed handles it; nothing changes |
| A question from DueDiligence | Allowed. The case later returns to Submitted (phase 4 warning). |

## 9. Tests

`admin-ui/scripts/test-dialogs.mjs` (pure helpers):
- `reasonText('Out of date', 'Statements must be recent')` gives "Out of date. Statements must be recent."
- `destinationCopy(viewerRoles, to)` for: Legal advancing BoardApproved to Contracting (the FinanceOfficer copy), Evaluation to Approved (Board copy), and a viewer holding both roles.
- `noteBody(...)` includes one line per confirmation and the handover line only when present.
- The doc list order: To check, then New copy asked, then Not uploaded, then Verified.
- `questionAllowed(status)` is true only for Submitted, Screening and DueDiligence.

Manual (phase 0 seeds):
1. **QA 2:** Mamello, verify the 10th document. The banner and forward button appear, and Advance moves it to Due diligence. Ask a colleague to send the same transition with curl: it succeeds or fails per backend rules (README F3, documented).
2. **QA 3:** Mamello's bank statements, "Unreadable or blurry", then Ask for a new copy. The client hub (client phase 5) shows the request with "Unreadable or blurry." The case stays in Screening and appears under "Waiting on client" (a pending request). After the client uploads, it shows under Client replied.
3. **QA 4:** a question plus a document request on Isibane. The question moves the case to InfoRequested. Answering only the question (as the client) leaves the request pending. Staff move it back.
4. **QA 5:** as Legal on Khanya (BoardApproved), the question option is disabled and a document request works.
5. **QA 8:** as ProgramManager, decline Mamello with "Doesn't meet the fund's criteria". The client sees the outcome card with that reason, and the case leaves every queue.
6. Advance success state: the next case opens. With an empty queue: "You're all caught up".
7. Phone: every dialog is a full-height sheet, and the preview is collapsed under "Preview".
8. Keyboard: Tab through each dialog; Esc closes it; focus returns to the trigger.

## 10. Acceptance (spec A4, A6, A7, adjusted)

- [ ] Verify selects the next unchecked document and the count updates.
- [ ] "Ask for a new copy" requires a reason and creates the client request. The status change is replaced by README F6.
- [ ] Keyboard: list items are buttons, and reviewer actions are reachable in order.
- [ ] Confirmations are required and recorded (as a note) with the user's name.
- [ ] The decline reason reaches the client, and there's a second confirmation step.
- [ ] The A7 preview matches the client hub card, because it's the same component.

## 11. Out of scope

Credit & pricing (phase 6).
