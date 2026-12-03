import { useEffect } from 'react'
import { Navigate, Outlet, useLocation, useOutletContext, useParams } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import type { MeResponse } from '../../lib/api'
import { useCalculator } from '../../contexts/CalculatorContext'
import { CardSkeleton } from '../../components/shared/Skeletons'
import { useApplicationDraft, type DraftApi } from './useApplicationDraft'
import { ROUTE_STEP, firstIncomplete, type ApplyRoute } from './chapters'
import { activeTenant } from '../../../../packages/tenant-config'

type ApplyLayoutProps = {
  session: Session
  me: MeResponse
}

/**
 * Owns the one draft for every /apply/* screen and hands it down through the
 * outlet, so moving between chapters never re-hydrates or re-creates it
 * (client portal plan, phase 4 §4.2).
 */
export function ApplyLayout({ session }: ApplyLayoutProps) {
  const draft = useApplicationDraft(session)
  const { amount } = useCalculator()
  const { pathname, search } = useLocation()
  const route = pathname.split('/')[2] as ApplyRoute | undefined

  useEffect(() => {
    if (route && route in ROUTE_STEP) draft.setRouteStep(ROUTE_STEP[route])
    // setRouteStep only writes a ref
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route])

  if (draft.hydrating) {
    return (
      <div className="apply-page apply-page--loading">
        <CardSkeleton />
      </div>
    )
  }
  // A submitted application only has the read-only review.
  if (draft.readOnly && route !== 'review') {
    return <Navigate to={`/apply/review?id=${draft.draftId}`} replace />
  }
  // No draft and no quote: there's no amount or term to start from.
  if (!draft.draftId && !(amount > 0)) return <Navigate to="/" replace />
  // Keep ?draft= on the chapter routes so a reload resumes the same draft.
  if (route && !search && draft.draftId && !draft.readOnly) {
    return <Navigate to={`${pathname}?draft=${draft.draftId}`} replace />
  }

  // Keyed by path so each chapter animates in (spec §5.9). The CSS only
  // animates under prefers-reduced-motion: no-preference.
  const transition = activeTenant().motion.wizardTransition
  return (
    <div key={pathname} className={transition === 'none' ? undefined : `apply-transition apply-transition--${transition}`}>
      <Outlet context={draft} />
    </div>
  )
}

export function useDraft(): DraftApi {
  return useOutletContext<DraftApi>()
}

/** `/apply`: the first chapter with anything left to do (spec: resume there). */
export function FirstIncompleteRedirect() {
  const draft = useDraft()
  const { search } = useLocation()
  if (draft.readOnly) return <Navigate to={`review${search}`} replace />
  if (!draft.requirementsReady) {
    return (
      <div className="apply-page apply-page--loading">
        <CardSkeleton />
      </div>
    )
  }
  const target = firstIncomplete(draft.state.data, {
    product: draft.loanProduct,
    docs: draft.documents,
    requiredTypes: draft.requiredDocTypes,
  })
  return <Navigate to={`${target}${search}`} replace />
}

/** The old `/applications/:id` page is now the read-only review. */
export function ApplicationIdRedirect() {
  const { id } = useParams()
  return <Navigate to={`/apply/review?id=${encodeURIComponent(id ?? '')}`} replace />
}
