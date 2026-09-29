import { useCallback, useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type SyncRejection } from '@/lib/db'

/**
 * The changes the server refused in a push of `/sync/`, newest first, as
 * `pushToServer` keeps them. The push already undid each one on this device;
 * this is how the user finds out which and why.
 *
 * `dismiss` only takes the notice away: it touches no record and no outbox
 * entry. There is no retry on purpose: the refused change was undone, and
 * sending it again would earn the same answer. If it is still needed, the user
 * makes it again. A notice also goes by itself once its record syncs.
 */
export function useSyncRejections() {
  const rows = useLiveQuery(() => db.sync_rejections.toArray(), [])

  const rejections = useMemo<SyncRejection[]>(
    () => [...(rows ?? [])].sort((a, b) => b.rejected_at.localeCompare(a.rejected_at)),
    [rows],
  )

  const dismiss = useCallback(async (id: string) => {
    await db.sync_rejections.delete(id)
  }, [])

  const dismissAll = useCallback(async () => {
    await db.sync_rejections.clear()
  }, [])

  return { rejections, loading: rows === undefined, dismiss, dismissAll }
}
