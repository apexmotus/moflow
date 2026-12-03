import { useMemo } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { createLoansUseCases } from '../logic/usecases/loans'
import { createApplicationsUseCases } from '../logic/usecases/applications'
import { formatDate } from '../lib/format'
import { formatRand } from '../lib/loanCalc'
import { Button } from '../../../packages/ui-kit/components/Button'
import { CardSkeleton } from '../../../packages/ui-kit/components/Skeletons'
import { StatusPill } from '../../../packages/ui-kit/components/StatusPill'
import { CardError } from '../features/hub/CardState'
import { purposeCategory } from '../features/hub/hubModel'
import { loanPill, nextPayment } from '../features/loans/loanModel'
import { buildLoanName } from '../../../packages/domain/loanName'

type LoansPageProps = {
  session: Session
}

const STALE = 30_000

/** Your loans (phase 6 §2.1): one card per loan, same data as before. */
export function LoansPage({ session }: LoansPageProps) {
  const accessToken = session.access_token
  const loansUc = useMemo(() => createLoansUseCases(accessToken), [accessToken])
  const appsUc = useMemo(() => createApplicationsUseCases(accessToken), [accessToken])

  const loans = useQuery({ queryKey: ['my-loans', session.user.id], queryFn: () => loansUc.listMyLoans(), staleTime: STALE })
  // The purpose lives on the application; the hub already caches this list.
  const apps = useQuery({ queryKey: ['home-applications', session.user.id], queryFn: () => appsUc.listApplications(), staleTime: STALE })
  // The summary has no schedule, so next payment and arrears need each loan's details.
  const details = useQueries({
    queries: (loans.data ?? []).map((l) => ({
      queryKey: ['loan', l.id],
      queryFn: () => loansUc.getLoan(l.id),
      staleTime: STALE,
    })),
  })

  return (
    <div className="loans-page">
      <h1>Your loans</h1>
      {loans.isLoading ? (
        <CardSkeleton />
      ) : loans.isError ? (
        <CardError message="We couldn't load your loans." onRetry={() => void loans.refetch()} />
      ) : !loans.data?.length ? (
        <section className="hub-card hub-empty">
          <p>No active loans yet.</p>
          <p className="hub-card__meta">Once your funding is paid out, your loan and repayments appear here.</p>
        </section>
      ) : (
        <ul className="loans-list">
          {loans.data.map((loan, i) => {
            const detail = details[i]?.data
            const pill = loanPill(loan.status, detail?.schedule)
            const next = nextPayment(detail?.schedule)
            const category = purposeCategory(apps.data?.find((a) => a.id === loan.applicationId)?.purpose)
            return (
              <li key={loan.id} className="hub-card loan-card">
                <div className="hub-card__head">
                  <h2 className="hub-card__title">{category || 'Loan'}</h2>
                  <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
                </div>
                <p className="loan-card__amount ui-money">{formatRand(loan.principalAmount)}</p>
                <p className="hub-card__meta">
                  {buildLoanName({
                    businessName: loan.businessName,
                    applicantFullName: loan.applicantFullName,
                    date: loan.applicationCreatedAt ?? loan.createdAt,
                  })}{' '}
                  · Ref #{loan.id.slice(0, 8)}
                </p>
                <dl className="hub-figures">
                  <div>
                    <dt>Next payment</dt>
                    <dd className="ui-money">
                      {details[i]?.isLoading
                        ? '…'
                        : loan.status === 'Closed' || !next
                          ? 'Nothing due'
                          : `${formatRand(next.amount)} on ${formatDate(next.dueDate)}`}
                    </dd>
                  </div>
                  <div>
                    <dt>Balance</dt>
                    <dd className="ui-money">{formatRand(loan.outstandingPrincipal)}</dd>
                  </div>
                  <div>
                    <dt>Term</dt>
                    <dd>{loan.termMonths} months</dd>
                  </div>
                  <div>
                    <dt>Paid out</dt>
                    <dd>{loan.disbursedAt ? formatDate(loan.disbursedAt) : 'Not yet'}</dd>
                  </div>
                </dl>
                <Button as="link" to={`/loans/${loan.id}`} variant="secondary">
                  View loan<span className="ui-visually-hidden"> {category || ''} {formatRand(loan.principalAmount)}</span>
                </Button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
