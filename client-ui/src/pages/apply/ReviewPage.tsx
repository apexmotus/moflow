import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import type { FieldError as FieldErrorItem } from '../../lib/api'
import { CONSENT_ITEMS, CONSENT_SECTIONS, CONSENT_VERSION, type ConsentPayload, type ConsentSection } from '../../features/consent/consentItems'
import { slaClock, formatDueDate } from '../../../../packages/domain/sla'
import { activeTenant } from '../../../../packages/tenant-config'
import { BottomSheet } from '../../../../packages/ui-kit/components/BottomSheet'
import { Button } from '../../../../packages/ui-kit/components/Button'
import { CheckboxCard } from '../../../../packages/ui-kit/components/CheckboxCard'
import { Icon } from '../../../../packages/ui-kit/components/Icon'
import { SummaryCard } from '../../../../packages/ui-kit/components/SummaryCard'
import { CardSkeleton } from '../../../../packages/ui-kit/components/Skeletons'
import { useToast } from '../../components/shared/ToastProvider'
import { useDraft } from '../../features/applications/ApplyLayout'
import { chapterErrors, chapterLabels, chapterOfField, type ChapterId } from '../../features/applications/chapters'
import { incompleteDocTypes } from '../../features/applications/requiredDocuments'
import { buildReviewModelFromApplication, buildReviewModelFromWizard } from '../../features/applications/reviewModel'
import { groupDigits } from '../../features/quote/quoteRules'
import { ApplyFrame, useApplyNav } from './ApplyFrame'

/** The three agreement cards (spec Screen 7), each recording a whole section. */
const AGREEMENTS: { section: ConsentSection; title: string }[] = [
  { section: 'POPIA', title: 'Use of my information (POPIA)' },
  { section: 'Policy', title: 'Lender policies' },
  { section: 'Terms', title: 'Declaration' },
]

const promptsFor = (section: ConsentSection) => CONSENT_ITEMS.filter((i) => i.section === section)

const rand = (n: number | null | undefined) => (n == null ? '—' : `R ${groupDigits(n)}`)
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function operating(years: number | null, months: number | null): string {
  if (years == null) return '—'
  return months ? `${plural(years, 'year')} ${plural(months, 'month')}` : plural(years, 'year')
}

/** Screen 7 · Review & submit, and the read-only view of a submitted application. */
export function ReviewPage() {
  const draft = useDraft()
  const nav = useApplyNav()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const labels = chapterLabels(activeTenant().wizard.chapters)
  const [agreed, setAgreed] = useState<Record<ConsentSection, boolean>>({ POPIA: false, Policy: false, Terms: false })
  const [reading, setReading] = useState<ConsentSection | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrorItem[]>([])

  const { readOnly, application, documents, docSlots, requiredDocTypes, requirementsReady } = draft
  const data = draft.state.data
  const model =
    readOnly && application
      ? buildReviewModelFromApplication(application, documents, docSlots)
      : buildReviewModelFromWizard(data, documents, docSlots)

  const ctx = { product: draft.loanProduct, docs: documents, requiredTypes: requiredDocTypes }
  const unfinished = (['business', 'money'] as ChapterId[]).filter((c) => chapterErrors(c, data, ctx).length > 0)
  const missingDocs = requirementsReady ? incompleteDocTypes(requiredDocTypes, documents).length : 0
  const allAgreed = AGREEMENTS.every((a) => agreed[a.section])

  async function submit() {
    setSubmitting(true)
    setSubmitError(null)
    setFieldErrors([])
    // Every key in every section: the same record ConsentModal sent.
    const payload: ConsentPayload = {
      version: CONSENT_VERSION,
      items: CONSENT_ITEMS.map((i) => ({ key: i.key, section: i.section, prompt: i.prompt, answer: true })),
    }
    const result = await draft.submit(payload)
    if (!result.ok) {
      setSubmitError(result.error)
      setFieldErrors(result.fieldErrors)
      setSubmitting(false)
      return
    }
    let due: string | null = null
    try {
      const clock = slaClock(await draft.fetchHistory(result.appId))
      due = clock.dueAt ? formatDueDate(clock.dueAt) : null
    } catch {
      // The toast just leaves the date out.
    }
    queryClient.invalidateQueries({ queryKey: ['home-applications'] })
    queryClient.invalidateQueries({ queryKey: ['applications'] })
    queryClient.invalidateQueries({ queryKey: ['draft-documents', result.appId] })
    queryClient.invalidateQueries({ queryKey: ['progress-applications'] })
    toast.push(
      due ? `Application submitted. We aim to pay out by ${due} if you're approved.` : 'Application submitted.',
      'success',
    )
    navigate('/home')
  }

  const submittedOn = application?.submittedAt
    ? new Date(application.submittedAt).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })
    : null

  // ---- Footer, evaluated in the plan's order (§4.7) ----
  let status: React.ReactNode = null
  let footer: React.ReactNode
  let footerNote: React.ReactNode = null
  if (readOnly) {
    footer = (
      <Button as="link" to="/home" size="lg" fullWidth>
        Back to My funding
      </Button>
    )
  } else if (unfinished.length) {
    status = (
      <div className="review-status review-status--pending" role="status">
        <p>Finish these first:</p>
        <ul>
          {unfinished.map((c) => (
            <li key={c}>
              <Link to={nav.href(c)}>{labels[c]}</Link>
            </li>
          ))}
        </ul>
      </div>
    )
    footer = (
      <Button size="lg" fullWidth disabled>
        Submit application
      </Button>
    )
  } else if (!requirementsReady || missingDocs > 0) {
    status = requirementsReady ? (
      <p id="review-docs-status" className="review-status review-status--pending" role="status">
        Add the {plural(missingDocs, 'missing document')} to submit. Everything else is ready.
      </p>
    ) : null
    footer = (
      <>
        <Button size="lg" fullWidth onClick={() => nav.go('documents')}>
          Add missing documents
        </Button>
        {/* aria-disabled, not disabled: it stays focusable and says why. */}
        <Button
          variant="secondary"
          size="lg"
          fullWidth
          aria-disabled="true"
          aria-describedby="review-docs-status"
          className="is-aria-disabled"
          onClick={(e) => e.preventDefault()}
        >
          Submit application
        </Button>
      </>
    )
  } else if (!allAgreed) {
    footer = (
      <Button size="lg" fullWidth disabled>
        Submit application
      </Button>
    )
    footerNote = 'Tick all three to submit.'
  } else {
    footer = (
      <Button size="lg" fullWidth loading={submitting} onClick={() => void submit()}>
        Submit application
      </Button>
    )
  }

  const errorBlock =
    submitError || fieldErrors.length ? (
      <div className="review-status review-status--error" role="alert">
        {submitError ? <p>{submitError}</p> : null}
        {fieldErrors.length ? (
          <ul>
            {fieldErrors.map((e) => {
              const chapter = chapterOfField(e.field)
              return (
                <li key={e.field + e.message}>
                  {chapter ? <Link to={nav.href(chapter)}>{e.message}</Link> : e.message}
                </li>
              )
            })}
          </ul>
        ) : null}
      </div>
    ) : null

  const business = model.business
  const fin = model.financials

  return (
    <ApplyFrame
      route="review"
      heading={readOnly ? 'Your application' : 'Check everything once'}
      sub={readOnly && submittedOn ? `Submitted on ${submittedOn}` : undefined}
      footer={footer}
      footerNote={footerNote}
      beforeFooter={
        <>
          {errorBlock}
          {status}
        </>
      }
    >
      <div className="review-cards">
        <SummaryCard
          title={labels.business}
          editTo={readOnly ? undefined : nav.href('business')}
          rows={[
            { label: 'Business name', value: business?.businessName || '—' },
            { label: 'CIPC number', value: business?.registrationNo || '—' },
            { label: 'Industry', value: business?.industry || '—' },
            { label: 'Years in operation', value: operating(fin?.yearsInOperation ?? null, fin?.monthsInOperation ?? null) },
          ]}
        />
        <SummaryCard
          title={labels.money}
          editTo={readOnly ? undefined : nav.href('money')}
          rows={[
            {
              label: 'Funding',
              value: <span className="ui-money">{`${rand(model.loan.amount)} · ${plural(model.loan.term, 'month')}`}</span>,
            },
            { label: 'For', value: model.loan.category || '—' },
            { label: 'Monthly revenue', value: <span className="ui-money">{rand(fin?.monthlyRevenue)}</span> },
            { label: 'Bank', value: fin?.bankName || '—' },
          ]}
        />
        <SummaryCard title={labels.documents} editTo={readOnly ? undefined : nav.href('documents')} rows={[]}>
          {!requirementsReady && !readOnly ? (
            <CardSkeleton />
          ) : (
            <>
              <p className="review-docs">
                {/* Draft: the B1 count, matching "Still needed". Submitted: what was attached. */}
                Uploaded {readOnly ? model.docsProvided : model.docsTotal - missingDocs} of {model.docsTotal}
              </p>
              {!readOnly && missingDocs > 0 ? (
                <p className="review-docs review-docs--pending">
                  <Icon name="clock" /> Still needed: {plural(missingDocs, 'document')}
                </p>
              ) : null}
            </>
          )}
        </SummaryCard>
      </div>

      {readOnly ? null : (
        <fieldset className="review-agreement">
          <legend>
            <h2>Your agreement</h2>
          </legend>
          {AGREEMENTS.map(({ section, title }) => {
            const count = promptsFor(section).length
            return (
              <CheckboxCard
                key={section}
                field={`consent-${section}`}
                title={title}
                checked={agreed[section]}
                onChange={(v) => setAgreed((prev) => ({ ...prev, [section]: v }))}
                action={
                  <button type="button" className="ui-link-button" onClick={() => setReading(section)}>
                    Read all {count}
                    <span className="ui-visually-hidden"> {title} statements</span>
                  </button>
                }
              />
            )
          })}
        </fieldset>
      )}

      <BottomSheet
        open={reading !== null}
        onClose={() => setReading(null)}
        title={CONSENT_SECTIONS.find((s) => s.id === reading)?.title ?? ''}
      >
        <ol className="review-prompts">
          {reading ? promptsFor(reading).map((i) => <li key={i.key}>{i.prompt}</li>) : null}
        </ol>
      </BottomSheet>
    </ApplyFrame>
  )
}
