import type { ReactNode } from 'react'
import { fieldDomId } from './FieldError'
import { FieldShell, describedBy } from './FieldShell'
import { SearchableSelect } from './SearchableSelect'

type SelectFieldProps = {
  field: string
  idPrefix?: string
  label: ReactNode
  helper?: ReactNode
  error?: string
  required?: boolean
  className?: string
  options: readonly string[]
  value: string
  onChange: (value: string) => void
  placeholder?: string
  /** Type-to-filter combobox for long lists (countries); native <select> otherwise. */
  searchable?: boolean
  disabled?: boolean
}

export function SelectField({
  field,
  idPrefix,
  label,
  helper,
  error,
  required,
  className,
  options,
  value,
  onChange,
  placeholder,
  searchable,
  disabled,
}: SelectFieldProps) {
  const id = fieldDomId(field, idPrefix)
  const described = describedBy(field, { helper, error, idPrefix })
  return (
    <FieldShell field={field} idPrefix={idPrefix} label={label} helper={helper} error={error} required={required} className={className}>
      {searchable ? (
        <SearchableSelect
          id={id}
          options={options}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          invalid={Boolean(error)}
          describedBy={described}
        />
      ) : (
        <div className="ui-select">
          <select
            id={id}
            name={field}
            className="ui-input"
            value={value}
            required={required}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={described}
            onChange={(e) => onChange(e.target.value)}
          >
            <option value="" disabled>
              {placeholder ?? 'Choose one'}
            </option>
            {options.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <i className="fa-solid fa-chevron-down ui-select__caret" aria-hidden="true" />
        </div>
      )}
    </FieldShell>
  )
}
