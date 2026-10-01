import { useEffect, useRef } from 'react'
import { ACTIVITY_CHANGED } from '@/lib/activity'
import { DATA_SYNCED } from '@/lib/pendingActions'

/**
 * Calls `refetch` when the feed this screen shows may have changed: after the
 * user did something (`ACTIVITY_CHANGED`, a little debounced so the backend has
 * written the entry), when the connection comes back (offline work syncs then)
 * and when the tab becomes visible again.
 */
export function useActivityRefresh(refetch: () => void, delayMs = 700): void {
  const ref = useRef(refetch)
  useEffect(() => {
    ref.current = refetch
  }, [refetch])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const later = (wait: number) => {
      clearTimeout(timer)
      timer = setTimeout(() => ref.current(), wait)
    }
    const onActivity = () => later(delayMs)
    // Back online the outbox is still draining: ask once now and the sync's own
    // writes announce the rest.
    const onOnline = () => later(1500)
    const onVisible = () => {
      if (document.visibilityState === 'visible') later(0)
    }
    window.addEventListener(ACTIVITY_CHANGED, onActivity)
    window.addEventListener(DATA_SYNCED, onActivity)
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer)
      window.removeEventListener(ACTIVITY_CHANGED, onActivity)
      window.removeEventListener(DATA_SYNCED, onActivity)
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [delayMs])
}
