import { useEffect, useRef } from 'react'
import { DATA_SYNCED } from '@/lib/pendingActions'

/**
 * Calls `refetch` when the server accepted work that was queued offline (the
 * sync pushed records or replayed deferred actions). The screens that read the
 * API use it to load again without a reload; the ones that read Dexie update by
 * themselves.
 */
export function useDataSynced(refetch: () => void): void {
  const ref = useRef(refetch)
  useEffect(() => {
    ref.current = refetch
  }, [refetch])

  useEffect(() => {
    const handler = () => ref.current()
    window.addEventListener(DATA_SYNCED, handler)
    return () => window.removeEventListener(DATA_SYNCED, handler)
  }, [])
}
