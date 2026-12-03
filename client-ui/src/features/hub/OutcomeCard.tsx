import { Button } from '../../../../packages/ui-kit/components/Button'

/** A declined application (spec Screen 8). No contact link in v1. */
export function OutcomeCard({ reason }: { reason: string | null }) {
  return (
    <section className="hub-card hub-outcome" aria-labelledby="hub-outcome">
      <h2 id="hub-outcome" className="hub-card__title">
        We can't fund this application.
      </h2>
      {reason ? <p className="hub-outcome__reason">{reason}</p> : null}
      <Button as="link" to="/" variant="secondary">
        Start a new quote
      </Button>
    </section>
  )
}
