import { useCallback, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useRole } from '@/hooks/useRole'
import { syncAll } from '@/lib/sync'
import { fetchWithAuth, fetchLive, fetchAllPages } from '@/services/auth'
import { warmApiCache } from '@/lib/warmCache'
import { db } from '@/lib/db'
import { retryActionsNow, announceDataSynced, PENDING_ACTIONS_CHANGED } from '@/lib/pendingActions'

interface SyncState {
  isSyncing: boolean
  lastSync: string | null
  lastError: string | null
  /** The server refused the push because the account is read-only (failed charge, expired trial). */
  readOnly: boolean
}

/**
 * Sync state of the whole app: what is pending (outbox records plus deferred
 * REST actions), whether a run is going, the last error and when it last
 * finished. It syncs when the connection returns and every minute while online,
 * and tells the screens that read the API (`DATA_SYNCED`) to load again.
 */
export function useSync() {
  const isOnline = useOnlineStatus()
  const { isAdmin } = useRole()
  const isSyncingRef = useRef(false)
  const intervalRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined)

  const [state, setState] = useState<SyncState>({
    isSyncing: false,
    lastSync: null,
    lastError: null,
    readOnly: false,
  })

  // Live counts: an action made offline shows as pending the moment it is queued.
  const outboxCount = useLiveQuery(() => db.outbox.count(), [], 0)
  const actionCount = useLiveQuery(() => db.pending_actions.count(), [], 0)
  const pendingCount = (outboxCount ?? 0) + (actionCount ?? 0)

  const sync = useCallback(async () => {
    if (!navigator.onLine || isSyncingRef.current) return

    isSyncingRef.current = true
    setState((prev) => ({ ...prev, isSyncing: true, lastError: null }))

    const result = await syncAll(fetchWithAuth, { sendAction: fetchLive })
    const meta = await db.sync_meta.get('global')

    isSyncingRef.current = false
    setState((prev) => ({
      ...prev,
      isSyncing: false,
      lastSync: meta?.last_sync ?? null,
      lastError: result.success ? null : result.error,
      // A failed run says nothing about the account: keep what the last good one knew.
      readOnly: result.success ? !!result.readOnly : prev.readOnly,
    }))

    // Every screen that reads the API gets its saved copy for offline use.
    if (result.success) void warmApiCache(fetchWithAuth, fetchAllPages, Date.now(), { isAdmin })

    // The screens that read the API load again once the server has the changes,
    // or once the facilities this user may see are not the ones they showed.
    if (
      result.success &&
      (result.pushed > 0 || result.actions?.sent || result.actions?.rejected || result.scopeChanged)
    ) {
      announceDataSynced()
    }
  }, [isAdmin])

  // Keep a stable ref to sync so the interval always calls the latest version
  const syncRef = useRef(sync)
  useEffect(() => {
    syncRef.current = sync
  }, [sync])

  // Auto-sync: immediate on connect, then every 60 s
  useEffect(() => {
    if (!isOnline) {
      clearInterval(intervalRef.current)
      return
    }
    retryActionsNow()
      .catch(() => {})
      .finally(() => syncRef.current())
    intervalRef.current = setInterval(() => syncRef.current(), 60_000)
    return () => clearInterval(intervalRef.current)
  }, [isOnline])

  // A change queued while online (the connection dropped mid-request, or the
  // request failed) goes out right away instead of waiting for the minute.
  useEffect(() => {
    const onQueued = () => {
      if (navigator.onLine) syncRef.current()
    }
    window.addEventListener(PENDING_ACTIONS_CHANGED, onQueued)
    return () => window.removeEventListener(PENDING_ACTIONS_CHANGED, onQueued)
  }, [])

  // Load initial state from Dexie
  useEffect(() => {
    db.sync_meta.get('global').then((meta) => {
      if (meta?.last_sync) {
        setState((prev) => ({ ...prev, lastSync: meta.last_sync }))
      }
    })
  }, [])

  return { ...state, pendingCount, sync, isOnline }
}
