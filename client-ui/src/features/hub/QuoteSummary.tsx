import type { PublicPricingConfig } from '../../../../packages/client-core/usePricingConfig'
import { useMediaQuery } from '../../../../packages/ui-kit/hooks/useMediaQuery'
import { formatIndicativeRate, indicativeQuote } from '../../lib/creditQuote'
import { formatRand } from '../../lib/loanCalc'

/** The estimate behind the application: collapsed on phones, open on desktop. */
export function QuoteSummary({ amount, term, pricing }: { amount: number; term: number; pricing: PublicPricingConfig | undefined }) {
  const desktop = useMediaQuery('(min-width: 768px)')
  if (!pricing || !(amount > 0)) return null
  const q = indicativeQuote(pricing, amount, term)
  return (
    // key: a fresh element when the breakpoint flips, so `open` re-applies.
    <details key={String(desktop)} className="hub-card hub-quote" open={desktop}>
      <summary>Your quote</summary>
      <dl className="hub-figures">
        <div>
          <dt>Monthly instalment</dt>
          <dd className="ui-money">{formatRand(q.monthlyInstalment)}</dd>
        </div>
        <div>
          <dt>Total to pay back</dt>
          <dd className="ui-money">{formatRand(q.totalRepaymentExclFees)}</dd>
        </div>
        <div>
          <dt>Interest</dt>
          <dd className="ui-money">{formatRand(q.interest)}</dd>
        </div>
        <div>
          <dt>Rate</dt>
          <dd>{formatIndicativeRate(pricing)}</dd>
        </div>
      </dl>
      <p className="hub-quote__note">This is an estimate. Your final offer follows the credit assessment.</p>
    </details>
  )
}
