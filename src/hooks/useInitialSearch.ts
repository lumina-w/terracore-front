import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'

/** The URL parameter a link fills to open a module list already searched for a record. */
export const SEARCH_PARAM = 'q'

/**
 * The search box state of a module list, starting from `?q=` so a link from another
 * screen (an activity of the Panel, a supply in Stock bajo) lands on that record.
 */
export function useInitialSearch() {
  const [searchParams] = useSearchParams()
  return useState(() => searchParams.get(SEARCH_PARAM) ?? '')
}

/** `path` with the search parameter of {@link useInitialSearch} set to `term`. */
export function withSearch(path: string, term: string | null | undefined): string {
  const t = term?.trim()
  if (!t) return path
  const [base, qs = ''] = path.split('?')
  const params = new URLSearchParams(qs)
  params.set(SEARCH_PARAM, t)
  return `${base}?${params.toString()}`
}
