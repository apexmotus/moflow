import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import type { ApplicationDocument, CreateApplicationInput, MeResponse, FieldError as FieldErrorItem } from '../lib/api'
import { ApiError } from '../lib/api'
import { useCalculator } from '../contexts/CalculatorContext'
import { useToast } from '../components/shared/ToastProvider'
import { CardSkeleton } from '../components/shared/Skeletons'
import { WizardProgress } from '../components/shared/WizardProgress'
import { FileDropzone } from '../components/shared/FileDropzone'
import { FieldError, fieldErrorAttrs, focusFirstInvalidField } from '../components/shared/FieldError'
import { NumericInput } from '../components/shared/NumericInput'
import { LoanCalculator } from '../components/shared/LoanCalculator'
import { AddressFields, type AddressValue } from '../components/shared/AddressFields'
import { WizardCostCard } from '../components/shared/WizardCostCard'
import { RATE_PROFILE_LABEL } from '../lib/loanCalc'
import { formatIndicativeRate, indicativeQuote, type IndicativeQuote } from '../lib/creditQuote'
import { useActiveLoanProduct, useDocumentRequirements, type LoanProduct } from '../../../packages/client-core/useLoanProduct'
import { usePublicPricingConfig } from '../../../packages/client-core/usePricingConfig'
import { DOCUMENT_LABELS, expectedFileCount } from '../lib/requirements'
import { activeTenant } from '../../../packages/tenant-config'
// Offered list only — the API accepts these plus the retired ones, so a client
// profile written before 2026-07-15 still round-trips. See constraints.ts.
import { DOCUMENT_ACCEPT_ATTRIBUTE, DOCUMENT_MAX_SIZE_LABEL, INDUSTRIES, LIMITS, countWords } from '../../../packages/domain/constraints'
import {
  step1Schema,
  step2Schema,
  createStep3Schema,
  type Step1Data,
  type Step2Data,
  type Step3Data,
  type WizardFormState,
} from '../features/applications/validation'
import { createApplicationsUseCases } from '../logic/usecases/applications'
import { createDraftFromQuote, takePendingQuote } from '../lib/pendingQuote'
import { createDocumentsUseCases } from '../logic/usecases/documents'
import { ConsentModal } from '../components/shared/ConsentModal'
import { DocumentCheckModal, type DocumentCheckItem } from '../components/shared/DocumentCheckModal'
import { UploadProgressRow, type ActiveUpload } from '../components/shared/UploadProgressRow'
import { ApplicationReview, docFileName } from '../components/shared/ApplicationReview'
import { buildReviewModelFromWizard, type DocSlot } from '../features/applications/reviewModel'
import type { ConsentPayload } from '../features/consent/consentItems'

const STEPS = ['Business Profile', 'Financials', 'Loan Details', 'Documents', 'Review']



const SA_BANKS = [
  'Absa', 'African Bank', 'Bidvest Bank', 'Capitec Bank', 'Discovery Bank',
  'FNB (First National Bank)', 'Investec', 'Nedbank', 'Standard Bank',
  'TymeBank', 'Bank Zero', 'Other',
]

const LOAN_PURPOSES = [
  'Purchase Order',
  'Transport (Trucking)',
  'Exquipment purchase',
  'Infrastructure',
  'Working capital',
  'Inventory (Stock)',
  'Short contracts not greater than 3 years',
  'Renovations',
  'Expansion',
  'Marine Transport',
  'Other'
]

function missingDocTypes(documents: ApplicationDocument[], requiredTypes: string[]): string[] {
  return requiredTypes.filter((t) => !documents.some((d) => d.docType === t))
}

// Whether the wizard holds enough to be worth persisting as a draft — avoids
// creating junk draft rows for users who land on the wizard and leave.
function hasMeaningfulData(data: WizardFormState): boolean {
  const { step1: s1, step2: s2, step3: s3 } = data
  return Boolean(
    s1?.businessName?.trim() ||
    s1?.registrationNo?.trim() ||
    s1?.industry ||
    s1?.addressLine1?.trim() ||
    s1?.sarsTaxPin?.trim() ||
    (s2 && (s2.monthlyRevenue || s2.numberOfEmployees || s2.bankName)) ||
    s3?.purpose?.trim() ||
    s3?.loanPurposeCategory
  )
}


// ----------------------------------------------------------------
// Wizard state / reducer
// ----------------------------------------------------------------
type WizardState = {
  currentStep: number
  data: WizardFormState
}

type WizardAction =
  | { type: 'NEXT' }
  | { type: 'PREV' }
  | { type: 'SET_STEP1'; payload: Step1Data }
  | { type: 'SET_STEP2'; payload: Step2Data }
  | { type: 'SET_STEP3'; payload: Step3Data }
  | { type: 'GOTO_STEP'; step: number }
  | { type: 'HYDRATE'; payload: { data: WizardFormState; currentStep: number } }

function wizardReducer(state: WizardState, action: WizardAction): WizardState {
  switch (action.type) {
    case 'HYDRATE':
      return { currentStep: action.payload.currentStep, data: action.payload.data }
    case 'NEXT':
      return { ...state, currentStep: Math.min(state.currentStep + 1, 5) }
    case 'PREV':
      return { ...state, currentStep: Math.max(state.currentStep - 1, 1) }
    case 'SET_STEP1':
      return { ...state, data: { ...state.data, step1: action.payload } }
    case 'SET_STEP2':
      return { ...state, data: { ...state.data, step2: action.payload } }
    case 'SET_STEP3':
      return { ...state, data: { ...state.data, step3: action.payload } }
    case 'GOTO_STEP':
      return { ...state, currentStep: Math.max(1, Math.min(action.step, 5)) }
    default:
      return state
  }
}

// ----------------------------------------------------------------
// Main component
// ----------------------------------------------------------------
type ApplyPageProps = {
  session: Session
  me: MeResponse
}

export function ApplyPage({ session }: ApplyPageProps) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const { amount, term, setCalculator } = useCalculator()

  const applicationsUseCases = useMemo(
    () => createApplicationsUseCases(session.access_token),
    [session.access_token]
  )
  const documentsUseCases = useMemo(
    () => createDocumentsUseCases(session.access_token),
    [session.access_token]
  )

  const [state, dispatch] = useReducer(wizardReducer, {
    currentStep: 1,
    data: {
      step1: null,
      step2: null,
      step3: { requestedAmount: amount, termMonths: term, purpose: '', loanPurposeCategory: '' },
      step4: null,
      step5: { termsAccepted: false },
    },
  })

  const { data: loanProduct } = useActiveLoanProduct()
  const { data: docRequirements = [] } = useDocumentRequirements(loanProduct?.id, session.access_token)
  const docSlots: DocSlot[] = docRequirements.map((req) => ({
    type: req.docType,
    label: DOCUMENT_LABELS[req.docType]?.label ?? req.docType,
    hint: DOCUMENT_LABELS[req.docType]?.hint ?? '',
    multiple: req.allowsMultiple,
    expectedCount: expectedFileCount(req.docType),
  }))
  const requiredDocTypes = docSlots.map((s) => s.type)

  // Priced off the shared credit model (packages/domain/pricing.ts) rather than
  // the monthly-amortising loanCalc helpers — same engine as the admin case
  // page, quoted at the best-case risk grade since the applicant is not graded
  // until Due Diligence.
  const { data: pricing } = usePublicPricingConfig()
  const estimate = pricing ? indicativeQuote(pricing, amount, term) : null
  const rateLabel = pricing ? formatIndicativeRate(pricing) : RATE_PROFILE_LABEL

  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitFieldErrors, setSubmitFieldErrors] = useState<FieldErrorItem[]>([])
  const [consentOpen, setConsentOpen] = useState(false)

  // ---- Draft persistence (save & resume) ----
  const draftParam = searchParams.get('draft')
  const [draftId, setDraftId] = useState<string | null>(draftParam)
  const [hydrating, setHydrating] = useState(true)
  const [savingDraft, setSavingDraft] = useState(false)
  const [savedTick, setSavedTick] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  // In-flight uploads, keyed by a client-side id. A list rather than a single
  // boolean: the dropzone accepts a multi-file drop, so several PUTs can be
  // open at once and each needs its own bar.
  const [uploads, setUploads] = useState<ActiveUpload[]>([])
  const docBusy = uploads.some((u) => !u.error)
  // Serialize saves so rapid autosaves never race the "one active draft" index:
  // each save waits for the previous and reuses the id it established.
  const draftIdRef = useRef<string | null>(draftParam)
  const saveChain = useRef<Promise<string | null>>(Promise.resolve(draftParam))
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Persisted documents for the current draft (uploaded as they're added).
  const documentsQuery = useQuery({
    queryKey: ['draft-documents', draftId],
    queryFn: () => documentsUseCases.getDocuments(draftId as string),
    enabled: Boolean(draftId),
  })
  const documents = documentsQuery.data ?? []

  // On mount, resume from an explicit ?draft=<id> or the client's single open draft.
  useEffect(() => {
    let cancelled = false
    async function init() {
      try {
        let id = draftParam
        if (!id) {
          const mine = await applicationsUseCases.getMyDraft()
          id = mine?.id ?? null
        }
        // A quote handed over from sign-up when there was no session yet
        // (email confirmation on; plan README §4, B7). Only for someone with
        // no draft: an existing draft already holds their own amount and term.
        const pending = takePendingQuote()
        if (pending && !id) {
          id = await createDraftFromQuote(session.access_token, pending)
        }
        if (!id) return
        const detail = await applicationsUseCases.getApplication(id)
        if (cancelled) return
        const ds = (detail.draftState ?? {}) as Partial<WizardFormState> & { currentStep?: number }
        const step3 = (ds.step3 as Step3Data | undefined) ?? {
          requestedAmount: detail.requestedAmount,
          termMonths: detail.termMonths,
          purpose: '',
          loanPurposeCategory: '',
        }
        const data: WizardFormState = {
          step1: (ds.step1 as Step1Data) ?? null,
          step2: (ds.step2 as Step2Data) ?? null,
          step3,
          step4: null, // documents are re-collected on resume (Phase 1)
          step5: { termsAccepted: false },
          eligibility: ds.eligibility,
        }
        const savedStep = ds.currentStep ?? detail.currentStep ?? 1
        const resumeStep = Math.min(Math.max(savedStep, 1), 5)
        setCalculator(step3.requestedAmount ?? amount, step3.termMonths ?? term)
        dispatch({ type: 'HYDRATE', payload: { data, currentStep: resumeStep } })
        draftIdRef.current = id
        setDraftId(id)
        saveChain.current = Promise.resolve(id)
        if (draftParam !== id) {
          const next = new URLSearchParams(searchParams)
          next.set('draft', id)
          setSearchParams(next, { replace: true })
        }
      } catch {
        // Fall back to a blank wizard.
      } finally {
        if (!cancelled) setHydrating(false)
      }
    }
    void init()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function buildDraftPayload(data: WizardFormState, currentStep: number): CreateApplicationInput {
    const s1 = data.step1
    const s2 = data.step2
    const s3 = data.step3
    return {
      requestedAmount: s3?.requestedAmount ?? amount,
      termMonths: s3?.termMonths ?? term,
      purpose: s3 && (s3.loanPurposeCategory || s3.purpose) ? `${s3.loanPurposeCategory}: ${s3.purpose}` : '',
      businessName: s1?.businessName,
      registrationNo: s1?.registrationNo,
      address: s1
        ? [s1.addressLine1, s1.addressLine2, s1.city, s1.province, s1.country].filter(Boolean).join(', ')
        : undefined,
      province: s1?.province,
      spatialType: s1?.spatialType,
      industry: s1?.industry,
      gender: s1?.gender,
      isDisabled: s1?.isDisabled,
      isHdp: s1?.isHdp,
      isRural: s1?.isRural,
      isBlackWomenOwned: s1?.isBlackWomenOwned,
      saCitizenshipPercentage: s1?.saCitizenshipPercentage,
      isDirectorOperational: s1?.isDirectorOperational,
      cipcRegistered: s1?.cipcRegistered,
      sarsTaxPin: s1?.sarsTaxPin,
      insolventOrDebtReview: s1?.insolventOrDebtReview,
      monthlyRevenue: s2?.monthlyRevenue,
      yearsInOperation: s2?.yearsInOperation,
      monthsInOperation: s2?.monthsInOperation ?? undefined,
      numberOfEmployees: s2?.numberOfEmployees,
      bankName: s2?.bankName,
      currentStep,
      // Every autosave writes the whole draftState, so anything not edited in
      // the wizard (the /check answers) has to be written back too.
      draftState: { step1: s1, step2: s2, step3: s3, currentStep, eligibility: data.eligibility },
    }
  }

  async function saveProgress(
    data: WizardFormState,
    currentStep: number,
    opts: { exit?: boolean; silent?: boolean } = {}
  ): Promise<string | null> {
    // Don't create a junk draft when nothing meaningful has been entered yet.
    if (!draftIdRef.current && !hasMeaningfulData(data) && !documents.length) {
      if (!opts.silent) toast.push('Add a few details before saving.', 'info')
      return null
    }
    setSavingDraft(true)
    // Chain onto the previous save so concurrent autosaves run one-at-a-time and
    // the second reuses the id the first established (no duplicate-draft race).
    const run = saveChain.current.then(async () => {
      try {
        const saved = await applicationsUseCases.saveDraft(draftIdRef.current, buildDraftPayload(data, currentStep))
        if (saved.id !== draftIdRef.current) {
          draftIdRef.current = saved.id
          setDraftId(saved.id)
          const next = new URLSearchParams(searchParams)
          next.set('draft', saved.id)
          setSearchParams(next, { replace: true })
        }
        setSavedTick(true)
        if (opts.exit) {
          toast.push('Draft saved — resume any time from your dashboard.', 'success')
          queryClient.invalidateQueries({ queryKey: ['home-applications'] })
          queryClient.invalidateQueries({ queryKey: ['status-applications'] })
          queryClient.invalidateQueries({ queryKey: ['progress-applications'] })
          navigate('/status')
        } else if (!opts.silent) {
          toast.push('Progress saved.', 'info')
        }
        return saved.id
      } catch (err) {
        // Autosaves fail quietly; only surface errors for explicit saves.
        if (!opts.silent) {
          toast.push(err instanceof Error ? err.message : 'Could not save your draft.', 'error')
        } else {
          console.warn('Draft autosave failed:', err)
        }
        return draftIdRef.current
      }
    })
    saveChain.current = run.catch(() => draftIdRef.current)
    const result = await run
    setSavingDraft(false)
    return result
  }

  // "Save & finish later" from a step: merge that step's current values, persist,
  // and leave for the dashboard.
  function saveAndExitFromStep(stepNum: number, stepData?: Step1Data | Step2Data | Step3Data) {
    const merged: WizardFormState = { ...state.data }
    if (stepNum === 1 && stepData) merged.step1 = stepData as Step1Data
    else if (stepNum === 2 && stepData) merged.step2 = stepData as Step2Data
    else if (stepNum === 3 && stepData) merged.step3 = stepData as Step3Data
    void saveProgress(merged, stepNum, { exit: true })
  }

  // Documents are uploaded straight onto the draft, so ensure one exists first.
  async function ensureDraft(): Promise<string | null> {
    return draftIdRef.current ?? (await saveProgress(state.data, state.currentStep, { silent: true }))
  }

  function dismissUpload(uploadId: string) {
    setUploads((prev) => prev.filter((u) => u.id !== uploadId))
  }

  async function handleUploadDoc(docType: string, file: File) {
    const uploadId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    setUploads((prev) => [
      ...prev,
      { id: uploadId, docType, fileName: file.name, size: file.size, progress: 0 },
    ])
    try {
      const id = await ensureDraft()
      if (!id) throw new Error('Could not start your draft — please try again.')
      await documentsUseCases.uploadDocumentFlow(id, docType, file, 'Uploaded', (fraction) => {
        setUploads((prev) => prev.map((u) => (u.id === uploadId ? { ...u, progress: fraction } : u)))
      })
      await queryClient.invalidateQueries({ queryKey: ['draft-documents', id] })
      // Only drop the row once the persisted document is in the cache —
      // removing it any earlier leaves a frame with neither the bar nor the
      // uploaded file, which reads as the upload having vanished.
      setUploads((prev) => prev.filter((u) => u.id !== uploadId))
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed.'
      // Kept in the list (not removed) so the failure stays attached to the
      // slot it belongs to; a toast alone disappears before it is read.
      setUploads((prev) => prev.map((u) => (u.id === uploadId ? { ...u, error: message } : u)))
      toast.push(message, 'error')
    }
  }

  async function handleRemoveDoc(doc: ApplicationDocument) {
    try {
      await documentsUseCases.deleteDocument(doc.applicationId, doc.id)
      await queryClient.invalidateQueries({ queryKey: ['draft-documents', doc.applicationId] })
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not remove the document.', 'error')
    }
  }

  async function handleViewDoc(doc: ApplicationDocument) {
    try {
      const url = await documentsUseCases.createSignedUrl(doc.applicationId, doc.id)
      window.open(url, '_blank', 'noopener')
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not open the document.', 'error')
    }
  }

  // Debounced field-level autosave: persist ~1.4s after the user stops editing.
  function scheduleAutosave(stepNum: number, snapshot: Step1Data | Step2Data | Step3Data) {
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current)
    const merged: WizardFormState = { ...state.data }
    if (stepNum === 1) merged.step1 = snapshot as Step1Data
    else if (stepNum === 2) merged.step2 = snapshot as Step2Data
    else if (stepNum === 3) merged.step3 = snapshot as Step3Data
    setSavedTick(false)
    autosaveTimer.current = setTimeout(() => {
      void saveProgress(merged, stepNum, { silent: true })
    }, 1400)
  }

  // Clear any pending autosave on unmount.
  useEffect(() => () => { if (autosaveTimer.current) clearTimeout(autosaveTimer.current) }, [])

  async function discardDraft() {
    const id = draftIdRef.current
    if (!id) {
      navigate('/status')
      return
    }
    if (!window.confirm('Discard this draft application? This cannot be undone.')) return
    setDiscarding(true)
    try {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current)
      await saveChain.current.catch(() => null)
      // Remove uploaded files (storage + rows) before deleting the draft row.
      for (const doc of documents) {
        await documentsUseCases.deleteDocument(doc.applicationId, doc.id).catch(() => { })
      }
      await applicationsUseCases.deleteApplication(id)
      draftIdRef.current = null
      queryClient.invalidateQueries({ queryKey: ['home-applications'] })
      queryClient.invalidateQueries({ queryKey: ['status-applications'] })
      queryClient.invalidateQueries({ queryKey: ['progress-applications'] })
      toast.push('Draft discarded.', 'info')
      navigate('/status')
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not discard the draft.', 'error')
      setDiscarding(false)
    }
  }

  async function handleFinalSubmit(consent: ConsentPayload) {
    const { step1, step2, step3 } = state.data

    if (!step1 || !step2 || !step3) {
      setConsentOpen(false)
      setSubmitError('Please complete all steps before submitting.')
      return
    }

    // Documents are already uploaded onto the draft; just confirm the set is complete.
    if (missingDocTypes(documents, requiredDocTypes).length) {
      setConsentOpen(false)
      setSubmitError('Please upload all required documents before submitting.')
      return
    }

    setSubmitting(true)
    setSubmitError(null)

    try {
      // Persist the latest wizard data onto the client's draft (create if the user
      // never explicitly saved), then attach consent — resuming a draft submits the
      // same row rather than creating a duplicate. Let any in-flight autosave settle
      // first so we submit the same row it created.
      await saveChain.current.catch(() => null)
      const saved = await applicationsUseCases.saveDraft(
        draftIdRef.current,
        buildDraftPayload({ ...state.data, step1, step2, step3 }, 5)
      )
      const appId = saved.id
      draftIdRef.current = appId
      setDraftId(appId)

      await applicationsUseCases.recordConsent(appId, consent)
      await applicationsUseCases.submitApplication(appId)

      queryClient.invalidateQueries({ queryKey: ['applications'] })
      queryClient.invalidateQueries({ queryKey: ['home-applications'] })
      queryClient.invalidateQueries({ queryKey: ['status-applications'] })

      navigate('/status')
    } catch (err) {
      // The server may have rejected specific fields. Those inputs live on
      // steps 1-3 and aren't mounted here on the review step, so they can't be
      // highlighted in place — list them instead, rather than collapsing a
      // precise "monthlyRevenue must be a number" into a generic banner.
      setSubmitFieldErrors(err instanceof ApiError ? err.errors : [])
      setSubmitError(err instanceof Error ? err.message : 'Submission failed. Please try again.')
      setSubmitting(false)
      setConsentOpen(false)
    }
  }

  if (hydrating) {
    return (
      <main className="auth-wrap">
        <div className="auth-card">
          <CardSkeleton />
        </div>
      </main>
    )
  }

  return (
    <div className="wizard-shell">
      <div className="wizard-header">
        <div className="wizard-header-top">
          <div>
            <h1>Apply for Funding</h1>
            <p>Step {state.currentStep} of {STEPS.length} - {STEPS[state.currentStep - 1]}</p>
          </div>
          <div className="wizard-header-meta">
            {savingDraft ? (
              <span className="save-status">Saving…</span>
            ) : savedTick ? (
              <span className="save-status save-status--ok">✓ All changes saved</span>
            ) : null}
            {draftId ? (
              <button type="button" className="link-btn save-discard" onClick={discardDraft} disabled={discarding}>
                {discarding ? 'Discarding…' : 'Discard draft'}
              </button>
            ) : null}
          </div>
        </div>
        <WizardProgress steps={STEPS} currentStep={state.currentStep} />
      </div>

      <div className="wizard-content">
        <div className="wizard-form-col">
          {state.currentStep === 1 && (
            <Step1
              initial={state.data.step1}
              savingDraft={savingDraft}
              onSaveDraft={(data) => saveAndExitFromStep(1, data)}
              onAutosave={(data) => scheduleAutosave(1, data)}
              onNext={(data) => {
                dispatch({ type: 'SET_STEP1', payload: data })
                dispatch({ type: 'NEXT' })
                void saveProgress({ ...state.data, step1: data }, 2, { silent: true })
              }}
            />
          )}
          {state.currentStep === 2 && (
            <Step2
              initial={state.data.step2}
              savingDraft={savingDraft}
              onSaveDraft={(data) => saveAndExitFromStep(2, data)}
              onAutosave={(data) => scheduleAutosave(2, data)}
              onNext={(data) => {
                dispatch({ type: 'SET_STEP2', payload: data })
                dispatch({ type: 'NEXT' })
                void saveProgress({ ...state.data, step2: data }, 3, { silent: true })
              }}
              onBack={() => dispatch({ type: 'PREV' })}
            />
          )}
          {state.currentStep === 3 && (
            <Step3
              initial={state.data.step3}
              loanProduct={loanProduct}
              savingDraft={savingDraft}
              onSaveDraft={(data) => saveAndExitFromStep(3, data)}
              onAutosave={(data) => scheduleAutosave(3, data)}
              onNext={(data) => {
                dispatch({ type: 'SET_STEP3', payload: data })
                dispatch({ type: 'NEXT' })
                void saveProgress({ ...state.data, step3: data }, 4, { silent: true })
              }}
              onBack={() => dispatch({ type: 'PREV' })}
            />
          )}
          {state.currentStep === 4 && (
            <Step4
              documents={documents}
              docSlots={docSlots}
              uploading={docBusy}
              uploads={uploads}
              onDismissUpload={dismissUpload}
              onUpload={handleUploadDoc}
              onRemove={handleRemoveDoc}
              onView={handleViewDoc}
              savingDraft={savingDraft}
              onSaveDraft={() => void saveProgress(state.data, 4, { exit: true })}
              onNext={() => {
                dispatch({ type: 'NEXT' })
                void saveProgress(state.data, 5, { silent: true })
              }}
              onBack={() => dispatch({ type: 'PREV' })}
            />
          )}
          {state.currentStep === 5 && (
            <Step5
              data={state.data}
              documents={documents}
              docSlots={docSlots}
              estimate={estimate}
              rateLabel={rateLabel}
              submitting={submitting}
              submitError={submitError}
              submitFieldErrors={submitFieldErrors}
              onBack={() => dispatch({ type: 'PREV' })}
              onEditStep={(step) => dispatch({ type: 'GOTO_STEP', step })}
              onViewDoc={handleViewDoc}
              onOpenConsent={() => {
                setSubmitError(null)
                setConsentOpen(true)
              }}
            />
          )}
        </div>

        {/*
          Deliberately absent on step 5. The review body already itemises the
          same quote full-width, so the sticky aside was a second copy of every
          figure — and being sticky it floated over the summary it duplicated
          (the overlap in the reported screenshot). One number, one place.
        */}
        {state.currentStep < 5 && (
          <WizardCostCard
            amount={amount}
            term={term}
            estimate={estimate}
            rateLabel={rateLabel}
            onEdit={() => dispatch({ type: 'GOTO_STEP', step: 3 })}
          />
        )}
      </div>

      <ConsentModal
        open={consentOpen}
        submitting={submitting}
        onClose={() => {
          if (!submitting) setConsentOpen(false)
        }}
        onProceed={handleFinalSubmit}
      />
    </div>
  )
}

// ----------------------------------------------------------------
// Step 1 — Business Profile
// ----------------------------------------------------------------
function SaveDraftButton({ onClick, saving }: { onClick: () => void; saving: boolean }) {
  return (
    <button type="button" className="btn btn-ghost" onClick={onClick} disabled={saving}>
      {saving ? 'Saving…' : 'Save & finish later'}
    </button>
  )
}

function Step1({
  initial,
  onNext,
  onSaveDraft,
  onAutosave,
  savingDraft,
}: {
  initial: Step1Data | null
  onNext: (d: Step1Data) => void
  onSaveDraft: (d: Step1Data) => void
  onAutosave: (d: Step1Data) => void
  savingDraft: boolean
}) {
  // Resolved at bootstrap from the hostname (see main.tsx). Read inside the
  // component, not at module scope: imports evaluate before setActiveTenant().
  const tenantConfig = activeTenant()
  const [form, setForm] = useState({
    businessName: initial?.businessName ?? '',
    registrationNo: initial?.registrationNo ?? '',
    industry: initial?.industry ?? '',
    gender: initial?.gender ?? 'Prefer not to say',
    spatialType: initial?.spatialType ?? '',
    isDisabled: initial?.isDisabled ?? false,
    isHdp: initial?.isHdp ?? false,
    isRural: initial?.isRural ?? false,
    isBlackWomenOwned: initial?.isBlackWomenOwned ?? false,
    // null, not '' — NumericInput holds a real value and an empty field is
    // absence, not zero. See packages/ui-kit/components/NumericInput.tsx.
    saCitizenshipPercentage: initial?.saCitizenshipPercentage ?? null,
    isDirectorOperational: initial?.isDirectorOperational ?? false,
    cipcRegistered: initial?.cipcRegistered ?? false,
    sarsTaxPin: initial?.sarsTaxPin ?? '',
    insolventOrDebtReview: initial?.insolventOrDebtReview ?? false,
    address: {
      addressLine1: initial?.addressLine1 ?? '',
      addressLine2: initial?.addressLine2 ?? '',
      city: initial?.city ?? '',
      province: initial?.province ?? '',
      country: initial?.country ?? 'South Africa',
    } satisfies AddressValue,
  })
  const [errors, setErrors] = useState<Partial<Record<keyof Step1Data, string>>>({})

  function buildFlat(): Step1Data {
    return {
      businessName: form.businessName,
      registrationNo: form.registrationNo,
      // The <select> holds a plain string (and '' before a choice is made), so
      // these are asserted into the enum type. The schema is what actually
      // rejects an unselected or invalid value a line later.
      industry: form.industry as Step1Data['industry'],
      addressLine1: form.address.addressLine1,
      addressLine2: form.address.addressLine2,
      city: form.address.city,
      province: form.address.province as Step1Data['province'],
      country: form.address.country,
      gender: form.gender as Step1Data['gender'],
      spatialType: form.spatialType as Step1Data['spatialType'],
      // Keep the legacy is_rural flag in sync with the spatial classification.
      isRural: form.spatialType === 'Rural',
      isDisabled: form.isDisabled,
      isHdp: form.isHdp,
      isBlackWomenOwned: form.isBlackWomenOwned,
      // Passed through as-is. The old `Number(x || 0)` turned an untouched
      // field into a recorded 0% — the schema now rejects null instead.
      saCitizenshipPercentage: form.saCitizenshipPercentage as number,
      isDirectorOperational: form.isDirectorOperational,
      cipcRegistered: form.cipcRegistered,
      sarsTaxPin: form.sarsTaxPin,
      insolventOrDebtReview: form.insolventOrDebtReview
    }
  }

  // Debounced autosave on any edit (skips the initial hydrate render).
  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    onAutosave(buildFlat())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form])

  function handleNext() {
    const result = step1Schema.safeParse(buildFlat())
    if (!result.success) {
      const fieldErrors: Partial<Record<keyof Step1Data, string>> = {}
      for (const issue of result.error.issues) {
        const key = issue.path[0] as keyof Step1Data
        fieldErrors[key] = issue.message
      }
      setErrors(fieldErrors)
      // Without this a rejected "Continue" leaves the screen unchanged and the
      // offending field may be scrolled off above — the user sees nothing happen.
      focusFirstInvalidField(fieldErrors)
      return
    }
    setErrors({})
    onNext(result.data)
  }

  function set(key: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm((prev) => ({ ...prev, [key]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value }))
  }

  // NumericInput hands back a parsed value rather than a DOM event, so it needs
  // its own setter — `set` reads e.target.value and would store a string.
  function setNumber(key: keyof typeof form) {
    return (value: number | null) => setForm((prev) => ({ ...prev, [key]: value }))
  }

  return (
    <div className="wizard-body">
      <h2>Business & Compliance Profile</h2>
      <p>Tell us about your business and ensure you meet our eligibility criteria.</p>

      <div className="stack">
        <h3 style={{ fontSize: '1rem', marginTop: '1rem', borderBottom: '1px solid #eee', paddingBottom: '0.5rem' }}>Basic Details</h3>
        <div className="form-two-col">
          <div className="form-field">
            <label htmlFor="businessName">Business name</label>
            <input
              id="businessName" {...fieldErrorAttrs('businessName', errors.businessName)}
              value={form.businessName}
              onChange={set('businessName')}
              placeholder="Acme Enterprises (Pty) Ltd"
            />
            <FieldError field="businessName" message={errors.businessName} />
          </div>
          <div className="form-field">
            <label htmlFor="industry">Industry</label>
            <select id="industry" {...fieldErrorAttrs('industry', errors.industry)} value={form.industry} onChange={set('industry')}>
              <option value="">Select your industry…</option>
              {INDUSTRIES.map((i) => <option key={i} value={i}>{i}</option>)}
            </select>
            <FieldError field="industry" message={errors.industry} />
          </div>
        </div>

        <AddressFields
          value={form.address}
          onChange={(addr) => setForm((p) => ({ ...p, address: addr }))}
          errors={{
            addressLine1: errors.addressLine1,
            city: errors.city,
            province: errors.province,
            country: errors.country,
          }}
        />

        {tenantConfig.features.impactFields && (
          <>
            <h3 style={{ fontSize: '1rem', marginTop: '1.5rem', borderBottom: '1px solid #eee', paddingBottom: '0.5rem' }}>Demographics</h3>
            <div className="form-two-col">
              <div className="form-field">
                <label htmlFor="gender">Primary Director Gender</label>
                <select id="gender" {...fieldErrorAttrs('gender', errors.gender)} value={form.gender} onChange={set('gender')}>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
                <FieldError field="gender" message={errors.gender} />
              </div>
              <div className="form-field">
                <label htmlFor="saCitizenshipPercentage">% SA National Ownership</label>
                <NumericInput
                  field="saCitizenshipPercentage"
                  mode="integer"
                  min={0}
                  max={100}
                  value={form.saCitizenshipPercentage}
                  error={errors.saCitizenshipPercentage}
                  onChange={setNumber('saCitizenshipPercentage')}
                  placeholder="100"
                />
                <FieldError field="saCitizenshipPercentage" message={errors.saCitizenshipPercentage} />
              </div>
              <div className="form-field">
                <label htmlFor="spatialType">Where does the business operate?</label>
                <select id="spatialType" {...fieldErrorAttrs('spatialType', errors.spatialType)} value={form.spatialType} onChange={set('spatialType')}>
                  <option value="">Select location type…</option>
                  <option value="Rural">Rural</option>
                  <option value="Township">Township</option>
                  <option value="City">City / Urban</option>
                </select>
                <FieldError field="spatialType" message={errors.spatialType} />
              </div>
            </div>

            <div className="form-field" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <label className="terms-check"><input type="checkbox" checked={form.isBlackWomenOwned} onChange={set('isBlackWomenOwned')} /> {'>'}50.1% Black Women Owned</label>
              <label className="terms-check"><input type="checkbox" checked={form.isHdp} onChange={set('isHdp')} /> Historically Disadvantaged Person (HDP)</label>
              <label className="terms-check"><input type="checkbox" checked={form.isDisabled} onChange={set('isDisabled')} /> Disabled Persons / Ownership</label>
            </div>
          </>
        )}

        <h3 style={{ fontSize: '1rem', marginTop: '1.5rem', borderBottom: '1px solid #eee', paddingBottom: '0.5rem' }}>Compliance & Registration</h3>
        <div className="form-two-col">
          <div className="form-field">
            <label htmlFor="registrationNo">CIPC Registration Number</label>
            <input
              id="registrationNo" {...fieldErrorAttrs('registrationNo', errors.registrationNo)}
              value={form.registrationNo}
              onChange={set('registrationNo')}
              placeholder="2021/123456/07"
            />
            <FieldError field="registrationNo" message={errors.registrationNo} />
          </div>
          <div className="form-field">
            <label htmlFor="sarsTaxPin">SARS Tax Pin</label>
            <input
              id="sarsTaxPin" {...fieldErrorAttrs('sarsTaxPin', errors.sarsTaxPin)}
              value={form.sarsTaxPin}
              onChange={set('sarsTaxPin')}
              placeholder="1234567890"
            />
            <FieldError field="sarsTaxPin" message={errors.sarsTaxPin} />
          </div>
        </div>

        <div className="form-field" style={{ display: 'grid', gap: '0.5rem' }}>
          <label className="terms-check"><input type="checkbox" checked={form.cipcRegistered} onChange={set('cipcRegistered')} /> Registered with CIPC</label>
          <label className="terms-check"><input type="checkbox" checked={form.isDirectorOperational} onChange={set('isDirectorOperational')} /> Directors are 100% Operational in the business</label>
          <label className="terms-check"><input type="checkbox" checked={form.insolventOrDebtReview} onChange={set('insolventOrDebtReview')} /> Directors are un-rehabilitated insolvents or under debt review</label>
        </div>
      </div>

      <div className="wizard-nav">
        <SaveDraftButton onClick={() => onSaveDraft(buildFlat())} saving={savingDraft} />
        <button type="button" className="btn btn-primary" onClick={handleNext}>
          Continue →
        </button>
      </div>
    </div>
  )
}

// ----------------------------------------------------------------
// Step 2 — Financial Info
// ----------------------------------------------------------------
function Step2({
  initial,
  onNext,
  onBack,
  onSaveDraft,
  onAutosave,
  savingDraft,
}: {
  initial: Step2Data | null
  onNext: (d: Step2Data) => void
  onBack: () => void
  onSaveDraft: (d: Step2Data) => void
  onAutosave: (d: Step2Data) => void
  savingDraft: boolean
}) {
  const [form, setForm] = useState({
    monthlyRevenue: initial?.monthlyRevenue ?? null,
    yearsInOperation: initial?.yearsInOperation ?? null,
    monthsInOperation: initial?.monthsInOperation ?? null,
    numberOfEmployees: initial?.numberOfEmployees ?? null,
    bankName: initial?.bankName ?? '',
  })
  const [errors, setErrors] = useState<Partial<Record<keyof Step2Data, string>>>({})

  function buildSnapshot(): Step2Data {
    return {
      monthlyRevenue: form.monthlyRevenue as number,
      yearsInOperation: form.yearsInOperation as number,
      monthsInOperation: form.monthsInOperation,
      numberOfEmployees: form.numberOfEmployees as number,
      bankName: form.bankName,
    }
  }

  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    onAutosave(buildSnapshot())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form])

  function handleNext() {
    const result = step2Schema.safeParse(form)
    if (!result.success) {
      const fieldErrors: Partial<Record<keyof Step2Data, string>> = {}
      for (const issue of result.error.issues) {
        const key = issue.path[0] as keyof Step2Data
        fieldErrors[key] = issue.message
      }
      setErrors(fieldErrors)
      // Without this a rejected "Continue" leaves the screen unchanged and the
      // offending field may be scrolled off above — the user sees nothing happen.
      focusFirstInvalidField(fieldErrors)
      return
    }
    setErrors({})
    onNext(result.data)
  }

  function set(key: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm((prev) => ({ ...prev, [key]: e.target.value }))
  }

  // NumericInput hands back a parsed value rather than a DOM event, so it needs
  // its own setter — `set` reads e.target.value and would store a string.
  function setNumber(key: keyof typeof form) {
    return (value: number | null) => setForm((prev) => ({ ...prev, [key]: value }))
  }

  return (
    <div className="wizard-body">
      <h2>Financial Information</h2>
      <p>Help us understand the financial health of your business.</p>

      <div className="stack">
        <div className="form-two-col">
          <div className="form-field">
            <label htmlFor="monthlyRevenue">Average monthly revenue (R)</label>
            <NumericInput
              field="monthlyRevenue"
              mode="currency"
              min={0}
              value={form.monthlyRevenue}
              error={errors.monthlyRevenue}
              onChange={setNumber('monthlyRevenue')}
              placeholder="150000"
            />
            <FieldError field="monthlyRevenue" message={errors.monthlyRevenue} />
          </div>
          <div className="form-field-pair">
            <div className="form-field">
              <label htmlFor="yearsInOperation">Years in operation</label>
              <NumericInput
                field="yearsInOperation"
                mode="integer"
                min={0}
                value={form.yearsInOperation}
                error={errors.yearsInOperation}
                onChange={setNumber('yearsInOperation')}
                placeholder="3"
              />
              <FieldError field="yearsInOperation" message={errors.yearsInOperation} />
            </div>
            <div className="form-field">
              <label htmlFor="monthsInOperation">Months</label>
              <NumericInput
                field="monthsInOperation"
                mode="integer"
                min={0}
                max={LIMITS.monthsInOperation.max}
                value={form.monthsInOperation}
                error={errors.monthsInOperation}
                onChange={setNumber('monthsInOperation')}
                placeholder="6"
              />
              <p className="field-hint">On top of the years. Trading 8 months? Leave years 0.</p>
              <FieldError field="monthsInOperation" message={errors.monthsInOperation} />
            </div>
          </div>
        </div>

        <div className="form-two-col">
          <div className="form-field">
            <label htmlFor="numberOfEmployees">Number of employees</label>
            <NumericInput
              field="numberOfEmployees"
              mode="integer"
              min={1}
              value={form.numberOfEmployees}
              error={errors.numberOfEmployees}
              onChange={setNumber('numberOfEmployees')}
              placeholder="12"
            />
            <FieldError field="numberOfEmployees" message={errors.numberOfEmployees} />
          </div>
        </div>

        <div className="form-field">
          <label htmlFor="bankName">Banking institution</label>
          <select id="bankName" {...fieldErrorAttrs('bankName', errors.bankName)} value={form.bankName} onChange={set('bankName')}>
            <option value="">Select your bank…</option>
            {SA_BANKS.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <FieldError field="bankName" message={errors.bankName} />
        </div>
      </div>

      <div className="wizard-nav">
        <button type="button" className="btn btn-ghost" onClick={onBack}>← Back</button>
        <SaveDraftButton onClick={() => onSaveDraft(buildSnapshot())} saving={savingDraft} />
        <button type="button" className="btn btn-primary" onClick={handleNext}>Continue →</button>
      </div>
    </div>
  )
}

// ----------------------------------------------------------------
// Step 3 — Loan Details
// ----------------------------------------------------------------
function Step3({
  initial,
  loanProduct,
  onNext,
  onBack,
  onSaveDraft,
  onAutosave,
  savingDraft,
}: {
  initial: Step3Data | null
  loanProduct: LoanProduct | undefined
  onNext: (d: Step3Data) => void
  onBack: () => void
  onSaveDraft: (d: Step3Data) => void
  onAutosave: (d: Step3Data) => void
  savingDraft: boolean
}) {
  const { setCalculator } = useCalculator()
  const [purpose, setPurpose] = useState(initial?.purpose ?? '')
  const [loanPurposeCategory, setLoanPurposeCategory] = useState(initial?.loanPurposeCategory ?? '')
  const [errors, setErrors] = useState<Partial<Record<keyof Step3Data, string>>>({})

  const purposeWords = countWords(purpose)
  // fieldErrorAttrs sets aria-describedby to the error id alone, which would
  // hide the word counter from a screen reader at exactly the moment it is most
  // useful. Spread this after it to name both, in reading order.
  const purposeDescribedBy = {
    'aria-describedby': errors.purpose ? 'purpose-hint purpose-error' : 'purpose-hint',
  }

  // Keep in sync with calculator context — slider changes go through context
  const { amount, term } = useCalculator()

  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    onAutosave({ requestedAmount: amount, termMonths: term, purpose, loanPurposeCategory })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [purpose, loanPurposeCategory, amount, term])

  function handleAmountChange(v: number) { setCalculator(v, term) }
  function handleTermChange(v: number) { setCalculator(amount, v) }

  function handleNext() {
    if (!loanProduct) return
    const result = createStep3Schema({
      minAmount: loanProduct.minAmount,
      maxAmount: loanProduct.maxAmount,
      minTermMonths: loanProduct.minTermMonths,
      maxTermMonths: loanProduct.maxTermMonths,
    }).safeParse({ requestedAmount: amount, termMonths: term, purpose, loanPurposeCategory })
    if (!result.success) {
      const fieldErrors: Partial<Record<keyof Step3Data, string>> = {}
      for (const issue of result.error.issues) {
        const key = issue.path[0] as keyof Step3Data
        fieldErrors[key] = issue.message
      }
      setErrors(fieldErrors)
      // Without this a rejected "Continue" leaves the screen unchanged and the
      // offending field may be scrolled off above — the user sees nothing happen.
      focusFirstInvalidField(fieldErrors)
      return
    }
    setErrors({})
    onNext(result.data)
  }

  return (
    <div className="wizard-body">
      <h2>Loan Details</h2>
      <p>Adjust the sliders to set your preferred loan amount and repayment term.</p>

      <LoanCalculator
        compact
        showApplyButton={false}
        onAmountChange={handleAmountChange}
        onTermChange={handleTermChange}
      />

      <div className="stack" style={{ marginTop: '1.5rem' }}>
        <div className="form-field">
          <label htmlFor="loanPurposeCategory">How do we fund you?</label>
          <select id="loanPurposeCategory" {...fieldErrorAttrs('loanPurposeCategory', errors.loanPurposeCategory)} value={loanPurposeCategory} onChange={(e) => setLoanPurposeCategory(e.target.value)}>
            <option value="">Select a category…</option>
            {LOAN_PURPOSES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <FieldError field="loanPurposeCategory" message={errors.loanPurposeCategory} />
        </div>

        <div className="form-field">
          <label htmlFor="purpose">
            Tell us more about how you'll use the funds{' '}
            <span className="label-requirement">(minimum {LIMITS.purpose.minWords} words)</span>
          </label>
          <textarea
            id="purpose" {...fieldErrorAttrs('purpose', errors.purpose)}
            {...purposeDescribedBy}
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            rows={6}
            placeholder="e.g. Purchase two new delivery vehicles to expand our logistics capacity…"
            style={{ resize: 'vertical', borderRadius: '12px', width: '100%' }}
          />
          <p
            id="purpose-hint"
            className={purposeWords >= LIMITS.purpose.minWords ? 'field-hint field-hint--met' : 'field-hint'}
          >
            {purposeWords} of {LIMITS.purpose.minWords} words
            {purposeWords >= LIMITS.purpose.minWords ? ' ✓' : ''}
          </p>
          <FieldError field="purpose" message={errors.purpose} />
        </div>
      </div>

      <div className="wizard-nav">
        <button type="button" className="btn btn-ghost" onClick={onBack}>← Back</button>
        <SaveDraftButton
          onClick={() => onSaveDraft({ requestedAmount: amount, termMonths: term, purpose, loanPurposeCategory })}
          saving={savingDraft}
        />
        <button type="button" className="btn btn-primary" onClick={handleNext}>Continue →</button>
      </div>
    </div>
  )
}

// ----------------------------------------------------------------
// Step 4 — Documents
// ----------------------------------------------------------------
function Step4({
  documents,
  docSlots,
  uploading,
  uploads,
  onDismissUpload,
  onUpload,
  onRemove,
  onView,
  onNext,
  onBack,
  onSaveDraft,
  savingDraft,
}: {
  documents: ApplicationDocument[]
  docSlots: DocSlot[]
  uploading: boolean
  uploads: ActiveUpload[]
  onDismissUpload: (id: string) => void
  onUpload: (docType: string, file: File) => void
  onRemove: (doc: ApplicationDocument) => void
  onView: (doc: ApplicationDocument) => void
  onNext: () => void
  onBack: () => void
  onSaveDraft: () => void
  savingDraft: boolean
}) {
  const [checkOpen, setCheckOpen] = useState(false)

  const missing = missingDocTypes(documents, docSlots.map((s) => s.type))
  const uploadedCount = docSlots.length - missing.length
  // docSlots is [] while the requirements query is in flight; without the
  // length check "nothing missing" would be vacuously true and the button
  // would open the review with no documents attached at all.
  const ready = docSlots.length > 0 && missing.length === 0 && !uploading

  // Slots holding fewer files than the label promises (bank statements, vendor
  // quotations). Advisory — see expectedFileCount in lib/requirements.ts.
  const shortfalls: DocumentCheckItem[] = docSlots
    .filter((slot) => slot.expectedCount && slot.expectedCount > 1)
    .map((slot) => ({
      docType: slot.type,
      label: slot.label,
      uploaded: documents.filter((d) => d.docType === slot.type).length,
      expected: slot.expectedCount as number,
    }))
    .filter((item) => item.uploaded < item.expected)

  return (
    <div className="wizard-body">
      <h2>Documents</h2>
      <p>
        Upload all documents below — every document is required before you can submit. Files are saved to your draft as
        you add them.
      </p>

      <div className="screen-notice" role="note">
        <i className="fa-solid fa-circle-info" aria-hidden="true" />
        <span>
          <strong>Accepted formats: PDF or Word (.doc, .docx), up to {DOCUMENT_MAX_SIZE_LABEL} per file.</strong>{' '}
          Photos and scans saved as JPG or PNG are refused. If a scan comes out larger than {DOCUMENT_MAX_SIZE_LABEL},
          scan it again in black and white or at a lower resolution.
        </span>
      </div>

      <div className={`doc-progress-banner${ready ? ' doc-progress-banner--ready' : ''}`}>
        <div className="doc-progress-banner__head">
          <span className="doc-progress-banner__label">
            {uploading
              ? 'Uploading…'
              : ready
                ? 'All required documents uploaded'
                : `${uploadedCount} of ${docSlots.length} documents uploaded`}
          </span>
          <span className="doc-progress-banner__count">{uploadedCount}/{docSlots.length}</span>
        </div>
        <div
          className="doc-progress-banner__track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={docSlots.length}
          aria-valuenow={uploadedCount}
          aria-label="Required documents uploaded"
        >
          <div
            className="doc-progress-banner__fill"
            style={{ width: docSlots.length ? `${(uploadedCount / docSlots.length) * 100}%` : '0%' }}
          />
        </div>
      </div>

      <div className="document-upload-grid">
        {docSlots.map((slot) => {
          const existing = documents.filter((d) => d.docType === slot.type)
          const slotUploads = uploads.filter((u) => u.docType === slot.type)
          const expected = slot.expectedCount
          const short = Boolean(expected && expected > 1 && existing.length < expected)
          return (
            <div key={slot.type} className="doc-slot">
              <div className="doc-slot__head">
                <label style={{ fontWeight: 600, fontSize: '0.9rem' }}>{slot.label}</label>
                {expected && expected > 1 ? (
                  <span className={`doc-slot__count${short ? ' doc-slot__count--short' : ''}`}>
                    {existing.length} of {expected}
                  </span>
                ) : null}
              </div>

              {existing.map((doc) => (
                <div key={doc.id} className="doc-uploaded-row">
                  <span className="doc-uploaded-name">✓ {docFileName(doc.storagePath)}</span>
                  <span className="doc-uploaded-actions">
                    <button type="button" className="link-btn" onClick={() => onView(doc)}>View</button>
                    <button type="button" className="link-btn" onClick={() => onRemove(doc)} disabled={uploading}>Remove</button>
                  </span>
                </div>
              ))}

              {slotUploads.map((upload) => (
                <UploadProgressRow key={upload.id} upload={upload} onDismiss={onDismissUpload} />
              ))}

              {(slot.multiple || existing.length === 0) && (
                <FileDropzone
                  label={existing.length ? 'Add another file' : ''}
                  accept={DOCUMENT_ACCEPT_ATTRIBUTE}
                  multiple={slot.multiple}
                  files={[]}
                  onFilesChange={(files) => files.forEach((f) => onUpload(slot.type, f))}
                  hint={slot.hint}
                />
              )}
            </div>
          )
        })}
      </div>

      <div className="wizard-nav">
        <button type="button" className="btn btn-ghost" onClick={onBack}>← Back</button>
        <SaveDraftButton onClick={onSaveDraft} saving={savingDraft} />
        {/*
          Disabled rather than validated-on-click: the button is the only thing
          on this screen that says whether the set is complete, so it should
          read as unavailable while it is not. The title carries the reason,
          since a disabled button cannot explain itself.
        */}
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setCheckOpen(true)}
          disabled={!ready}
          title={
            uploading
              ? 'Waiting for uploads to finish…'
              : missing.length
                ? `Upload all required documents first — ${missing.length} still missing.`
                : undefined
          }
        >
          Review Application →
        </button>
      </div>

      <DocumentCheckModal
        open={checkOpen}
        shortfalls={shortfalls}
        totalFiles={documents.length}
        onClose={() => setCheckOpen(false)}
        onProceed={() => {
          setCheckOpen(false)
          onNext()
        }}
      />
    </div>
  )
}

// ----------------------------------------------------------------
// Step 5 — Review & Submit
// ----------------------------------------------------------------
function Step5({
  data,
  documents,
  docSlots,
  estimate,
  rateLabel,
  submitting,
  submitError,
  submitFieldErrors,
  onBack,
  onEditStep,
  onViewDoc,
  onOpenConsent,
}: {
  data: WizardFormState
  documents: ApplicationDocument[]
  docSlots: DocSlot[]
  estimate: IndicativeQuote | null
  rateLabel: string
  submitting: boolean
  submitError: string | null
  submitFieldErrors: FieldErrorItem[]
  onBack: () => void
  onEditStep: (step: number) => void
  onViewDoc: (doc: ApplicationDocument) => void
  onOpenConsent: () => void
}) {
  const model = buildReviewModelFromWizard(data, documents, docSlots)
  const blocked = model.missingCount > 0

  return (
    <div className="wizard-body">
      <div className="review-head">
        <div>
          <h2>Review Your Application</h2>
          <p>Please review all details carefully before submitting.</p>
        </div>
        <div className={`review-head__status review-head__status--${blocked ? 'error' : 'ok'}`}>
          <i className={`fa-solid ${blocked ? 'fa-circle-exclamation' : 'fa-circle-check'}`} aria-hidden="true" />
          <span>
            {blocked
              ? 'Not ready to submit'
              : `Ready to submit · ${model.docsProvided} of ${model.docsTotal} documents`}
          </span>
        </div>
      </div>

      <ApplicationReview
        model={model}
        estimate={estimate}
        rateLabel={rateLabel}
        onEditStep={onEditStep}
        onViewDocument={onViewDoc}
      />

      <p className="consent-notice">
        Before your application is saved and sent, you will be asked to review and acknowledge PRDF's
        data privacy (POPIA) consent, policy acknowledgements, and Terms &amp; Conditions.
      </p>
      {submitError && <p className="text-error" role="alert" style={{ marginTop: '0.5rem' }}>{submitError}</p>}
      {submitFieldErrors.length > 0 && (
        <ul className="text-error" style={{ marginTop: '0.25rem', paddingLeft: '1.1rem' }}>
          {submitFieldErrors.map((e) => (
            <li key={e.field}>{e.message}</li>
          ))}
        </ul>
      )}
      {blocked && (
        <p className="text-error" role="alert" style={{ marginTop: '0.5rem' }}>
          Upload all required documents before submitting.
        </p>
      )}

      <div className="wizard-nav">
        <button type="button" className="btn btn-ghost" onClick={onBack} disabled={submitting}>← Back</button>
        <button
          type="button"
          className={`btn btn-primary${submitting ? ' btn-loading' : ''}`}
          onClick={onOpenConsent}
          disabled={submitting || blocked}
        >
          {submitting ? '' : 'Submit Application'}
        </button>
      </div>
    </div>
  )
}
