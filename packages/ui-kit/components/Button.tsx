import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from './Icon'

type Variant = 'primary' | 'secondary' | 'text' | 'danger-text'
type Size = 'md' | 'lg'

type CommonProps = {
  variant?: Variant
  size?: Size
  fullWidth?: boolean
  iconLeft?: IconName
  iconRight?: IconName
  className?: string
  children: ReactNode
}

type ButtonAsButton = CommonProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'> & {
    as?: 'button'
    /** Shows a spinner, sets aria-busy, keeps the width, and blocks clicks. */
    loading?: boolean
  }

type ButtonAsLink = CommonProps & {
  as: 'link'
  to: string
  replace?: boolean
  onClick?: () => void
}

export type ButtonProps = ButtonAsButton | ButtonAsLink

export function buttonClassName({
  variant = 'primary',
  size = 'md',
  fullWidth,
  className,
}: Pick<CommonProps, 'variant' | 'size' | 'fullWidth' | 'className'>): string {
  return ['ui-button', `ui-button--${variant}`, `ui-button--${size}`, fullWidth ? 'ui-button--full' : '', className ?? '']
    .filter(Boolean)
    .join(' ')
}

/**
 * The one button for the redesign (spec §5.2, §9). Disabled uses the native
 * `disabled` attribute, so it's skipped by Tab; the review screen's Submit is
 * the exception and passes aria-disabled itself (phase 4).
 */
export const Button = forwardRef<HTMLButtonElement | HTMLAnchorElement, ButtonProps>(function Button(props, ref) {
  const { variant, size, fullWidth, iconLeft, iconRight, className, children } = props
  const classes = buttonClassName({ variant, size, fullWidth, className })
  const content = (
    <>
      {iconLeft ? <Icon name={iconLeft} /> : null}
      <span className="ui-button__label">{children}</span>
      {iconRight ? <Icon name={iconRight} /> : null}
    </>
  )

  if (props.as === 'link') {
    return (
      <Link
        ref={ref as React.Ref<HTMLAnchorElement>}
        to={props.to}
        replace={props.replace}
        onClick={props.onClick}
        className={classes}
      >
        {content}
      </Link>
    )
  }

  const {
    as: _as,
    variant: _v,
    size: _s,
    fullWidth: _f,
    iconLeft: _il,
    iconRight: _ir,
    className: _c,
    children: _ch,
    loading,
    type = 'button',
    onClick,
    ...rest
  } = props
  return (
    <button
      ref={ref as React.Ref<HTMLButtonElement>}
      type={type}
      className={loading ? `${classes} is-loading` : classes}
      aria-busy={loading || undefined}
      onClick={loading ? (e) => e.preventDefault() : onClick}
      {...rest}
    >
      {content}
      {loading ? (
        <span className="ui-button__spinner">
          <Icon name="spinner" spin label="Loading" />
        </span>
      ) : null}
    </button>
  )
})
