import { ICON_NAMES, type IconName } from './iconNames'

export { ICON_NAMES, type IconName }

type IconProps = {
  name: IconName
  /** Accessible name. Omit for decorative icons beside visible text. */
  label?: string
  className?: string
  spin?: boolean
}

/** Semantic icon over Font Awesome 6, which both apps load in index.html. */
export function Icon({ name, label, className, spin }: IconProps) {
  const classes = ['fa-solid', ICON_NAMES[name], 'ui-icon', spin ? 'fa-spin' : '', className ?? '']
    .filter(Boolean)
    .join(' ')
  return (
    <>
      <i className={classes} aria-hidden="true" />
      {label ? <span className="ui-visually-hidden">{label}</span> : null}
    </>
  )
}
