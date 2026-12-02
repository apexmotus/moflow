import { Icon } from './Icon'

type YesNoProps = {
  name: string
  value: boolean | undefined
  onChange: (value: boolean) => void
  /** id of the element holding the question text. */
  labelledBy: string
}

/**
 * Two 48px toggle buttons. "Yes" selected is brand-filled; "No" selected uses
 * the pending tokens. The selected button also shows a check, so colour is
 * never the only signal (spec §5.6).
 */
export function YesNo({ name, value, onChange, labelledBy }: YesNoProps) {
  return (
    <div className="ui-yesno" role="group" aria-labelledby={labelledBy} data-name={name}>
      {[true, false].map((answer) => {
        const selected = value === answer
        return (
          <button
            key={String(answer)}
            type="button"
            className={['ui-yesno__option', selected ? (answer ? 'is-yes' : 'is-no') : ''].filter(Boolean).join(' ')}
            aria-pressed={selected}
            onClick={() => onChange(answer)}
          >
            {selected ? <Icon name="check" /> : null}
            <span>{answer ? 'Yes' : 'No'}</span>
          </button>
        )
      })}
    </div>
  )
}
