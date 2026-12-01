import type { ReactNode } from 'react'
import { Icon } from './Icon'
import { fieldDomId, fieldErrorId } from './FieldError'

/** DOM id for a field's helper text. */
export function fieldHelperId(field: string, idPrefix?: string): string {
  return `${fieldDomId(field, idPrefix)}-helper`
}

/**
 * aria-describedby for a control: the error (when present) first, then the
 * helper. Returns undefined rather than an empty string, so nothing is emitted
 * when there's nothing to describe.
 */
export function describedBy(field: string, opts: { helper?: ReactNode; error?: string; idPrefix?: string }) {
  const ids = [
    opts.error ? fieldErrorId(field, opts.idPrefix) : null,
    opts.helper ? fieldHelperId(field, opts.idPrefix) : null,
  ].filter(Boolean)
  return ids.length ? ids.join(' ') : undefined
}

type FieldShellProps = {
  /** Wire name: the error-map key and (via fieldDomId) the control's id. */
  field: string
  idPrefix?: string
  label: ReactNode
  helper?: ReactNode
  error?: string
  required?: boolean
  className?: string
  children: ReactNode
}

/**
 * Label above, control, helper and error below (spec §5.5). Shares the id
 * convention of FieldError.tsx, so focusFirstInvalidField and server-side
 * field errors keep working with these controls.
 */
export function FieldShell({ field, idPrefix, label, helper, error, required, className, children }: FieldShellProps) {
  return (
    <div className={['ui-field', error ? 'has-error' : '', className ?? ''].filter(Boolean).join(' ')}>
      <label className="ui-field__label" htmlFor={fieldDomId(field, idPrefix)}>
        {label}
        {required ? <span className="ui-visually-hidden"> (required)</span> : null}
      </label>
      {children}
      {error ? (
        <p id={fieldErrorId(field, idPrefix)} className="ui-field__error" role="alert">
          <Icon name="alert" /> {error}
        </p>
      ) : null}
      {helper ? (
        <p id={fieldHelperId(field, idPrefix)} className="ui-field__helper">
          {helper}
        </p>
      ) : null}
    </div>
  )
}
