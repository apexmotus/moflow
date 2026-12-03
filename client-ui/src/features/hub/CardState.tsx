import { Button } from '../../../../packages/ui-kit/components/Button'
import { Icon } from '../../../../packages/ui-kit/components/Icon'

/** A card's own failure, with a retry of just that query (spec §5.10). */
export function CardError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="hub-error" role="alert">
      <p>
        <Icon name="alert" /> {message}
      </p>
      <Button variant="secondary" onClick={onRetry}>
        Try again
      </Button>
    </div>
  )
}
