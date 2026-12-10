import { db } from '@/lib/db'
import { dropLegacyApiCache } from '@/lib/swCache'
import { clearLocalAvatar } from '@/lib/localAvatar'

const OWNER_ROW = 'owner'

function localTables() {
  return [
    db.animals,
    db.supplies,
    db.tools,
    db.production_batches,
    db.vaccine_records,
    db.crops,
    db.facilities,
    db.suppliers,
    db.purchases,
    db.losses,
    db.workers,
    db.sales,
    db.expenses,
    db.work_logs,
    db.payments,
    db.batch_movements,
    db.tool_maintenances,
    db.locations,
    db.pending_actions,
    db.outbox,
    db.sync_meta,
    db.sync_rejections,
    db.api_cache,
    db.local_effects,
  ]
}

/**
 * Empties the offline database: the data tables of every module, the outbox, the queue of deferred actions, the sync
 * refusals kept for the user and `sync_meta`. The `last_sync` marker has to go with the rows: left behind on
 * an empty database, the next login would ask only for changes and never get
 * back the records that were wiped.
 */
/** Changes that have not reached the server: outbox entries plus deferred actions. */
export async function pendingCount(): Promise<number> {
  return (await db.outbox.count()) + (await db.pending_actions.count())
}

export async function clearLocalData(): Promise<void> {
  // The API answers an older service worker kept in Cache Storage go with the rest
  // (`swCache.ts`). Not awaited: it never rejects, and the wipe must not wait on it.
  void dropLegacyApiCache()
  await clearLocalAvatar().catch(() => {})
  const tables = localTables()
  await db.transaction('rw', tables, async () => {
    await Promise.all(tables.map((t) => t.clear()))
  })
}

function decodeSegment(segment: string): unknown {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  return JSON.parse(atob(padded))
}

/**
 * `<tenant_id>:<user_id>` from the access token's claims, or null when there
 * is no token or it cannot be read. Nothing is verified here: the key only
 * tells whose data the local database holds, the server still checks the token.
 */
export function ownerFromToken(token: string | null): string | null {
  const segment = token?.split('.')[1]
  if (!segment) return null
  try {
    const claims = decodeSegment(segment) as { user_id?: unknown; tenant_id?: unknown }
    if (claims.user_id == null) return null
    return `${String(claims.tenant_id ?? '')}:${String(claims.user_id)}`
  } catch {
    return null
  }
}

/**
 * How many unsynced changes this device still holds from a different account
 * than `owner`, who is about to sign in. Signing in as someone else wipes the
 * local database (`claimLocalData`), pending changes included, so the login asks
 * before it does. Zero when it is the same account, a database with no owner yet,
 * or nothing waiting.
 */
export async function foreignPendingCount(owner: string | null): Promise<number> {
  if (!owner) return 0
  const stored = (await db.sync_meta.get(OWNER_ROW))?.owner ?? null
  if (stored === null || stored === owner) return 0
  return pendingCount()
}

/**
 * Makes the local database belong to `owner` before anything reads it or
 * pushes its outbox.
 *
 * An explicit logout already wipes it, but a session that expires sends the
 * user to the login page without one. Whoever logs in next must not see the
 * previous user's rows, nor push that user's outbox with their own token (into
 * their own tenant). The same user logging back in keeps everything, including
 * the edits still waiting to sync.
 *
 * A database written before this tag existed has no owner: it is wiped only if
 * its outbox is empty, so nothing unsynced is lost on the first run.
 */
export async function claimLocalData(owner: string | null): Promise<void> {
  if (!owner) return
  const stored = (await db.sync_meta.get(OWNER_ROW))?.owner ?? null
  if (stored === owner) return

  if (stored !== null || (await pendingCount()) === 0) {
    await clearLocalData()
  }
  await db.sync_meta.put({ id: OWNER_ROW, last_sync: null, owner })
}
