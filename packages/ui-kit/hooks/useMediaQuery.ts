import { useSyncExternalStore } from 'react'

/** Phone/desktop split used across the redesign (spec §5.1). */
export const DESKTOP_QUERY = '(min-width: 768px)'

/**
 * Live `matchMedia` result. useSyncExternalStore rather than state + effect,
 * so the first render already has the right answer and there's no flash of
 * the phone layout on desktop.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}
