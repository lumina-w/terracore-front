import { db } from './db'
import { claimLocalData, ownerFromToken } from './localData'
import { fetchSyncPages, SYNC_MODELS, type SyncModel } from './sync'
import { getStoredToken, type fetchWithAuth as FetchWithAuth } from '@/services/auth'

type FetchFn = typeof FetchWithAuth

type SeedCounts = Record<SyncModel, number>

interface SeedResult {
  success: true
  counts: SeedCounts
}

interface SeedError {
  success: false
  error: string
}

function attachSyncFields<T extends Record<string, unknown>>(record: T) {
  return {
    ...record,
    _dirty: false,
    _synced_at: new Date().toISOString(),
  }
}

/**
 * First fill of the offline database: every page of `GET /sync/`, written in a
 * single transaction together with `last_sync`, so a seed cut halfway leaves
 * nothing that looks complete. Rows already deleted on the server are skipped:
 * a fresh database has nothing to remove.
 */
export async function seedLocalDB(fetch: FetchFn): Promise<SeedResult | SeedError> {
  try {
    await claimLocalData(ownerFromToken(getStoredToken()))

    const rows: Record<SyncModel, Record<string, unknown>[]> = {
      animals: [],
      supplies: [],
      tools: [],
      production_batches: [],
      vaccine_records: [],
    }
    const serverTimestamp = await fetchSyncPages(fetch, null, async (page, models) => {
      for (const model of models) {
        for (const record of page[model] ?? []) {
          if (!record.deleted_at) rows[model].push(attachSyncFields(record))
        }
      }
    })
    const now = new Date().toISOString()

    await db.transaction(
      'rw',
      [db.animals, db.supplies, db.tools, db.production_batches, db.vaccine_records, db.sync_meta],
      async () => {
        for (const model of SYNC_MODELS) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await (db[model] as any).bulkPut(rows[model])
        }
        await db.sync_meta.put({
          id: 'global',
          last_sync: serverTimestamp ?? now,
        })
      },
    )

    const counts = Object.fromEntries(
      SYNC_MODELS.map((model) => [model, rows[model].length]),
    ) as SeedCounts
    return { success: true, counts }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[TerraCore] seedLocalDB failed:', message)
    return { success: false, error: message }
  }
}

export async function isDBSeeded(): Promise<boolean> {
  try {
    // A database left by another user does not count as seeded for this one.
    await claimLocalData(ownerFromToken(getStoredToken()))
    const meta = await db.sync_meta.get('global')
    return !!meta && meta.last_sync !== null
  } catch {
    return false
  }
}
