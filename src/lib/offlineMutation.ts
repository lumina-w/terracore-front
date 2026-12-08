import { addToOutbox } from '@/lib/outbox'
import { db, type SyncModelKey } from '@/lib/db'
import { throwApiError } from '@/lib/apiError'
import { applyServerAnswer } from '@/lib/sync'
import { settleSentEffects } from '@/lib/localEffects'

type Model = SyncModelKey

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
  const { model, operation, record_id, apiCall, onSuccess, isOnline } = opts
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
      } else if (serverRecord && typeof serverRecord === 'object') {
        // A change of this record made offline may still wait in the outbox:
        // the row keeps it and stays dirty, or the entry is settled against
        // the answer the way the pull would (`applyServerAnswer`).
        const answer = serverRecord as Record<string, unknown>
        if (!(await applyServerAnswer(model, record_id, answer))) {
          // The REST serializers leave out sync fields (`updated_at`, ...,
          // and `version` on older backends): keep the ones the row already
          // had, or the next offline edit would be sent without its version.
          const existing = await t.get(record_id)
          await t.put({
            ...(existing ?? {}),
            ...answer,
            version: versionOf(answer) ?? versionOf(existing) ?? 1,
            _dirty: false,
            _synced_at: now,
          })
        }
      }
      // The answer carries the supply's server stock, which already has what the
      // records the server accepted consumed.
      if (model === 'supplies' && operation !== 'delete') await settleSentEffects([record_id])
      onSuccess?.(serverRecord)
      return { success: true, data: serverRecord }
    }

    // The connection dropped while we thought we were online: queue it.
    await queueLocally(opts, now)
    return { success: false, offline: true }
  }

  await queueLocally(opts, now)
  return { success: true, offline: true }
}

function versionOf(row: unknown): number | undefined {
  const v = (row as { version?: unknown } | null | undefined)?.version
  return typeof v === 'number' ? v : undefined
}

/**
 * Queues the write and reflects it in the local row.
 *
 * An update is merged into the row it edits instead of replacing it: the form
 * payload does not carry `facility`, `version` or any field the screen does not
 * edit, and a row without its `facility` drops out of the facility view until
 * the next pull.
 */
/**
 * `now` written the way the server writes its stamps (America/Bogota, no DST),
 * so code that reads the month from the first characters agrees with it.
 */
function bogotaStamp(now: string): string {
  return new Date(Date.parse(now) - 5 * 3600 * 1000).toISOString().replace('Z', '-05:00')
}

async function queueLocally(opts: MutationOptions, now: string): Promise<void> {
  const { model, operation, record_id, payload } = opts
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const t = db[model] as any

  // Before touching the row: the outbox reads the version it had.
  await addToOutbox(model, operation, record_id, payload)

  if (operation === 'delete') {
    await t.delete(record_id)
    return
  }

  const existing = await t.get(record_id)
  const edited = Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined))
  await t.put({
    ...(existing ?? {}),
    ...edited,
    id: record_id,
    _dirty: true,
    _synced_at: null,
    updated_at: now,
    // A creation made here has no server stamp yet: without one it is left out of
    // "created this month" counts until it syncs. The pull brings the server's.
    ...(operation === 'create' && !existing?.created_at && !edited.created_at
      ? { created_at: bogotaStamp(now) }
      : {}),
    deleted_at: null,
    version: versionOf(payload) ?? versionOf(existing) ?? 1,
  })
}
