import { PHASES } from '../../../../packages/domain/status'
import { Button } from '../../../../packages/ui-kit/components/Button'
import { PhaseTimeline } from '../../../../packages/ui-kit/components/PhaseTimeline'
import { ProgressSegments } from '../../../../packages/ui-kit/components/ProgressSegments'
import { useMediaQuery } from '../../../../packages/ui-kit/hooks/useMediaQuery'
import type { ApplicationSummary } from '../../lib/api'
import type { Hub } from './hubModel'
import { appLabel } from './hubModel'
import { CardError } from './CardState'

type ProgressCardProps = {
  app: ApplicationSummary
  hub: Hub
  historyFailed: boolean
  onRetryHistory: () => void
}

/** Where the application is (spec Screen 8): phases, sentence, the 5-day line. */
export function ProgressCard({ app, hub, historyFailed, onRetryHistory }: ProgressCardProps) {
  const desktop = useMediaQuery('(min-width: 768px)')
  const title = `${appLabel(app)} · ${app.termMonths} mo`

  if (hub.variant === 'draft') {
    const done = hub.chaptersDone ?? 0
    return (
      <section className="hub-card" aria-labelledby="hub-progress">
        <h2 id="hub-progress" className="hub-card__title">
          {title}
        </h2>
        <ProgressSegments total={3} done={done} />
        <p className="hub-card__meta">{done} of 3 chapters</p>
        <Button as="link" to="/apply" size="lg" fullWidth>
          Continue application
        </Button>
      </section>
    )
  }

  const detail = (
    <>
      <p className={hub.sentence.tone === 'pending' ? 'hub-sentence is-pending' : 'hub-sentence'}>{hub.sentence.text}</p>
      {historyFailed ? (
        <CardError message="We couldn't load your timeline." onRetry={onRetryHistory} />
      ) : hub.slaLine ? (
        <p className={hub.slaLine.tone === 'pending' ? 'hub-sla is-pending' : 'hub-sla'}>{hub.slaLine.text}</p>
      ) : null}
    </>
  )

  return (
    <section className="hub-card" aria-labelledby="hub-progress">
      <div className="hub-card__head">
        <h2 id="hub-progress" className="hub-card__title">
          {title}
        </h2>
        <Button as="link" to={`/apply/review?id=${app.id}`} variant="text">
          View application
        </Button>
      </div>
      <PhaseTimeline phases={PHASES} current={hub.phaseIndex ?? 0} orientation={desktop ? 'horizontal' : 'vertical'}>
        {detail}
      </PhaseTimeline>
    </section>
  )
}
