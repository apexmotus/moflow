type ProgressSegmentsProps = {
  total: number
  /** Segments 1..done are filled. */
  done: number
}

/** Chapter progress (spec Screens 4–6): equal segments, 6px tall. Decorative;
 * the "Chapter n of 3" text beside it carries the meaning. */
export function ProgressSegments({ total, done }: ProgressSegmentsProps) {
  return (
    <div className="ui-progress-segments" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={i < done ? 'ui-progress-segments__seg is-done' : 'ui-progress-segments__seg'} />
      ))}
    </div>
  )
}
