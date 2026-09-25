import { addToOutbox } from './outbox'
import { db } from './db'
import { throwApiError } from './apiError'

type Model = 'animals' | 'supplies' | 'tools' | 'production_batches' | 'vaccine_records'

interface MutationOptions {
  model: Model
  operation: 'create' | 'update' | 'delete'
  record_id: string
  payload: Record<string, unknown>
  apiCall: () => Promise<Response>
  onSuccess?: (serverRecord: unknown) => void
  isOnline: boolean
}

type MutationResult =
  { success: true; data?: unknown; offline?: boolean } | { success: false; offline?: boolean }

/**
 * True when the request never reached the server: `fetch` rejects with a
 * TypeError when there is no connection (or DNS/TLS fails). Any other error,
 * and any response at all, means the server was reachable.
 */
export function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError
}

/**
 * Online, the write goes straight to the API and Dexie is only touched once the
 * server confirms it, so a rejection leaves no optimistic row to roll back.
 *
 * Only a request that never reached the server is queued in the outbox. A
 * response of any status is the server's answer: a 400/403/500 is thrown as an
 * `ApiError` with the backend's message and is not queued, because the outbox
 * is replayed through `POST /sync/`, which skips the role, plan and validation
 * checks the REST endpoint just applied. That includes a 401 that is still 401
 * after `fetchWithAuth` tried to refresh the token.
 */
export async function offlineMutation(opts: MutationOptions): Promise<MutationResult> {
  const { model, operation, record_id, payload, apiCall, onSuccess, isOnline } = opts
  const now = new Date().toISOString()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const t = db[model] as any

  if (isOnline) {
    let res: Response | null = null
    try {
      res = await apiCall()
    } catch (e) {
      if (!isNetworkError(e)) throw e
    }

    if (res) {
      if (!res.ok) await throwApiError(res)

      const serverRecord = operation !== 'delete' ? await res.json().catch(() => null) : null

      if (operation === 'delete') {
        await t.delete(record_id)
      } else if (serverRecord) {
        await t.put({ ...serverRecord, _dirty: false, _synced_at: now })
      }
      onSuccess?.(serverRecord)
      return { success: true, data: serverRecord }
    }

    // The connection dropped while we thought we were online: queue it.
    await addToOutbox(model, operation, record_id, payload)
    if (operation !== 'delete') {
      await t.put({
        ...payload,
        id: record_id,
        _dirty: true,
        _synced_at: null,
        updated_at: now,
        deleted_at: null,
      })
    }
    return { success: false, offline: true }
  }

  // Offline path
  await addToOutbox(model, operation, record_id, payload)
  if (operation !== 'delete') {
    await t.put({
      ...payload,
      id: record_id,
      _dirty: true,
      _synced_at: null,
      updated_at: now,
      deleted_at: null,
      version: typeof payload.version === 'number' ? payload.version : 1,
    })
  } else {
    await t.delete(record_id)
  }
  return { success: true, offline: true }
}
