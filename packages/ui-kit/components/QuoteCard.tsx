import { Button } from './Button'

/** Regular space every 3 digits, matching MoneyField. */
const groups = (n: number) => String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')

type QuoteCardProps = {
  amount: number
  termMonths: number
  onChange?: () => void
  eyebrow?: string
}

/** "R 250 000 · 6 months", with an optional Change action (used in phase 4). */
export function QuoteCard({ amount, termMonths, onChange, eyebrow = 'From your quote' }: QuoteCardProps) {
  return (
    <div className="ui-quote-card">
      <div>
        <p className="ui-eyebrow">{eyebrow}</p>
        <p className="ui-quote-card__value ui-money">
          R {groups(amount)} · {termMonths} {termMonths === 1 ? 'month' : 'months'}
        </p>
      </div>
      {onChange ? (
        <Button variant="text" onClick={onChange}>
          Change
        </Button>
      ) : null}
    </div>
  )
}
