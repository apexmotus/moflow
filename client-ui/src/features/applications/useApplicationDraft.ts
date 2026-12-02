import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import type { ApplicationDetails, ApplicationDocument, CreateApplicationInput, FieldError as FieldErrorItem, StatusHistoryItem } from '../../lib/api'
import { ApiError } from '../../lib/api'
import { useCalculator } from '../../contexts/CalculatorContext'
import { useToast } from '../../components/shared/ToastProvider'
import type { ActiveUpload } from '../../components/shared/UploadProgressRow'
import {
  useActiveLoanProduct,
  useDocumentRequirements,
  type DocumentRequirement,
  type LoanProduct,
} from '../../../../packages/client-core/useLoanProduct'
import { DOCUMENT_LABELS, expectedFileCount } from '../../lib/requirements'
import { normalisePurposeCategory } from '../../../../packages/domain/purposes'
import { createApplicationsUseCases } from '../../logic/usecases/applications'
import { createDocumentsUseCases } from '../../logic/usecases/documents'
import { createDraftFromQuote, takePendingQuote } from '../../lib/pendingQuote'
import type { ConsentPayload } from '../consent/consentItems'
import type { DocSlot } from './reviewModel'
import type { Step1Data, Step2Data, Step3Data, WizardFormState } from './validation'
import { applyField, type AllFields, type FieldKey } from './chapters'
import { incompleteDocTypes, requiredForSubmission, sortByDocumentOrder } from './requiredDocuments'

/**
 * The application draft: hydration, autosave, documents and submit.
 *
 * Lifted out of ApplyPage unchanged (client portal plan, phase 4a) so the
 * chapter routes can share one instance through ApplyLayout. Because the hook
 * lives above the routes, moving between chapters never re-hydrates or
 * re-creates the draft.
 *
 * Phase 4b added: the save state and its retry, `setField`/`setQuote` for the
 * chapter screens, cancellable uploads, read-only mode for a submitted
 * application (`?id=`), and the stricter document rule (B1).
 */

export type SaveState = 'idle' | 'saving' | 'saved' | 'error'

/** Autosave retry delays after a failure; the last repeats. */
const RETRY_DELAYS_MS = [2000, 5000, 15000, 30000]

export function missingDocTypes(documents: ApplicationDocument[], requiredTypes: string[]): string[] {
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
export type WizardState = {
  currentStep: number
  data: WizardFormState
}

export type WizardAction =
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

export type SaveOptions = { exit?: boolean; silent?: boolean }

export type SubmitResult =
  | { ok: true; appId: string }
  | { ok: false; error: string; fieldErrors: FieldErrorItem[] }

export type DraftApi = {
  hydrating: boolean
  draftId: string | null
  /** The loaded application, when there is one. */
  application: ApplicationDetails | null
  /** A submitted (non-Draft) application, opened through ?id=. Nothing saves. */
  readOnly: boolean
  /** False until the document requirements have loaded. */
  requirementsReady: boolean
  saveState: SaveState
  state: WizardState
  dispatch: React.Dispatch<WizardAction>
  loanProduct: LoanProduct | undefined
  docRequirements: DocumentRequirement[]
  docSlots: DocSlot[]
  documents: ApplicationDocument[]
  requiredDocTypes: string[]
  uploads: ActiveUpload[]
  savingDraft: boolean
  savedTick: boolean
  discarding: boolean
  saveProgress(data: WizardFormState, currentStep: number, opts?: SaveOptions): Promise<string | null>
  scheduleAutosave(stepNum: number, snapshot: Step1Data | Step2Data | Step3Data): void
  saveNow(): Promise<string | null>
  /** Write one field into the slice it's stored in, and autosave. */
  setField<K extends FieldKey>(key: K, value: AllFields[K]): void
  /** New amount and term from the Change sheet. */
  setQuote(amount: number, term: number): void
  /** The old step number (1–5) written as currentStep on the next save. */
  setRouteStep(step: number): void
  cancelUpload(uploadId: string): void
  retryUpload(uploadId: string): void
  /** True once the file is stored and confirmed. */
  uploadDoc(docType: string, file: File): Promise<boolean>
  dismissUpload(uploadId: string): void
  removeDoc(doc: ApplicationDocument): Promise<void>
  viewDoc(doc: ApplicationDocument): Promise<void>
  discardDraft(): Promise<void>
  submit(consent: ConsentPayload): Promise<SubmitResult>
  /** Status history, for the 5-day clock after submit. */
  fetchHistory(appId: string): Promise<StatusHistoryItem[]>
}

export function useApplicationDraft(session: Session): DraftApi {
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
  const requirementsQuery = useDocumentRequirements(loanProduct?.id, session.access_token)
  const docRequirements = requirementsQuery.data ?? []
  // Only what blocks submission (B1 aside): later-status rows are the hub's.
  const docSlots: DocSlot[] = sortByDocumentOrder(requiredForSubmission(docRequirements)).map((req) => ({
    type: req.docType,
    label: DOCUMENT_LABELS[req.docType]?.label ?? req.docType,
    hint: DOCUMENT_LABELS[req.docType]?.hint ?? '',
    multiple: req.allowsMultiple,
    expectedCount: expectedFileCount(req.docType),
  }))
  const requiredDocTypes = docSlots.map((s) => s.type)

  // ---- Draft persistence (save & resume) ----
  // ?id= is the read-only review of a submitted application.
  const draftParam = searchParams.get('draft') ?? searchParams.get('id')
  const [draftId, setDraftId] = useState<string | null>(draftParam)
  const [hydrating, setHydrating] = useState(true)
  const [savingDraft, setSavingDraft] = useState(false)
  const [savedTick, setSavedTick] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const [application, setApplication] = useState<ApplicationDetails | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  // In-flight uploads, keyed by a client-side id. A list rather than a single
  // boolean: the dropzone accepts a multi-file drop, so several PUTs can be
  // open at once and each needs its own bar.
  const [uploads, setUploads] = useState<ActiveUpload[]>([])
  // Serialize saves so rapid autosaves never race the "one active draft" index:
  // each save waits for the previous and reuses the id it established.
  const draftIdRef = useRef<string | null>(draftParam)
  const saveChain = useRef<Promise<string | null>>(Promise.resolve(draftParam))
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // The save a pending debounce will run, so saveNow() can run it early.
  const pendingSave = useRef<(() => Promise<string | null>) | null>(null)
  // The latest data, ahead of the reducer: two edits inside one render (or a
  // save fired from a timer) must not merge onto a stale snapshot.
  const dataRef = useRef<WizardFormState>(state.data)
  const routeStep = useRef(1)
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const retryAttempt = useRef(0)
  const uploadControls = useRef(new Map<string, { controller: AbortController; file: File }>())
  const readOnly = Boolean(application && application.status !== 'Draft')
  // Dispatches from outside setField (the old wizard's Continue) catch up here.
  useEffect(() => {
    dataRef.current = state.data
  }, [state.data])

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
        const stored = ds.step3 as Step3Data | undefined
        const step3: Step3Data = stored
          ? { ...stored, loanPurposeCategory: normalisePurposeCategory(stored.loanPurposeCategory) }
          : { requestedAmount: detail.requestedAmount, termMonths: detail.termMonths, purpose: '', loanPurposeCategory: '' }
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
        dataRef.current = data
        setApplication(detail)
        if (detail.status === 'Draft') setSaveState('saved')
        draftIdRef.current = id
        setDraftId(id)
        saveChain.current = Promise.resolve(id)
        if (draftParam !== id && detail.status === 'Draft') {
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
    opts: SaveOptions = {}
  ): Promise<string | null> {
    if (readOnly) return draftIdRef.current
    // Don't create a junk draft when nothing meaningful has been entered yet.
    if (!draftIdRef.current && !hasMeaningfulData(data) && !documents.length) {
      if (!opts.silent) toast.push('Add a few details before saving.', 'info')
      setSaveState('idle')
      return null
    }
    setSavingDraft(true)
    setSaveState('saving')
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
        setSaveState('saved')
        retryAttempt.current = 0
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
        setSaveState('error')
        scheduleRetry()
        return draftIdRef.current
      }
    })
    saveChain.current = run.catch(() => draftIdRef.current)
    const result = await run
    setSavingDraft(false)
    return result
  }

  // After a failed save, try again with whatever is newest: 2s, 5s, 15s, then
  // every 30s. A new edit resets the backoff (scheduleAutosave).
  function scheduleRetry() {
    if (retryTimer.current) clearTimeout(retryTimer.current)
    const delay = RETRY_DELAYS_MS[Math.min(retryAttempt.current, RETRY_DELAYS_MS.length - 1)]
    retryAttempt.current += 1
    retryTimer.current = setTimeout(() => {
      retryTimer.current = null
      // A debounced save is already queued with newer data; let it run.
      if (pendingSave.current) return
      void saveRef.current(dataRef.current, routeStep.current, { silent: true })
    }, delay)
  }
  // The retry timer outlives the render that set it; it calls the latest
  // saveProgress so the closure sees current documents and searchParams.
  const saveRef = useRef(saveProgress)
  saveRef.current = saveProgress

  // Documents are uploaded straight onto the draft, so ensure one exists first.
  async function ensureDraft(): Promise<string | null> {
    return draftIdRef.current ?? (await saveProgress(dataRef.current, routeStep.current, { silent: true }))
  }

  function dismissUpload(uploadId: string) {
    uploadControls.current.delete(uploadId)
    setUploads((prev) => prev.filter((u) => u.id !== uploadId))
  }

  function cancelUpload(uploadId: string) {
    uploadControls.current.get(uploadId)?.controller.abort()
    dismissUpload(uploadId)
  }

  function retryUpload(uploadId: string) {
    const entry = uploadControls.current.get(uploadId)
    const upload = uploads.find((u) => u.id === uploadId)
    dismissUpload(uploadId)
    if (entry && upload) void uploadDoc(upload.docType, entry.file)
  }

  async function uploadDoc(docType: string, file: File): Promise<boolean> {
    const uploadId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const controller = new AbortController()
    uploadControls.current.set(uploadId, { controller, file })
    setUploads((prev) => [
      ...prev,
      { id: uploadId, docType, fileName: file.name, size: file.size, progress: 0 },
    ])
    try {
      const id = await ensureDraft()
      if (!id) throw new Error('Could not start your draft — please try again.')
      if (controller.signal.aborted) return false
      await documentsUseCases.uploadDocumentFlow(id, docType, file, 'Uploaded', (fraction) => {
        setUploads((prev) => prev.map((u) => (u.id === uploadId ? { ...u, progress: fraction } : u)))
      }, controller.signal)
      await queryClient.invalidateQueries({ queryKey: ['draft-documents', id] })
      // Only drop the row once the persisted document is in the cache —
      // removing it any earlier leaves a frame with neither the bar nor the
      // uploaded file, which reads as the upload having vanished.
      dismissUpload(uploadId)
      return true
    } catch (err) {
      // Cancelled by the applicant: the row is already gone, nothing to say.
      if (controller.signal.aborted) return false
      const message = err instanceof Error ? err.message : 'Upload failed.'
      // Kept in the list (not removed) so the failure stays attached to the
      // slot it belongs to; a toast alone disappears before it is read.
      setUploads((prev) => prev.map((u) => (u.id === uploadId ? { ...u, error: message } : u)))
      toast.push(message, 'error')
      return false
    }
  }

  async function removeDoc(doc: ApplicationDocument) {
    try {
      await documentsUseCases.deleteDocument(doc.applicationId, doc.id)
      await queryClient.invalidateQueries({ queryKey: ['draft-documents', doc.applicationId] })
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not remove the document.', 'error')
    }
  }

  async function viewDoc(doc: ApplicationDocument) {
    try {
      const url = await documentsUseCases.createSignedUrl(doc.applicationId, doc.id)
      window.open(url, '_blank', 'noopener')
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Could not open the document.', 'error')
    }
  }

  // Debounced field-level autosave: persist ~1.4s after the user stops editing.
  function scheduleAutosave(stepNum: number, snapshot: Step1Data | Step2Data | Step3Data) {
    if (readOnly) return
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current)
    if (retryTimer.current) clearTimeout(retryTimer.current)
    retryAttempt.current = 0
    const merged: WizardFormState = { ...dataRef.current }
    if (stepNum === 1) merged.step1 = snapshot as Step1Data
    else if (stepNum === 2) merged.step2 = snapshot as Step2Data
    else if (stepNum === 3) merged.step3 = snapshot as Step3Data
    dataRef.current = merged
    setSavedTick(false)
    // Unsaved from the first keystroke, not just while the request runs.
    setSaveState('saving')
    const run = () => {
      pendingSave.current = null
      // The chapters pass the slice's step; currentStep is the screen's.
      return saveProgress(merged, routeStep.current > 1 ? routeStep.current : stepNum, { silent: true })
    }
    pendingSave.current = run
    autosaveTimer.current = setTimeout(() => void run(), 1400)
  }

  // Run any pending autosave now and wait for every queued save to land.
  async function saveNow(): Promise<string | null> {
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current)
    const pending = pendingSave.current
    if (pending) await pending()
    // Still failing from before: one more go now rather than at the next retry.
    else if (saveState === 'error') await saveProgress(dataRef.current, routeStep.current, { silent: true })
    return saveChain.current.catch(() => draftIdRef.current)
  }

  function setField<K extends FieldKey>(key: K, value: AllFields[K]) {
    const { slice, next } = applyField(dataRef.current, key, value)
    const step = slice === 'step1' ? 1 : slice === 'step2' ? 2 : 3
    dispatch({ type: `SET_STEP${step}` as 'SET_STEP1', payload: next as Step1Data })
    scheduleAutosave(step, next)
  }

  function setQuote(nextAmount: number, nextTerm: number) {
    const current = dataRef.current.step3 ?? { requestedAmount: amount, termMonths: term, purpose: '', loanPurposeCategory: '' }
    const next: Step3Data = { ...current, requestedAmount: nextAmount, termMonths: nextTerm }
    setCalculator(nextAmount, nextTerm)
    dispatch({ type: 'SET_STEP3', payload: next })
    scheduleAutosave(3, next)
  }

  function setRouteStep(step: number) {
    routeStep.current = step
  }

  // Clear any pending autosave on unmount.
  useEffect(() => () => {
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current)
    if (retryTimer.current) clearTimeout(retryTimer.current)
  }, [])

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
      pendingSave.current = null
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

  // Saves the latest data, records consent and submits. Navigation is the
  // caller's: the old wizard goes to /status, the chapters to /home.
  async function submit(consent: ConsentPayload): Promise<SubmitResult> {
    const { step1, step2, step3 } = dataRef.current

    if (!step1 || !step2 || !step3) {
      return { ok: false, error: 'Please complete all steps before submitting.', fieldErrors: [] }
    }

    // Documents are already uploaded onto the draft; just confirm the set is complete.
    if (incompleteDocTypes(requiredDocTypes, documents).length) {
      return { ok: false, error: 'Please upload all required documents before submitting.', fieldErrors: [] }
    }

    try {
      // Persist the latest wizard data onto the client's draft (create if the user
      // never explicitly saved), then attach consent — resuming a draft submits the
      // same row rather than creating a duplicate. Let any in-flight autosave settle
      // first so we submit the same row it created.
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current)
      if (retryTimer.current) clearTimeout(retryTimer.current)
      pendingSave.current = null
      await saveChain.current.catch(() => null)
      const saved = await applicationsUseCases.saveDraft(
        draftIdRef.current,
        buildDraftPayload({ ...dataRef.current, step1, step2, step3 }, 5)
      )
      const appId = saved.id
      draftIdRef.current = appId
      setDraftId(appId)

      await applicationsUseCases.recordConsent(appId, consent)
      await applicationsUseCases.submitApplication(appId)

      queryClient.invalidateQueries({ queryKey: ['applications'] })
      queryClient.invalidateQueries({ queryKey: ['home-applications'] })
      queryClient.invalidateQueries({ queryKey: ['status-applications'] })
      return { ok: true, appId }
    } catch (err) {
      // The server may have rejected specific fields. Those inputs live on
      // other screens and aren't mounted on review, so they can't be
      // highlighted in place — the caller lists them instead.
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Submission failed. Please try again.',
        fieldErrors: err instanceof ApiError ? err.errors : [],
      }
    }
  }

  return {
    hydrating,
    draftId,
    application,
    readOnly,
    requirementsReady: !requirementsQuery.isLoading && Boolean(loanProduct),
    saveState,
    state,
    dispatch,
    loanProduct,
    docRequirements,
    docSlots,
    documents,
    requiredDocTypes,
    uploads,
    savingDraft,
    savedTick,
    discarding,
    saveProgress,
    scheduleAutosave,
    saveNow,
    setField,
    setQuote,
    setRouteStep,
    cancelUpload,
    retryUpload,
    uploadDoc,
    dismissUpload,
    removeDoc,
    viewDoc,
    discardDraft,
    submit,
    fetchHistory: (appId) => applicationsUseCases.getHistory(appId),
  }
}
