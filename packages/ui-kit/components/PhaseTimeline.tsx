import type { ReactNode } from 'react'
import { Icon } from './Icon'

type PhaseTimelineProps = {
  phases: readonly string[]
  /** Index of the current phase. */
  current: number
  orientation?: 'vertical' | 'horizontal'
  /** Shown under the current phase (vertical only): the sentence and SLA line. */
  children?: ReactNode
}

/** Where an application is, by phase (spec Screen 8). */
export function PhaseTimeline({ phases, current, orientation = 'vertical', children }: PhaseTimelineProps) {
  if (orientation === 'horizontal') {
    return (
      <div className="ui-phase-h">
        <ol className="ui-phase-h__list">
          {phases.map((phase, i) => (
            <li
              key={phase}
              className={i < current ? 'is-done' : i === current ? 'is-current' : 'is-future'}
              aria-current={i === current ? 'step' : undefined}
            >
              <span className="ui-phase-h__bar" aria-hidden="true" />
              <span className="ui-phase-h__label">
                {phase}
                {i < current ? <span className="ui-visually-hidden"> completed</span> : null}
              </span>
            </li>
          ))}
        </ol>
        {children ? <div className="ui-phase-h__detail">{children}</div> : null}
      </div>
    )
  }
  return (
    <ol className="ui-phase-v">
      {phases.map((phase, i) => {
        const state = i < current ? 'is-done' : i === current ? 'is-current' : 'is-future'
        return (
          <li key={phase} className={state} aria-current={i === current ? 'step' : undefined}>
            <span className="ui-phase-v__dot" aria-hidden="true">
              {i < current ? <Icon name="check" /> : null}
            </span>
            <div className="ui-phase-v__body">
              <span className="ui-phase-v__label">
                {phase}
                {i === current ? <span className="ui-phase-v__now"> · now</span> : null}
                {i < current ? <span className="ui-visually-hidden"> completed</span> : null}
              </span>
              {i === current && children ? <div className="ui-phase-v__detail">{children}</div> : null}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
