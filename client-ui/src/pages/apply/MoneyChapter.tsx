import { useState } from 'react'
import { LIMITS, countWords } from '../../../../packages/domain/constraints'
import { LOAN_PURPOSES, SA_BANKS } from '../../../../packages/domain/purposes'
import { BottomSheet } from '../../../../packages/ui-kit/components/BottomSheet'
import { Button } from '../../../../packages/ui-kit/components/Button'
import { Icon } from '../../../../packages/ui-kit/components/Icon'
import { MoneyField } from '../../../../packages/ui-kit/components/MoneyField'
import { QuoteCard } from '../../../../packages/ui-kit/components/QuoteCard'
import { SelectField } from '../../../../packages/ui-kit/components/SelectField'
import { TextArea } from '../../../../packages/ui-kit/components/TextArea'
import { TextField } from '../../../../packages/ui-kit/components/TextField'
import { useDraft } from '../../features/applications/ApplyLayout'
import { sliceOf } from '../../features/applications/chapters'
import { QuoteForm } from '../../features/quote/QuoteForm'
import { useQuote } from '../../features/quote/useQuote'
import { ApplyFrame, useApplyNav, useChapterErrors } from './ApplyFrame'

/** A stored value the list no longer offers stays selectable, so it isn't lost. */
function withStored(options: readonly string[], value: string): readonly string[] {
  return value && !options.includes(value) ? [...options, value] : options
}

/** Screen 5 · Chapter 2: the funding and the business's finances. */
export function MoneyChapter() {
  const draft = useDraft()
  const nav = useApplyNav()
  const { errors, validate } = useChapterErrors('money')
  const [changing, setChanging] = useState(false)
  const s1 = sliceOf(draft.state.data, 'step1')
  const s2 = sliceOf(draft.state.data, 'step2')
  const s3 = sliceOf(draft.state.data, 'step3')
  const set = draft.setField
  const quoteError = errors.requestedAmount ?? errors.termMonths

  async function next() {
    if (!validate()) return
    await draft.saveNow()
    nav.go('documents')
  }

  return (
    <ApplyFrame
      route="money"
      heading="The funding and your finances"
      footer={
        <Button size="lg" fullWidth iconRight="chevron-right" onClick={() => void next()}>
          Continue to Documents
        </Button>
      }
    >
      <div className="apply-form">
        {/* The target for focusFirstInvalidField when the quote is out of range. */}
        <div id="requestedAmount" tabIndex={-1} className="apply-form__quote">
          <QuoteCard amount={s3.requestedAmount} termMonths={s3.termMonths} onChange={() => setChanging(true)} />
          {quoteError ? (
            <p className="ui-field__error" role="alert">
              <Icon name="alert" /> {quoteError}. Use Change to pick a new amount or term.
            </p>
          ) : null}
        </div>
        <SelectField
          field="loanPurposeCategory"
          label="What is the funding for?"
          options={withStored(LOAN_PURPOSES, s3.loanPurposeCategory)}
          value={s3.loanPurposeCategory}
          error={errors.loanPurposeCategory}
          onChange={(v) => set('loanPurposeCategory', v)}
        />
        <TextArea
          field="purpose"
          label="How will you use it?"
          rows={5}
          maxLength={LIMITS.purpose.maxLength}
          counter={{ value: countWords(s3.purpose), min: LIMITS.purpose.minWords, unit: 'words' }}
          value={s3.purpose}
          error={errors.purpose}
          onChange={(e) => set('purpose', e.target.value)}
        />
        <MoneyField
          field="monthlyRevenue"
          label="Average monthly revenue"
          value={s2.monthlyRevenue}
          error={errors.monthlyRevenue}
          onChange={(v) => set('monthlyRevenue', v as number)}
        />
        <SelectField
          field="bankName"
          label="Business bank"
          options={withStored(SA_BANKS, s2.bankName)}
          value={s2.bankName}
          error={errors.bankName}
          placeholder="Choose your bank"
          onChange={(v) => set('bankName', v)}
        />
        <TextField
          field="sarsTaxPin"
          label="SARS tax pin"
          helper="Find it on SARS eFiling under Tax Compliance Status."
          value={s1.sarsTaxPin}
          error={errors.sarsTaxPin}
          onChange={(e) => set('sarsTaxPin', e.target.value)}
        />
      </div>

      {changing ? (
        <ChangeQuoteSheet
          amount={s3.requestedAmount}
          term={s3.termMonths}
          onClose={() => setChanging(false)}
          onUse={(amount, term) => {
            draft.setQuote(amount, term)
            setChanging(false)
          }}
        />
      ) : null}
    </ApplyFrame>
  )
}

/**
 * Screen 1's form on a local copy of the quote: "Use this quote" writes it,
 * closing the sheet any other way throws it away. Mounted only while open so
 * each opening starts from the saved quote.
 */
function ChangeQuoteSheet({ amount, term, onClose, onUse }: { amount: number; term: number; onClose: () => void; onUse: (amount: number, term: number) => void }) {
  const [local, setLocal] = useState({ amount, term })
  const quote = useQuote({
    amount: local.amount,
    term: local.term,
    hasInteracted: true,
    setCalculator: (a, t) => setLocal({ amount: a, term: t }),
  })
  const canUse = quote.validation.ok && quote.amount != null

  return (
    <BottomSheet
      open
      onClose={onClose}
      title="Change your quote"
      footer={
        <div className="apply-sheet__actions">
          <Button size="lg" fullWidth disabled={!canUse} onClick={() => quote.amount != null && onUse(quote.amount, quote.term)}>
            Use this quote
          </Button>
          <Button variant="text" fullWidth onClick={onClose}>
            Cancel
          </Button>
        </div>
      }
    >
      <QuoteForm quote={quote} idPrefix="change" />
    </BottomSheet>
  )
}
