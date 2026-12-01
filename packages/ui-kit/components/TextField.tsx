import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react'
import { fieldDomId } from './FieldError'
import { FieldShell, describedBy } from './FieldShell'

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'className'> & {
  field: string
  idPrefix?: string
  label: ReactNode
  helper?: ReactNode
  error?: string
  className?: string
}

/** 48px input, 16px text (no iOS zoom), label above (spec §5.5). */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { field, idPrefix, label, helper, error, className, required, type = 'text', ...rest },
  ref,
) {
  return (
    <FieldShell field={field} idPrefix={idPrefix} label={label} helper={helper} error={error} required={required} className={className}>
      <input
        ref={ref}
        id={fieldDomId(field, idPrefix)}
        name={field}
        type={type}
        required={required}
        className="ui-input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(field, { helper, error, idPrefix })}
        {...rest}
      />
    </FieldShell>
  )
})
