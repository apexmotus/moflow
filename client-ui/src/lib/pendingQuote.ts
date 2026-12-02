/**
 * Handing the quote from sign-up to the first signed-in load (plan README §4, B7).
 *
 * When sign-up returns a session, the draft is created straight away. When it
 * doesn't (email confirmation on), the quote waits here until the applicant
 * confirms and signs in. localStorage, not sessionStorage: the confirmation
 * link usually opens a new tab.
 */
import type { EligibilityAnswers } from '../contexts/CalculatorContext'
import { createApplicationsUseCases } from '../logic/usecases/applications'
import { CONSENT_VERSION } from '../features/consent/consentItems'

const KEY = 'moflow_pending_quote'
const DAY_MS = 24 * 60 * 60 * 1000

export type PendingQuote = {
  amount: number
  term: number
  eligibility: EligibilityAnswers
  /** When the POPIA box on Screen 3 was ticked. */
  consentAt: string
  savedAt: string
}

/** The consent sentence shown on Screen 3. Recorded verbatim with the consent row. */
export const POPIA_CONSENT_PROMPT =
  'I agree that my information may be processed to assess my application, as set out in the privacy notice (POPIA).'

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const storage = (): StorageLike | null => {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function savePendingQuote(q: Omit<PendingQuote, 'savedAt'>, store: StorageLike | null = storage()): void {
  try {
    store?.setItem(KEY, JSON.stringify({ ...q, savedAt: new Date().toISOString() }))
  } catch {
    // Storage full or blocked: the applicant re-enters the quote. Not fatal.
  }
}

/** Read once and remove. Anything older than maxAgeDays is dropped. */
export function takePendingQuote(
  maxAgeDays = 7,
  store: StorageLike | null = storage(),
  now: Date = new Date(),
): PendingQuote | null {
  try {
    const raw = store?.getItem(KEY)
    if (!raw) return null
    store?.removeItem(KEY)
    const q = JSON.parse(raw) as PendingQuote
    if (typeof q.amount !== 'number' || typeof q.term !== 'number' || typeof q.savedAt !== 'string') return null
    if (now.getTime() - Date.parse(q.savedAt) > maxAgeDays * DAY_MS) return null
    return q
  } catch {
    return null
  }
}

/**
 * Create the applicant's draft from the quote, or fill in the one they already
 * have (one active draft per client). Returns the draft id.
 */
export async function createDraftFromQuote(
  token: string,
  q: Omit<PendingQuote, 'savedAt'>,
): Promise<string> {
  const applications = createApplicationsUseCases(token)
  const step3 = { requestedAmount: q.amount, termMonths: q.term, purpose: '', loanPurposeCategory: '' }

  const existing = await applications.getMyDraft()
  let draftId: string
  if (existing) {
    const detail = await applications.getApplication(existing.id)
    const ds = (detail.draftState ?? {}) as Record<string, unknown>
    const saved = await applications.saveDraft(existing.id, {
      requestedAmount: q.amount,
      termMonths: q.term,
      purpose: detail.purpose ?? '',
      currentStep: detail.currentStep ?? 1,
      draftState: { ...ds, step3: { ...((ds.step3 as object) ?? {}), requestedAmount: q.amount, termMonths: q.term }, eligibility: q.eligibility },
    })
    draftId = saved.id
  } else {
    const saved = await applications.saveDraft(null, {
      requestedAmount: q.amount,
      termMonths: q.term,
      purpose: '',
      currentStep: 1,
      draftState: { step1: null, step2: null, step3, currentStep: 1, eligibility: q.eligibility },
    })
    draftId = saved.id
  }

  // One consent row now; the full set is recorded again at submit, as before.
  await applications.recordConsent(draftId, {
    version: CONSENT_VERSION,
    items: [{ key: 'popia_processing', section: 'POPIA', prompt: POPIA_CONSENT_PROMPT, answer: true }],
  })
  return draftId
}
