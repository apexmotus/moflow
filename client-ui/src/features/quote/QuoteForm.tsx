import { formatRand } from '../../lib/loanCalc'
import { MoneyField } from '../../../../packages/ui-kit/components/MoneyField'
import { ChoiceChips } from '../../../../packages/ui-kit/components/ChoiceChips'
import { Button } from '../../../../packages/ui-kit/components/Button'
import { CardSkeleton } from '../../../../packages/ui-kit/components/Skeletons'
import { AMOUNT_STEP, groupDigits } from './quoteRules'
import type { UseQuote } from './useQuote'

type QuoteFormProps = {
  quote: UseQuote
  /** Prefix for DOM ids, when two forms could share a page (phase 4's Change sheet). */
  idPrefix?: string
}

/**
 * Amount, term and the live estimate (redesign spec Screen 1). Also reused by
 * phase 4's "Change" sheet, so it holds no page chrome and no main button.
 */
export function QuoteForm({ quote, idPrefix }: QuoteFormProps) {
  const { ready, error, retry, product, pricing, amount, term, setAmount, setTerm, termOptions, validation, estimate } = quote

  if (error && !ready) {
    return (
      <div className="ui-inline-error" role="alert">
        <p>We couldn't load the loan details.</p>
        <Button variant="secondary" onClick={retry}>
          Retry
        </Button>
      </div>
    )
  }
  if (!ready || !product || !pricing) return <CardSkeleton />

  // The slider can only show values in range; it never overwrites what was typed.
  const sliderValue = Math.min(Math.max(amount ?? product.minAmount, product.minAmount), product.maxAmount)
  const showError = !validation.ok && validation.message ? validation.message : undefined
  const dash = '—'

  return (
    <div className="quote-form">
      <div className="quote-form__amount">
        <MoneyField
          field="amount"
          idPrefix={idPrefix}
          size="xl"
          label="Amount"
          value={amount}
          onChange={setAmount}
          helper={`From R ${groupDigits(product.minAmount)}. Type an exact amount, or drag to estimate.`}
          error={showError}
        />
        <input
          type="range"
          className="quote-form__slider"
          min={product.minAmount}
          max={product.maxAmount}
          step={AMOUNT_STEP}
          value={sliderValue}
          onChange={(e) => setAmount(Number(e.target.value))}
          aria-label="Amount slider"
          aria-valuetext={`R ${groupDigits(sliderValue)}`}
          style={{ '--pct': `${((sliderValue - product.minAmount) / Math.max(1, product.maxAmount - product.minAmount)) * 100}%` } as React.CSSProperties}
        />
      </div>

      <ChoiceChips
        legend="Pay it back over"
        columns={3}
        options={termOptions.map((m) => ({ value: String(m), label: `${m} mo` }))}
        value={String(term)}
        onChange={(v) => setTerm(Number(v))}
      />

      <section className="quote-estimate" aria-live="polite" aria-atomic="true" aria-label="Your estimate">
        <div className="quote-estimate__row quote-estimate__row--lead">
          <span>Estimated first instalment</span>
          <strong className="ui-money">{estimate ? formatRand(estimate.monthlyInstalment) : dash}</strong>
        </div>
        <div className="quote-estimate__row">
          <span>Total to pay back</span>
          <strong className="ui-money">{estimate ? formatRand(estimate.totalRepaymentExclFees) : dash}</strong>
        </div>
        <div className="quote-estimate__row">
          <span>Interest rate</span>
          {/* A floor: the public quote prices at the cheapest risk grade. */}
          <strong>{estimate ? `From ${pricing.indicativeAnnualRatePct.toFixed(1)}% a year` : dash}</strong>
        </div>
        <p className="quote-estimate__note">An estimate only. Your real offer follows a credit check.</p>
      </section>
    </div>
  )
}
