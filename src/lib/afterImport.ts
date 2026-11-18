import { fetchWithAuth } from '@/services/auth'
import { syncAll } from '@/lib/sync'

/**
 * A CSV import writes straight to the API, but the offline-first lists read
 * from Dexie. Pull the new rows into the local tables right away instead of
 * waiting for the next periodic sync, so the import shows without a reload.
 * Never throws: the import itself already succeeded.
 */
export async function syncAfterImport(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    await syncAll(fetchWithAuth)
  } catch {
    /* the periodic sync will catch up */
  }
}
