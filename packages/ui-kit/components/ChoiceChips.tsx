import { useRef, type KeyboardEvent } from 'react'
import { Icon } from './Icon'

export type ChoiceOption = { value: string; label: string }

type ChoiceChipsProps = {
  legend: string
  options: readonly ChoiceOption[]
  value: string
  onChange: (value: string) => void
  columns?: 2 | 3
  className?: string
}

/**
 * Single-select chips (spec §5.11): a fieldset of toggle buttons with
 * aria-pressed. Every chip is in the Tab order; arrow keys also move between
 * them as a convenience.
 */
export function ChoiceChips({ legend, options, value, onChange, columns = 3, className }: ChoiceChipsProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    refs.current[(index + step + options.length) % options.length]?.focus()
  }

  return (
    <fieldset className={['ui-chips', `ui-chips--cols-${columns}`, className ?? ''].filter(Boolean).join(' ')}>
      <legend className="ui-field__label">{legend}</legend>
      <div className="ui-chips__grid">
        {options.map((option, i) => {
          const selected = option.value === value
          return (
            <button
              key={option.value}
              ref={(el) => {
                refs.current[i] = el
              }}
              type="button"
              className={selected ? 'ui-chip is-selected' : 'ui-chip'}
              aria-pressed={selected}
              onClick={() => onChange(option.value)}
              onKeyDown={(e) => onKeyDown(e, i)}
            >
              {selected ? <Icon name="check" /> : null}
              <span>{option.label}</span>
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
