import { Link } from 'react-router-dom'
import { Icon } from './Icon'
import { ProgressSegments } from './ProgressSegments'

export type SaveState = 'idle' | 'saving' | 'saved' | 'error'

type FlowHeaderProps = {
  back: { to: string; label: string }
  title: string
  /** "Save & exit": the caller saves, then leaves. */
  close?: { onClick: () => void; label?: string }
  chapter?: { index: number; total?: number; label: string }
  saveState?: SaveState
}

/**
 * Header for the application flow (spec Screens 4–7): back, title, save state
 * and an exit, with chapter progress underneath on the chapter screens.
 */
export function FlowHeader({ back, title, close, chapter, saveState }: FlowHeaderProps) {
  const total = chapter?.total ?? 3
  return (
    <header className="ui-flow-header">
      <div className="ui-flow-header__row">
        <Link to={back.to} className="ui-icon-button" aria-label={`Back to ${back.label}`}>
          <Icon name="chevron-left" />
        </Link>
        <p className="ui-flow-header__title">{title}</p>
        {saveState ? <SaveIndicator state={saveState} /> : null}
        {close ? (
          <button type="button" className="ui-icon-button" aria-label="Save and exit" onClick={close.onClick}>
            <Icon name="close" />
          </button>
        ) : null}
      </div>
      {chapter ? (
        <div className="ui-flow-header__progress">
          <ProgressSegments total={total} done={chapter.index} />
          <p className="ui-flow-header__chapter">
            Chapter {chapter.index} of {total} · {chapter.label}
          </p>
        </div>
      ) : null}
    </header>
  )
}

function SaveIndicator({ state }: { state: SaveState }) {
  // One live region whose text changes, so each change is announced once.
  return (
    <span className={`ui-save-state ui-save-state--${state}`} aria-live="polite">
      {state === 'saving' ? (
        'Saving…'
      ) : state === 'error' ? (
        <>
          <Icon name="alert" /> Couldn't save. Retrying
        </>
      ) : (
        <>
          <Icon name="check" /> Saved
        </>
      )}
    </span>
  )
}
