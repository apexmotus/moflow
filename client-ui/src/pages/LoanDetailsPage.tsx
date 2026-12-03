import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { createLoansUseCases } from '../logic/usecases/loans'
import { formatDate, formatDateTime } from '../lib/format'
import { formatRand } from '../lib/loanCalc'
import { buildLoanName } from '../../../packages/domain/loanName'
import { Icon } from '../../../packages/ui-kit/components/Icon'
import { CardSkeleton } from '../../../packages/ui-kit/components/Skeletons'
import { StatusPill } from '../../../packages/ui-kit/components/StatusPill'
import { CardError } from '../features/hub/CardState'
import { instalmentPill, loanPill } from '../features/loans/loanModel'

type LoanDetailsPageProps = {
  session: Session
}

/**
 * One loan (phase 6 §2.1): the same sections and data as before, restyled.
 * Tables at ≥ 768px; below that each row stacks as a card (CSS only).
 */
export function LoanDetailsPage({ session }: LoanDetailsPageProps) {
  const accessToken = session.access_token
  const loansUseCases = useMemo(() => createLoansUseCases(accessToken), [accessToken])
  const { id: loanId = '' } = useParams<{ id: string }>()

  // Same key as the hub's loan card, so the two share one fetch.
  const loanQuery = useQuery({
    queryKey: ['loan', loanId],
    queryFn: () => loansUseCases.getLoan(loanId),
    enabled: Boolean(loanId),
    staleTime: 30_000,
  })

  const loan = loanQuery.data
  const totalDue = useMemo(() => loan?.schedule.reduce((sum, item) => sum + item.dueTotal, 0) ?? 0, [loan])
  const totalPaid = useMemo(() => loan?.repayments.reduce((sum, item) => sum + item.amount, 0) ?? 0, [loan])
  const schedule = useMemo(() => [...(loan?.schedule ?? [])].sort((a, b) => a.installmentNo - b.installmentNo), [loan])

  const back = (
    <Link to="/home" className="loans-back">
      <Icon name="chevron-left" />
      My funding
    </Link>
  )

  if (loanQuery.isLoading) return <div className="loans-page">{back}<CardSkeleton /></div>
  if (loanQuery.isError || !loan) {
    return (
      <div className="loans-page">
        {back}
        <h1>Your loan</h1>
        <CardError message="We couldn't load this loan." onRetry={() => void loanQuery.refetch()} />
      </div>
    )
  }

  const pill = loanPill(loan.status, loan.schedule)

  return (
    <div className="loans-page">
      {back}
      <div className="loans-page__title">
        <h1>
          {buildLoanName({
            businessName: loan.businessName,
            applicantFullName: loan.applicantFullName,
            date: loan.applicationCreatedAt ?? loan.createdAt,
          })}
        </h1>
        <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
      </div>

      <section className="hub-card" aria-labelledby="loan-summary">
        <h2 id="loan-summary" className="hub-card__title">
          Summary
        </h2>
        <dl className="hub-figures loan-summary">
          <div>
            <dt>Principal</dt>
            <dd className="ui-money">{formatRand(loan.principalAmount)}</dd>
          </div>
          <div>
            <dt>Outstanding</dt>
            <dd className="ui-money">{formatRand(loan.outstandingPrincipal)}</dd>
          </div>
          <div>
            <dt>Rate</dt>
            <dd>{Number(loan.interestRate).toFixed(2)}% a year</dd>
          </div>
          <div>
            <dt>Term</dt>
            <dd>{loan.termMonths} months</dd>
          </div>
          <div>
            <dt>Total scheduled</dt>
            <dd className="ui-money">{formatRand(totalDue)}</dd>
          </div>
          <div>
            <dt>Paid so far</dt>
            <dd className="ui-money">{formatRand(totalPaid)}</dd>
          </div>
          <div>
            <dt>Paid out</dt>
            <dd>{loan.disbursedAt ? formatDate(loan.disbursedAt) : 'Not yet'}</dd>
          </div>
        </dl>
      </section>

      <section className="hub-card" aria-labelledby="loan-schedule">
        <h2 id="loan-schedule" className="hub-card__title">
          Repayment schedule
        </h2>
        {schedule.length ? (
          <table className="loan-table">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Due date</th>
                <th scope="col">Due</th>
                <th scope="col">Paid</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {schedule.map((item) => {
                const p = instalmentPill(item)
                return (
                  <tr key={item.id}>
                    <td data-label="Instalment">{item.installmentNo}</td>
                    <td data-label="Due date">{formatDate(item.dueDate)}</td>
                    <td data-label="Due" className="ui-money">{formatRand(item.dueTotal)}</td>
                    <td data-label="Paid" className="ui-money">{formatRand(item.paidAmount)}</td>
                    <td data-label="Status">
                      <StatusPill tone={p.tone}>{p.label}</StatusPill>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : (
          <p className="hub-card__meta">Your repayment schedule appears here once the loan is paid out.</p>
        )}
      </section>

      <section className="hub-card" aria-labelledby="loan-repayments">
        <h2 id="loan-repayments" className="hub-card__title">
          Repayments
        </h2>
        {loan.repayments.length ? (
          <table className="loan-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Amount</th>
                <th scope="col">Principal</th>
                <th scope="col">Interest</th>
                <th scope="col">Reference</th>
              </tr>
            </thead>
            <tbody>
              {loan.repayments.map((item) => (
                <tr key={item.id}>
                  <td data-label="Date">{formatDateTime(item.paidAt)}</td>
                  <td data-label="Amount" className="ui-money">{formatRand(item.amount)}</td>
                  <td data-label="Principal" className="ui-money">{formatRand(item.principalComponent)}</td>
                  <td data-label="Interest" className="ui-money">{formatRand(item.interestComponent)}</td>
                  <td data-label="Reference">{item.paymentReference ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="hub-card__meta">No repayments yet.</p>
        )}
      </section>
    </div>
  )
}
