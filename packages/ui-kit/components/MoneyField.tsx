/**
 * Rand amount input that groups digits WHILE typing: "250000" shows
 * "250 000" (redesign spec Screen 1 acceptance).
 *
 * NumericInput deliberately groups only while unfocused, because reformatting
 * mid-keystroke moves the caret. This component pays that cost instead: it
 * keeps only digits in state, and after each reformat puts the caret back
 * after the same number of digits it was after before. Separators are never
 * "typed", so counting digits is a stable caret anchor.
 *
 * No clamping: range errors are the caller's job (shown on blur, never by
 * rewriting what the user typed).
 *
 * The pure helpers are exported for test-money-field.mjs.
 */
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { fieldDomId } from './FieldError'
import { FieldShell, describedBy } from './FieldShell'

/** Regular space, every 3 digits from the right. Digits-only input. */
export function formatGroups(raw: string): string {
  return raw.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}

/** Index in `formatted` just after its n-th digit (0 → start). */
export function caretAfterDigits(formatted: string, n: number): number {
  if (n <= 0) return 0
  let seen = 0
  for (let i = 0; i < formatted.length; i++) {
    if (/\d/.test(formatted[i])) {
      seen++
      if (seen === n) return i + 1
    }
  }
  return formatted.length
}

/** Digits only, without leading zeros (but "0" stays "0"). */
export function normaliseDigits(text: string): string {
  const digits = text.replace(/\D/g, '')
  return digits.replace(/^0+(?=\d)/, '')
}

// 13 digits is R 9 999 999 999 999 — well past any product limit, and well
// inside Number.MAX_SAFE_INTEGER.
const MAX_DIGITS = 13

type MoneyFieldProps = {
  field: string
  idPrefix?: string
  label: ReactNode
  value: number | null
  onChange: (value: number | null) => void
  onBlur?: () => void
  /** xl: 56px, 22px bold, 2px brand-800 border (Screen 1). */
  size?: 'md' | 'xl'
  helper?: ReactNode
  error?: string
  required?: boolean
  className?: string
  disabled?: boolean
}

export const MoneyField = forwardRef<HTMLInputElement, MoneyFieldProps>(function MoneyField(
  { field, idPrefix, label, value, onChange, onBlur, size = 'md', helper, error, required, className, disabled },
  ref,
) {
  const inputRef = useRef<HTMLInputElement>(null)
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement)

  const [raw, setRaw] = useState(() => (value == null ? '' : String(Math.trunc(value))))
  // Digits that should sit left of the caret after the next render; null = leave the caret alone.
  const pendingCaret = useRef<number | null>(null)

  // Follow outside changes (a slider, a restored draft) without fighting the
  // user's own typing: only resync when the number actually differs.
  useEffect(() => {
    const current = raw === '' ? null : Number(raw)
    if (current !== value) setRaw(value == null ? '' : String(Math.trunc(value)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  const formatted = formatGroups(raw)

  useLayoutEffect(() => {
    const el = inputRef.current
    if (pendingCaret.current == null || !el || document.activeElement !== el) return
    const pos = caretAfterDigits(formatted, pendingCaret.current)
    el.setSelectionRange(pos, pos)
    pendingCaret.current = null
  })

  function commit(nextRaw: string, digitsBefore: number) {
    const trimmed = nextRaw.slice(0, MAX_DIGITS)
    pendingCaret.current = Math.min(digitsBefore, trimmed.length)
    setRaw(trimmed)
    onChange(trimmed === '' ? null : Number(trimmed))
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const text = e.target.value
    const caret = e.target.selectionStart ?? text.length
    const before = text.slice(0, caret)
    const digitsBefore = before.replace(/\D/g, '').length
    const allDigits = text.replace(/\D/g, '')
    const next = normaliseDigits(text)
    // Leading zeros removed from in front of the caret shift it left.
    const zerosDropped = allDigits.length - next.length
    commit(next, Math.max(0, digitsBefore - zerosDropped))
  }

  // Backspace/Delete on a separator would otherwise remove nothing (the
  // separator comes straight back). Remove the digit beyond it instead.
  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    const el = e.currentTarget
    const start = el.selectionStart ?? 0
    const end = el.selectionEnd ?? 0
    if (start !== end) return
    const digitsBefore = formatted.slice(0, start).replace(/\D/g, '').length
    if (e.key === 'Backspace' && start > 0 && formatted[start - 1] === ' ') {
      e.preventDefault()
      const cut = digitsBefore - 1
      commit(normaliseDigits(raw.slice(0, cut) + raw.slice(cut + 1)), cut)
    } else if (e.key === 'Delete' && formatted[start] === ' ') {
      e.preventDefault()
      commit(normaliseDigits(raw.slice(0, digitsBefore) + raw.slice(digitsBefore + 1)), digitsBefore)
    }
  }

  return (
    <FieldShell
      field={field}
      idPrefix={idPrefix}
      label={label}
      helper={helper}
      error={error}
      required={required}
      className={['ui-money-field', `ui-money-field--${size}`, className ?? ''].filter(Boolean).join(' ')}
    >
      <div className="ui-money-field__control">
        <span className="ui-money-field__prefix" aria-hidden="true">
          R
        </span>
        <input
          ref={inputRef}
          id={fieldDomId(field, idPrefix)}
          name={field}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          required={required}
          disabled={disabled}
          className="ui-input ui-money"
          value={formatted}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(field, { helper, error, idPrefix })}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onBlur={onBlur}
        />
      </div>
    </FieldShell>
  )
})
