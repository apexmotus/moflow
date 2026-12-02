import { forwardRef, type ReactNode } from 'react'
import { fieldDomId, fieldErrorId } from './FieldError'
import { Icon } from './Icon'

type CheckboxCardProps = {
  /** Wire name: the checkbox id and the error-map key. */
  field: string
  checked: boolean
  onChange: (checked: boolean) => void
  title: ReactNode
  description?: ReactNode
  /** Rendered outside the label, so clicking it doesn't toggle the box. */
  action?: ReactNode
  error?: string
  required?: boolean
}

/** A whole-card clickable checkbox around a real <input type="checkbox">. */
export const CheckboxCard = forwardRef<HTMLInputElement, CheckboxCardProps>(function CheckboxCard(
  { field, checked, onChange, title, description, action, error, required },
  ref,
) {
  const id = fieldDomId(field)
  return (
    <div className={['ui-checkbox-card', checked ? 'is-checked' : '', error ? 'has-error' : ''].filter(Boolean).join(' ')}>
      <label className="ui-checkbox-card__label" htmlFor={id}>
        <input
          ref={ref}
          id={id}
          name={field}
          type="checkbox"
          className="ui-checkbox-card__input"
          checked={checked}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? fieldErrorId(field) : undefined}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="ui-checkbox-card__text">
          <span className="ui-checkbox-card__title">{title}</span>
          {description ? <span className="ui-checkbox-card__description">{description}</span> : null}
        </span>
      </label>
      {action ? <div className="ui-checkbox-card__action">{action}</div> : null}
      {error ? (
        <p id={fieldErrorId(field)} className="ui-field__error" role="alert">
          <Icon name="alert" /> {error}
        </p>
      ) : null}
    </div>
  )
})
