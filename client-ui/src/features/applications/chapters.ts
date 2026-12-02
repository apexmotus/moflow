import type { ApplicationDocument } from '../../lib/api'
import { createStep3Schema, step1Schema, step2Schema, type Step1Data, type Step2Data, type Step3Data, type WizardFormState } from './validation'
import { incompleteDocTypes } from './requiredDocuments'
import { getDocumentLabel } from '../../../../packages/domain/documents'

/**
 * The chapter view of the wizard (client portal plan, phase 4 §4.3).
 *
 * The three chapters regroup fields across the stored step slices, but storage
 * doesn't change: every field is read from and written to the slice it has
 * always lived in, so a draft saved by the old 5-step wizard opens here and the
 * other way round. Pure, for test-chapters.mjs.
 */

export type ChapterId = 'business' | 'money' | 'documents'
export type ApplyRoute = ChapterId | 'review'
export const CHAPTER_IDS: ChapterId[] = ['business', 'money', 'documents']

/**
 * `currentStep` is still written as the old 1–5 step, so the old wizard can
 * resume a chapter draft if 4b is rolled back.
 */
export const ROUTE_STEP: Record<ApplyRoute, 1 | 3 | 4 | 5> = { business: 1, money: 3, documents: 4, review: 5 }

const DEFAULT_LABELS: Record<ChapterId, string> = { business: 'Business', money: 'Money', documents: 'Documents' }

/** Labels from the tenant's chapters when it has them. */
export function chapterLabels(chapters?: { id: string; label: string }[]): Record<ChapterId, string> {
  const out = { ...DEFAULT_LABELS }
  for (const c of chapters ?? []) if (c.id in out) out[c.id as ChapterId] = c.label
  return out
}

export type Slice = 'step1' | 'step2' | 'step3'
export type AllFields = Step1Data & Step2Data & Step3Data
export type FieldKey = keyof AllFields

const STEP1_KEYS = Object.keys(step1Schema.shape) as (keyof Step1Data)[]
const STEP2_KEYS = Object.keys(step2Schema.shape) as (keyof Step2Data)[]
const STEP3_KEYS: (keyof Step3Data)[] = ['requestedAmount', 'termMonths', 'purpose', 'loanPurposeCategory']

export const FIELD_SLICE = Object.fromEntries([
  ...STEP1_KEYS.map((k) => [k, 'step1']),
  ...STEP2_KEYS.map((k) => [k, 'step2']),
  ...STEP3_KEYS.map((k) => [k, 'step3']),
]) as Record<FieldKey, Slice>

/** Fields that sit outside the chapter their slice suggests. */
const MONEY_FIELDS = new Set<string>(['sarsTaxPin', 'monthlyRevenue', 'bankName', ...STEP3_KEYS])

/** Which chapter shows a field. Server-only names ('address') map too. */
export function chapterOfField(field: string): ChapterId | null {
  if (MONEY_FIELDS.has(field)) return 'money'
  if (field in FIELD_SLICE || field === 'address') return 'business'
  return null
}

/** The defaults the old Step1/Step2 components started from. */
export function emptySlice(slice: 'step1'): Step1Data
export function emptySlice(slice: 'step2'): Step2Data
export function emptySlice(slice: 'step3'): Step3Data
export function emptySlice(slice: Slice): Step1Data | Step2Data | Step3Data
export function emptySlice(slice: Slice): Step1Data | Step2Data | Step3Data {
  if (slice === 'step1') {
    return {
      businessName: '',
      registrationNo: '',
      industry: '' as Step1Data['industry'],
      addressLine1: '',
      addressLine2: '',
      city: '',
      province: '' as Step1Data['province'],
      country: 'South Africa',
      gender: 'Prefer not to say',
      spatialType: '' as Step1Data['spatialType'],
      isDisabled: false,
      isHdp: false,
      isRural: false,
      isBlackWomenOwned: false,
      // null, not 0: an untouched field is absence (see validation.ts)
      saCitizenshipPercentage: null as unknown as number,
      isDirectorOperational: false,
      cipcRegistered: false,
      sarsTaxPin: '',
      insolventOrDebtReview: false,
    }
  }
  if (slice === 'step2') {
    return {
      monthlyRevenue: null as unknown as number,
      yearsInOperation: null as unknown as number,
      monthsInOperation: null,
      numberOfEmployees: null as unknown as number,
      bankName: '',
    }
  }
  return { requestedAmount: 0, termMonths: 0, purpose: '', loanPurposeCategory: '' }
}

/** A slice with every field present, whatever was stored. */
export function sliceOf<S extends Slice>(data: WizardFormState, slice: S): NonNullable<WizardFormState[S]> {
  return { ...emptySlice(slice), ...(data[slice] ?? {}) } as NonNullable<WizardFormState[S]>
}

/**
 * The slice a field edit produces. The old Step1 kept `isRural` in step with
 * the spatial classification, so this does too.
 */
export function applyField<K extends FieldKey>(data: WizardFormState, key: K, value: AllFields[K]) {
  const slice = FIELD_SLICE[key]
  const next: Record<string, unknown> = { ...sliceOf(data, slice), [key]: value }
  if (key === 'spatialType') next.isRural = value === 'Rural'
  return { slice, next: next as unknown as Step1Data | Step2Data | Step3Data }
}

export type FieldIssue = { field: string; message: string }

export type ProductLimits = {
  minAmount: number
  maxAmount: number
  minTermMonths: number
  maxTermMonths: number
}

export type ChapterContext = {
  product?: ProductLimits
  docs: ApplicationDocument[]
  /** Doc types required before submit (requiredForSubmission). */
  requiredTypes: string[]
}

const BUSINESS_STEP1 = step1Schema.pick({
  businessName: true,
  registrationNo: true,
  industry: true,
  addressLine1: true,
  city: true,
  province: true,
  country: true,
  spatialType: true,
  gender: true,
  saCitizenshipPercentage: true,
})
const BUSINESS_STEP2 = step2Schema.pick({ yearsInOperation: true, monthsInOperation: true, numberOfEmployees: true })
const MONEY_STEP2 = step2Schema.pick({ monthlyRevenue: true, bankName: true })
const MONEY_STEP1 = step1Schema.pick({ sarsTaxPin: true })

type Parseable = { safeParse(v: unknown): { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } } }

function issuesOf(schema: Parseable, value: unknown): FieldIssue[] {
  const result = schema.safeParse(value)
  if (result.success || !result.error) return []
  return result.error.issues.map((i) => ({ field: String(i.path[0]), message: i.message }))
}

/** First message per field, in schema order. */
function dedupe(issues: FieldIssue[]): FieldIssue[] {
  const seen = new Set<string>()
  return issues.filter((i) => (seen.has(i.field) ? false : (seen.add(i.field), true)))
}

export function chapterErrors(chapter: ChapterId, data: WizardFormState, ctx: ChapterContext): FieldIssue[] {
  if (chapter === 'business') {
    return dedupe([
      ...issuesOf(BUSINESS_STEP1, sliceOf(data, 'step1')),
      ...issuesOf(BUSINESS_STEP2, sliceOf(data, 'step2')),
    ])
  }
  if (chapter === 'money') {
    const s3 = sliceOf(data, 'step3')
    // Without the product the amount and term can't be checked; they come
    // from the quote, so they're normally in range anyway.
    const step3 = createStep3Schema(ctx.product ?? { minAmount: 0, maxAmount: Infinity, minTermMonths: 0, maxTermMonths: Infinity })
    const quote = ctx.product ? step3.pick({ requestedAmount: true, termMonths: true }) : null
    return dedupe([
      ...(quote ? issuesOf(quote, s3) : []),
      ...issuesOf(step3.pick({ loanPurposeCategory: true, purpose: true }), s3),
      ...issuesOf(MONEY_STEP2, sliceOf(data, 'step2')),
      ...issuesOf(MONEY_STEP1, sliceOf(data, 'step1')),
    ])
  }
  return incompleteDocTypes(ctx.requiredTypes, ctx.docs).map((t) => ({
    field: t,
    message: `${getDocumentLabel(t)} is still needed`,
  }))
}

/** The first chapter with anything left to do, else review. */
export function firstIncomplete(data: WizardFormState, ctx: ChapterContext): ApplyRoute {
  return CHAPTER_IDS.find((c) => chapterErrors(c, data, ctx).length > 0) ?? 'review'
}
