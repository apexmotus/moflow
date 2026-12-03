import type { ReactNode } from 'react'
import { Button } from './Button'
import { Icon } from './Icon'

export type DocumentRowState = 'missing' | 'uploading' | 'uploaded' | 'rejected'

type DocumentRowProps = {
  /** Full label from 768px up. */
  label: string
  /** Shown below 768px; defaults to the full label. */
  shortLabel?: string
  state: DocumentRowState
  /** Under the label: the hint, file names, or progress. */
  subline: ReactNode
  /** An advisory or error line under the subline. */
  note?: ReactNode
  noteTone?: 'pending' | 'error'
  /** 0–100 while uploading. */
  progress?: number
  onAdd: () => void
  onReplace: () => void
  onCancel?: () => void
}

const CIRCLE_ICON = { missing: 'upload', uploaded: 'check', rejected: 'x-circle', uploading: 'spinner' } as const

/** One required document on Screen 6: a status circle, the label, one action. */
export function DocumentRow({ label, shortLabel, state, subline, note, noteTone = 'pending', progress, onAdd, onReplace, onCancel }: DocumentRowProps) {
  const action =
    state === 'missing' ? (
      <Button onClick={onAdd}>
        Add<span className="ui-visually-hidden"> {label}</span>
      </Button>
    ) : state === 'uploading' ? (
      onCancel ? (
        <Button variant="secondary" onClick={onCancel}>
          Cancel<span className="ui-visually-hidden"> upload of {label}</span>
        </Button>
      ) : null
    ) : (
      <Button variant={state === 'rejected' ? 'primary' : 'secondary'} onClick={onReplace}>
        Replace<span className="ui-visually-hidden"> {label}</span>
      </Button>
    )

  return (
    <li className={`ui-doc-row ui-doc-row--${state}`}>
      <span className="ui-doc-row__circle">
        <Icon name={CIRCLE_ICON[state]} spin={state === 'uploading'} />
      </span>
      <div className="ui-doc-row__body">
        <p className="ui-doc-row__label">
          {shortLabel && shortLabel !== label ? (
            <>
              <span className="ui-doc-row__label-short">{shortLabel}</span>
              <span className="ui-doc-row__label-full">{label}</span>
            </>
          ) : (
            label
          )}
        </p>
        <p className="ui-doc-row__subline">{subline}</p>
        {state === 'uploading' && progress !== undefined ? (
          <span className="ui-doc-row__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label={`Uploading ${label}`}>
            <span style={{ width: `${progress}%` }} />
          </span>
        ) : null}
        {note ? <p className={`ui-doc-row__note ui-doc-row__note--${noteTone}`}>{note}</p> : null}
        {/* The bar isn't announced; this says when an upload starts and lands (spec §10). */}
        <span className="ui-visually-hidden" aria-live="polite">
          {state === 'uploading' ? `Uploading ${label}` : state === 'uploaded' ? `${label} received` : state === 'rejected' ? `${label} needs a new copy` : ''}
        </span>
      </div>
      <div className="ui-doc-row__action">{action}</div>
    </li>
  )
}
