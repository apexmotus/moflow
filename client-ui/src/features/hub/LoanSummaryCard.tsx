import type { UseQueryResult } from '@tanstack/react-query'
import type { LoanDetails } from '../../lib/api'
import { formatDate } from '../../lib/format'
import { formatRand as rand } from '../../lib/loanCalc'
import { Button } from '../../../../packages/ui-kit/components/Button'
import { CardSkeleton } from '../../../../packages/ui-kit/components/Skeletons'
import { CardError } from './CardState'


/** The active loan: next payment and balance (spec Screen 8). */
export function LoanSummaryCard({ loanId, loan }: { loanId: string; loan: UseQueryResult<LoanDetails> }) {
  if (loan.isLoading) return <CardSkeleton />
  if (loan.isError || !loan.data) return <CardError message="We couldn't load your loan." onRetry={() => void loan.refetch()} />
  const next = [...loan.data.schedule].sort((a, b) => a.installmentNo - b.installmentNo).find((s) => s.status !== 'Paid')
  return (
    <section className="hub-card" aria-labelledby="hub-loan">
      <h2 id="hub-loan" className="hub-card__title">
        Your loan
      </h2>
      <dl className="hub-figures">
        <div>
          <dt>Next payment</dt>
          <dd className="ui-money">{next ? `${rand(next.dueTotal - next.paidAmount)} on ${formatDate(next.dueDate)}` : 'Nothing due'}</dd>
        </div>
        <div>
          <dt>Balance</dt>
          <dd className="ui-money">{rand(loan.data.outstandingPrincipal)}</dd>
        </div>
      </dl>
      <Button as="link" to={`/loans/${loanId}`} variant="secondary">
        View loan
      </Button>
    </section>
  )
}
