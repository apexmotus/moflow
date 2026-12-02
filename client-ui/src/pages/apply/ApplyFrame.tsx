import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { activeTenant } from '../../../../packages/tenant-config'
import { FlowHeader } from '../../../../packages/ui-kit/components/FlowHeader'
import { StickyFooter } from '../../../../packages/ui-kit/components/StickyFooter'
import { useDraft } from '../../features/applications/ApplyLayout'
import { CHAPTER_IDS, chapterErrors, chapterLabels, type ApplyRoute, type ChapterId } from '../../features/applications/chapters'
import { focusFirstInvalidField } from '../../../../packages/ui-kit/components/FieldError'

const BACK: Record<ApplyRoute, ChapterId | null> = { business: null, money: 'business', documents: 'money', review: 'documents' }

/** Navigation inside /apply that keeps the draft id in the URL. */
export function useApplyNav() {
  const navigate = useNavigate()
  const { draftId, readOnly } = useDraft()
  const query = draftId && !readOnly ? `?draft=${draftId}` : ''
  return {
    href: (route: ApplyRoute) => `/apply/${route}${query}`,
    go: (route: ApplyRoute) => navigate(`/apply/${route}${query}`),
  }
}

type ApplyFrameProps = {
  route: ApplyRoute
  heading: string
  sub?: ReactNode
  children: ReactNode
  /** The StickyFooter's content: the screen's one main action. */
  footer: ReactNode
  footerNote?: ReactNode
  /** Above the footer, e.g. Review's status message. */
  beforeFooter?: ReactNode
}

/** Header, heading and footer shared by the chapters and Review (Screens 4–7). */
export function ApplyFrame({ route, heading, sub, children, footer, footerNote, beforeFooter }: ApplyFrameProps) {
  const navigate = useNavigate()
  const draft = useDraft()
  const nav = useApplyNav()
  const labels = chapterLabels(activeTenant().wizard.chapters)
  const index = CHAPTER_IDS.indexOf(route as never)
  const backRoute = BACK[route]
  const back = draft.readOnly || !backRoute ? { to: '/home', label: 'My funding' } : { to: nav.href(backRoute), label: labels[backRoute] }

  async function saveAndExit() {
    await draft.saveNow()
    navigate('/home')
  }

  return (
    <div className="apply-page">
      <FlowHeader
        back={back}
        title={draft.readOnly ? 'Your application' : route === 'review' ? 'Review & submit' : 'Your application'}
        close={draft.readOnly ? undefined : { onClick: () => void saveAndExit() }}
        chapter={index >= 0 ? { index: index + 1, label: labels[route as keyof typeof labels] } : undefined}
        saveState={draft.readOnly ? undefined : draft.saveState}
      />
      <div className="apply-page__main">
        <div className="apply-page__intro">
          <h1>{heading}</h1>
          {sub ? <p className="apply-page__sub">{sub}</p> : null}
        </div>
        {children}
        {beforeFooter}
        <StickyFooter note={footerNote}>{footer}</StickyFooter>
      </div>
    </div>
  )
}

/**
 * A chapter's inline errors. Nothing shows until Continue is pressed; after
 * that they track the data, so fixing a field clears its message.
 */
export function useChapterErrors(chapter: 'business' | 'money') {
  const draft = useDraft()
  const [shown, setShown] = useState(false)
  const ctx = { product: draft.loanProduct, docs: draft.documents, requiredTypes: draft.requiredDocTypes }
  const issues = chapterErrors(chapter, draft.state.data, ctx)
  const errors: Record<string, string> = {}
  if (shown) for (const i of issues) errors[i.field] = i.message
  return {
    errors,
    /** True when the chapter is complete; otherwise shows errors and focuses the first. */
    validate(): boolean {
      setShown(true)
      if (issues.length === 0) return true
      const map = Object.fromEntries(issues.map((i) => [i.field, i.message]))
      // After the render that adds the messages, so focus lands on the field.
      requestAnimationFrame(() => focusFirstInvalidField(map))
      return false
    },
  }
}
