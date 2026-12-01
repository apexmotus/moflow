import { forwardRef, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { fieldDomId } from './FieldError'
import { FieldShell, describedBy } from './FieldShell'

type Counter = { value: number; min: number; unit: string }

type TextAreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id' | 'className'> & {
  field: string
  idPrefix?: string
  label: ReactNode
  helper?: ReactNode
  error?: string
  className?: string
  /** e.g. { value: wordCount, min: 50, unit: 'words' } renders "15 / 50 words". */
  counter?: Counter
}

export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea(
  { field, idPrefix, label, helper, error, className, required, rows = 4, counter, ...rest },
  ref,
) {
  const counterId = `${fieldDomId(field, idPrefix)}-counter`
  const described = [describedBy(field, { helper, error, idPrefix }), counter ? counterId : null].filter(Boolean).join(' ')
  return (
    <FieldShell field={field} idPrefix={idPrefix} label={label} helper={helper} error={error} required={required} className={className}>
      <textarea
        ref={ref}
        id={fieldDomId(field, idPrefix)}
        name={field}
        rows={rows}
        required={required}
        className="ui-input ui-textarea"
        aria-invalid={error ? true : undefined}
        aria-describedby={described || undefined}
        {...rest}
      />
      {counter ? (
        <p
          id={counterId}
          className={`ui-field__counter ${counter.value >= counter.min ? 'is-met' : 'is-under'}`}
          aria-live="polite"
        >
          {counter.value} / {counter.min} {counter.unit}
        </p>
      ) : null}
    </FieldShell>
  )
})
