import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { withoutModalGuard } from '@/hooks/useEscapeToClose'

type ReturnState = { reopen?: unknown; open?: unknown } & Record<string, unknown>

/**
 * Leaving a page from inside a modal: `leaveTo(path, reopen)` writes `reopen`
 * (what was open, say `{ animalId }`) into the current history entry before
 * navigating, so the browser's back button lands on the page with that modal
 * open again (read it with `useReopen`). `open` is what the new page opens on
 * arrival (read it with `useOpenOnArrival`), say the same animal there.
 */
export function useLeaveTo() {
  const navigate = useNavigate()
  const location = useLocation()
  return (path: string, reopen: unknown, open?: unknown) => {
    const state = (location.state as ReturnState | null) ?? {}
    withoutModalGuard(() => {
      navigate(location.pathname + location.search, { replace: true, state: { ...state, reopen } })
      navigate(path, open === undefined ? undefined : { state: { open } })
    })
  }
}

/** What `useLeaveTo` asked this page to reopen, read once on mount and then cleared. */
export function useReopen<T>(): T | null {
  const location = useLocation()
  const navigate = useNavigate()
  const [reopen] = useState<T | null>(
    () => ((location.state as ReturnState | null)?.reopen as T | undefined) ?? null,
  )
  useEffect(() => {
    if (reopen === null) return
    const { reopen: _gone, ...rest } = (location.state as ReturnState | null) ?? {}
    navigate(location.pathname + location.search, { replace: true, state: rest })
    // Once, on mount: a later state change is not a new request to reopen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return reopen
}

/** What the page that navigated here asked to open on arrival (`useLeaveTo`'s `open`). */
export function useOpenOnArrival<T>(): T | null {
  const location = useLocation()
  const [open] = useState<T | null>(
    () => ((location.state as ReturnState | null)?.open as T | undefined) ?? null,
  )
  return open
}
