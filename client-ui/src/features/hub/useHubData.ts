import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { createApplicationsUseCases } from '../../logic/usecases/applications'
import { createDocumentsUseCases } from '../../logic/usecases/documents'
import { createTasksUseCases } from '../../logic/usecases/tasks'
import { createLoansUseCases } from '../../logic/usecases/loans'
import { useActiveLoanProduct, useDocumentRequirements } from '../../../../packages/client-core/useLoanProduct'
import { usePublicPricingConfig } from '../../../../packages/client-core/usePricingConfig'
import { pickDefault, sortApps } from './hubModel'

const STALE = 30_000

/**
 * Every query the hub and the Documents page read, for the application in
 * `?app=` (or the default one). Each card reads its own query's state, so one
 * failure doesn't blank the page (spec §5.10).
 */
export function useHubData(session: Session) {
  const token = session.access_token
  const [params, setParams] = useSearchParams()
  const uc = useMemo(
    () => ({
      apps: createApplicationsUseCases(token),
      docs: createDocumentsUseCases(token),
      tasks: createTasksUseCases(token),
      loans: createLoansUseCases(token),
    }),
    [token],
  )

  const apps = useQuery({ queryKey: ['home-applications', session.user.id], queryFn: () => uc.apps.listApplications(), staleTime: STALE })
  const sorted = useMemo(() => sortApps(apps.data ?? []), [apps.data])
  const selected = pickDefault(apps.data, params.get('app'))
  const id = selected?.id
  const isDraft = selected?.status === 'Draft'

  const detail = useQuery({ queryKey: ['app', id], queryFn: () => uc.apps.getApplication(id!), enabled: !!id, staleTime: STALE })
  const history = useQuery({ queryKey: ['app-history', id], queryFn: () => uc.apps.getHistory(id!), enabled: !!id && !isDraft, staleTime: STALE })
  const requests = useQuery({ queryKey: ['app-requests', id], queryFn: () => uc.docs.getDocumentRequests(id!), enabled: !!id, staleTime: STALE })
  const tasks = useQuery({ queryKey: ['app-tasks', id], queryFn: () => uc.tasks.listTasks({ applicationId: id }), enabled: !!id && !isDraft, staleTime: STALE })
  const docs = useQuery({ queryKey: ['draft-documents', id], queryFn: () => uc.docs.getDocuments(id!), enabled: !!id, staleTime: STALE })
  const loanId = detail.data?.loanId ?? null
  const loan = useQuery({ queryKey: ['loan', loanId], queryFn: () => uc.loans.getLoan(loanId!), enabled: !!loanId, staleTime: STALE })
  const product = useActiveLoanProduct()
  const reqs = useDocumentRequirements(product.data?.id, token)
  const pricing = usePublicPricingConfig()

  function select(appId: string) {
    const next = new URLSearchParams(params)
    next.set('app', appId)
    setParams(next, { replace: true })
  }

  return { apps, sorted, selected, select, detail, history, requests, tasks, docs, loan, product, reqs, pricing, viewDoc: uc.docs.createSignedUrl, completeTask: uc.tasks.completeTask }
}
