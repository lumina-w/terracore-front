import { db, type OutboxEntry } from './db'
import { claimLocalData, ownerFromToken } from './localData'
import { addToOutbox } from './outbox'
import { getStoredToken } from '@/services/auth'

type FetchFn = (url: string, options?: RequestInit) => Promise<Response>

export const SYNC_MODELS = [
  'animals',
  'supplies',
  'tools',
  'production_batches',
  'vaccine_records',
] as const
export type SyncModel = (typeof SYNC_MODELS)[number]

interface SyncRecord extends Record<string, unknown> {
  id: string
  updated_at: string
  deleted_at: string | null
  version: number
}

/**
 * One page of `GET /sync/`. A model with more rows than fit in a page comes
 * with `<model>_has_more` and `<model>_cursor`; the cursor is what the next
 * request sends back as `<model>_cursor`.
 */
export type SyncPage = { server_timestamp?: string } & Partial<Record<SyncModel, SyncRecord[]>> &
  Record<string, unknown>

/** A record the server refused (role, plan, facility or validation). */
interface RejectedRecord {
  model?: string
  id: string
  detail?: string
  errors?: Record<string, unknown>
  /** The server's copy, or null when the record does not exist there for you. */
  record?: SyncRecord | null
}

/**
 * `POST /sync/` answers flat lists: `accepted` holds record ids, `conflicts`
 * the server's copy of each record that won, and `rejected` one entry per
 * refused record. Maps keyed by model are read too, so the client does not
 * depend on which one a given backend sends.
 */
interface PushResponse {
  accepted?: string[] | Record<string, string[]>
  conflicts?: SyncRecord[] | Record<string, SyncRecord[]>
  rejected?: RejectedRecord[]
}

interface PullCounts {
  animals: number
  supplies: number
  tools: number
  production_batches: number
  vaccine_records: number
}

/** Pages a single pull may take before giving up: 500 rows each, per model. */
const MAX_PAGES = 1000

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function table(model: SyncModel): any {
  return db[model]
}

function isSyncModel(value: unknown): value is SyncModel {
  return typeof value === 'string' && (SYNC_MODELS as readonly string[]).includes(value)
}

function flatten<T>(value: T[] | Record<string, T[]> | undefined): T[] {
  if (!value) return []
  return Array.isArray(value) ? value : Object.values(value).flat()
}

/**
 * `last_sync` as the server expects it. The server emits `+00:00`, which older
 * backends could not parse; the same instant in `Z` form is read by both.
 * Milliseconds are the only precision lost, and they round down: the next pull
 * may repeat a row, never skip one.
 */
function lastSyncParam(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toISOString()
}

async function removeFromOutbox(model: string, recordId: string): Promise<void> {
  await db.outbox
    .where('record_id')
    .equals(recordId)
    .and((e) => e.model === model)
    .delete()
}

function pendingEntry(model: string, recordId: string): Promise<OutboxEntry | undefined> {
  return db.outbox
    .where('record_id')
    .equals(recordId)
    .and((e) => e.model === model)
    .first()
}

function versionOf(source: unknown): number | undefined {
  const v = (source as { version?: unknown } | null | undefined)?.version
  return typeof v === 'number' ? v : undefined
}

/** Puts the server's copy of a record in its table, or drops it if it is deleted. */
async function applyServerCopy(model: SyncModel, record: SyncRecord, syncedAt: string) {
  if (record.deleted_at) {
    await table(model).delete(record.id)
  } else {
    await table(model).put({ ...record, _dirty: false, _synced_at: syncedAt })
  }
}

/**
 * Walks every page of `GET /sync/` from `lastSync` and hands each one to
 * `onPage` together with the models it still covers.
 *
 * The first request asks for every model; the next ones only for the models
 * that reported more rows, each from its own cursor. A backend that reports
 * `<model>_has_more` without a cursor cannot page: what came is kept and the
 * loop stops there, as it did before paging existed.
 *
 * Returns the `server_timestamp` of the first page. That is the one to store as
 * the next `last_sync`: anything changed while the later pages were fetched is
 * newer than it and comes back in the next pull.
 */
export async function fetchSyncPages(
  fetch: FetchFn,
  lastSync: string | null,
  onPage: (page: SyncPage, models: readonly SyncModel[]) => Promise<void>,
): Promise<string | null> {
  let pending: SyncModel[] = [...SYNC_MODELS]
  const cursors: Partial<Record<SyncModel, string>> = {}
  let serverTimestamp: string | null = null

  for (let page = 0; pending.length > 0; page++) {
    if (page >= MAX_PAGES) throw new Error('pull failed: too many pages')

    const params = new URLSearchParams()
    if (lastSync) params.set('last_sync', lastSyncParam(lastSync))
    if (page > 0) {
      params.set('models', pending.join(','))
      for (const model of pending) params.set(`${model}_cursor`, cursors[model]!)
    }
    const query = params.toString()
    const res = await fetch(query ? `/api/v1/sync/?${query}` : '/api/v1/sync/')
    if (!res.ok) throw new Error(`pull failed: ${res.status}`)

    const data: SyncPage = await res.json()
    if (serverTimestamp === null) serverTimestamp = data.server_timestamp ?? null
    await onPage(data, pending)

    const next: SyncModel[] = []
    for (const model of pending) {
      const cursor = data[`${model}_cursor`]
      if (data[`${model}_has_more`] !== true || typeof cursor !== 'string' || !cursor) continue
      // A cursor that does not move would ask for the same page forever.
      if (cursor === cursors[model]) continue
      cursors[model] = cursor
      next.push(model)
    }
    pending = next
  }

  return serverTimestamp
}

export async function pullFromServer(fetch: FetchFn): Promise<{ pulled: PullCounts }> {
  const meta = await db.sync_meta.get('global')
  const lastSync = meta?.last_sync ?? null
  const now = new Date().toISOString()
  const counts: PullCounts = {
    animals: 0,
    supplies: 0,
    tools: 0,
    production_batches: 0,
    vaccine_records: 0,
  }

  const serverTimestamp = await fetchSyncPages(fetch, lastSync, async (data, models) => {
    for (const model of models) {
      const records: SyncRecord[] = data[model] ?? []
      const t = table(model)

      for (const record of records) {
        // Deleted on the server: whatever was queued for it is settled, a
        // delete confirmed and an edit lost to the delete.
        if (record.deleted_at !== null) {
          await t.delete(record.id)
          await removeFromOutbox(model, record.id)
          counts[model]++
          continue
        }

        const local = await t.get(record.id)
        const pending = await pendingEntry(model, record.id)

        if (pending && (pending.operation === 'delete' || local?._dirty)) {
          // A change still waits in the outbox, made on the version its entry
          // carries. The server only turns it down when it holds a newer
          // version (the rule the push applies), so until then the local row,
          // or its absence for a pending delete, is what stays on screen. An
          // edit kept by the push after a conflict or an accepted push lands
          // here in the pull that follows it. Past that version the server's
          // copy wins, except for a relative stock adjustment, which the push
          // still applies (`keepStaleStockAdjustment`).
          const base = versionOf(pending.payload) ?? versionOf(local) ?? 0
          if ((versionOf(record) ?? 0) > base) {
            if (!(await keepStaleStockAdjustment(model, pending, record))) {
              await t.put({ ...record, _dirty: false, _synced_at: now })
              await removeFromOutbox(model, record.id)
            }
            counts[model]++
          }
          continue
        }

        if (!local) {
          await t.put({ ...record, _dirty: false, _synced_at: now })
          counts[model]++
        } else if (!local._dirty) {
          await t.put({ ...record, _dirty: false, _synced_at: now })
          counts[model]++
        } else {
          // Conflict: compare versions (last-write-wins)
          const serverVer: number = record.version ?? 0
          const localVer: number = local.version ?? 0
          if (serverVer >= localVer) {
            // Server wins — overwrite local, remove from outbox
            await t.put({ ...record, _dirty: false, _synced_at: now })
            await removeFromOutbox(model, record.id)
            counts[model]++
          }
          // else client wins — keep local, will push later
        }
      }
    }
  })

  await db.sync_meta.put({
    id: 'global',
    last_sync: serverTimestamp ?? now,
  })

  return { pulled: counts }
}

/**
 * The 403 that `TrialExpiredMiddleware` answers to any write of a tenant whose
 * access is read-only (trial over, payment overdue or cancelled). It carries
 * `billing_status` next to `detail`, which is what tells it apart from a 403
 * about roles.
 */
async function isReadOnlyAccount(res: Response): Promise<boolean> {
  if (res.status !== 403) return false
  const body = await res.json().catch(() => null)
  return !!body && typeof body === 'object' && 'billing_status' in body
}

interface PushResult {
  pushed: number
  conflicts: number
  rejected: number
  /** The account is read-only: nothing was sent and the outbox waits for it. */
  readOnly?: boolean
}

function payloadFor(entry: OutboxEntry, local: Record<string, unknown> | undefined, now: string) {
  const payload: Record<string, unknown> = { ...entry.payload }
  // Entries queued before the outbox recorded versions: the row still has it.
  if (typeof payload.version !== 'number' && typeof local?.version === 'number') {
    payload.version = local.version
  }
  if (entry.operation === 'delete') payload.deleted_at = payload.deleted_at ?? now
  return payload
}

/** Bookkeeping of a payload or a row, never an edit of the user's. */
const SYNC_FIELDS = new Set([
  'id',
  'version',
  'updated_at',
  'deleted_at',
  'quantity_base',
  'adjustment_id',
])

function isSyncField(key: string): boolean {
  return key.startsWith('_') || SYNC_FIELDS.has(key)
}

function sameValue(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

/** A stock as a number: the server sends decimals as strings ("25.00"). */
function stockOf(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

function roundStock(value: number): number {
  return Math.round(value * 100) / 100
}

/** The user's fields of `payload` whose value differs from the record as it was sent. */
function changedSince(
  sentState: Record<string, unknown>,
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const edit: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(payload)) {
    if (!isSyncField(key) && !sameValue(value, sentState[key])) edit[key] = value
  }
  return edit
}

/**
 * Keeps the relative stock adjustment of a pending change the server has moved
 * past. The pull finds one when the push did not send it: a read-only account,
 * whose push is refused as a whole, or an entry the server did not answer for.
 * Returns false when there is none, and the caller lets the server's copy win
 * as usual.
 *
 * The push would not drop it: /sync/ applies `quantity - quantity_base` on top
 * of its current stock even when the entry's `version` is old, and only the
 * other fields lose against the server (`_apply_stale` in the backend). So
 * the pull does the same: the row takes the server's copy, and only the
 * adjustment stays queued, with its own difference and `adjustment_id` (a
 * retry of an adjustment the server already recorded is skipped by that id).
 * Its base moves to the server's stock, the one the row now shows, so a later
 * offline adjustment adds up in the same terms, and its version to the
 * server's, the one the row carries and an offline adjustment copies. An
 * absolute quantity, from entries queued by an older app, is still dropped:
 * the server would drop it too.
 */
async function keepStaleStockAdjustment(
  model: SyncModel,
  pending: OutboxEntry,
  server: SyncRecord,
): Promise<boolean> {
  if (model !== 'supplies' || pending.operation !== 'update' || pending.id === undefined) {
    return false
  }
  const queued = stockOf(pending.payload.quantity)
  const base = stockOf(pending.payload.quantity_base)
  const serverStock = stockOf(server.quantity)
  const version = versionOf(server)
  if (queued === undefined || base === undefined || serverStock === undefined) return false
  // The server skips an adjustment that moves nothing.
  if (version === undefined || queued === base) return false

  const quantity = roundStock(serverStock + queued - base)
  const adjustmentId = pending.payload.adjustment_id
  await db.outbox.update(pending.id, {
    payload: {
      id: server.id,
      quantity,
      quantity_base: serverStock,
      ...(adjustmentId ? { adjustment_id: adjustmentId } : {}),
      version,
    },
  })
  await table(model).put({ ...server, quantity, version, _dirty: true, _synced_at: null })
  return true
}

/**
 * Keeps what was queued while a push was in flight when that push comes back
 * as a conflict, or rejected with the server's copy (`keepAfterRejection`).
 * Returns false when there is nothing to keep, and the caller lets the
 * server's copy win as usual.
 *
 * What was sent lost against the server, or was refused by it, so only what
 * changed after it was sent stays queued: the fields whose value differs from
 * the record as it was sent (`sentState`, the row plus the payload). A field
 * queued again with the value that was sent is left out, so a refused value
 * is never sent again. It is rebased on the server's version, so the next push
 * is not stale again, and the row shows the server's copy with that edit on
 * top.
 *
 * A stock adjustment is kept as the difference made in flight, rebased on the
 * stock the server's copy brought. /sync/ applies `quantity - quantity_base` on
 * top of its own stock. In a conflict it has already applied the relative
 * adjustment that was sent, and sending the whole queued difference again
 * would count that part twice; in a rejection it applied none of it, and the
 * refused part must not travel again. Either way only the difference made in
 * flight is pending, on top of the server's stock. The base moves to that
 * stock, the same the row now shows, so a later offline adjustment (which
 * takes the row's quantity as its base and keeps this one) adds up in the same
 * terms.
 *
 * A delete made in flight is kept too, on the server's version: the record
 * stays gone and the next push deletes it, unless the server refuses it.
 */
async function keepInFlightChange(
  model: SyncModel,
  sent: OutboxEntry,
  sentState: Record<string, unknown>,
  current: OutboxEntry | undefined,
  server: SyncRecord,
): Promise<boolean> {
  // Deleted on the server: there is nothing left to edit or delete.
  if (server.deleted_at) return false
  const version = versionOf(server)
  if (version === undefined) return false

  if (sent.operation !== 'delete') {
    if (!current && sent.operation === 'create') {
      // Its creation was queued, conflicted because the server already had it,
      // and was deleted in flight: the outbox dropped both, the delete must go.
      await addToOutbox(model, 'delete', sent.record_id, { id: sent.record_id, version })
      return true
    }
    if (current?.operation === 'delete' && current.created_at !== sent.created_at) {
      await db.outbox.update(current.id!, { payload: { ...current.payload, version } })
      await table(model).delete(sent.record_id)
      return true
    }
  }
  if (!current || current.created_at === sent.created_at || current.operation === 'delete') {
    return false
  }

  const edit = changedSince(sentState, current.payload)

  if (model === 'supplies' && 'quantity' in edit) {
    const queued = stockOf(current.payload.quantity)
    // Where the sent part ends: the quantity sent, or the base of an
    // adjustment that was only made in flight.
    const sentUpTo = stockOf(sent.payload.quantity) ?? stockOf(current.payload.quantity_base)
    const serverStock = stockOf(server.quantity)
    if (queued !== undefined && sentUpTo !== undefined && serverStock !== undefined) {
      const adjustmentId = current.payload.adjustment_id
      edit.quantity = roundStock(serverStock + queued - sentUpTo)
      edit.quantity_base = serverStock
      // An id the server already recorded would make it skip this adjustment.
      edit.adjustment_id =
        adjustmentId && adjustmentId !== sent.payload.adjustment_id
          ? adjustmentId
          : crypto.randomUUID()
    }
  }
  if (Object.keys(edit).length === 0) return false

  await db.outbox.update(current.id!, {
    // The server's copy proves it has it: no longer a creation.
    operation: current.operation === 'create' ? 'update' : current.operation,
    payload: { id: sent.record_id, ...edit, version },
  })
  const shown = Object.fromEntries(Object.entries(edit).filter(([key]) => !isSyncField(key)))
  await table(model).put({
    ...server,
    ...shown,
    version,
    _dirty: true,
    _synced_at: null,
  })
  return true
}

/**
 * Keeps what was queued while a push was in flight when that push comes back
 * rejected. The server refused what was sent, not what was queued after it,
 * but nothing is kept that would only earn the same refusal. Returns false
 * when there is nothing to keep, and the caller undoes the change as usual.
 *
 * - Without `errors` the refusal is about the write itself, not the values
 *   sent (role, plan, access to the facility, a record of another tenant):
 *   any change to the record gets the same answer, so nothing is kept.
 * - With the server's copy (`record`), `keepInFlightChange` keeps the fields
 *   changed in flight, rebased on that copy, and they never include a value
 *   the server refused. A stock adjustment keeps only its difference made in
 *   flight, on the server's stock, which the refused one never reached.
 * - Without it the record does not exist on the server for this user, and only
 *   a creation can be retried. It has to travel whole, refused fields
 *   included, so it is kept only when the edit made in flight changed every
 *   field the server refused; otherwise it would be the same creation again.
 *
 * A kept change is sent once more. If that push is refused too and nothing
 * new was queued in flight, it is dropped like any rejection: each retry takes
 * a new edit of the user, so a refused change never loops.
 */
async function keepAfterRejection(
  model: SyncModel,
  sent: OutboxEntry,
  sentState: Record<string, unknown>,
  current: OutboxEntry | undefined,
  rejection: RejectedRecord,
): Promise<boolean> {
  const refused = Object.keys(rejection.errors ?? {})
  if (refused.length === 0) return false
  if (rejection.record) {
    return keepInFlightChange(model, sent, sentState, current, rejection.record)
  }
  if (sent.operation !== 'create' || current?.operation !== 'create') return false
  if (current.created_at === sent.created_at) return false
  const edit = changedSince(sentState, current.payload)
  // The row already shows the queued creation: it stays as it is.
  return refused.every((field) => field in edit)
}

export async function pushToServer(fetch: FetchFn): Promise<PushResult> {
  const entries = await db.outbox.toArray()
  if (entries.length === 0) return { pushed: 0, conflicts: 0, rejected: 0 }

  const now = new Date().toISOString()
  const body: Partial<Record<SyncModel, Record<string, unknown>[]>> = {}
  const sent = new Map<number, Record<string, unknown>>()
  const modelOf = new Map<string, SyncModel>()
  // Per record: its outbox entry and the record as it was sent (row + payload).
  const entryOf = new Map<string, OutboxEntry>()
  const sentState = new Map<string, Record<string, unknown>>()

  for (const entry of entries) {
    const model = entry.model as SyncModel
    const local = await table(model).get(entry.record_id)
    const payload = payloadFor(entry, local, now)
    if (!body[model]) body[model] = []
    body[model]!.push(payload)
    if (entry.id !== undefined) sent.set(entry.id, payload)
    modelOf.set(entry.record_id, model)
    entryOf.set(entry.record_id, entry)
    sentState.set(entry.record_id, { ...(local ?? {}), ...entry.payload })
  }

  const res = await fetch('/api/v1/sync/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    if (await isReadOnlyAccount(res)) {
      return { pushed: 0, conflicts: 0, rejected: 0, readOnly: true }
    }
    throw new Error(`push failed: ${res.status}`)
  }

  const response: PushResponse = await res.json()
  const syncNow = new Date().toISOString()
  const accepted = new Set(flatten(response.accepted))

  let pushed = 0
  for (const entry of entries) {
    if (entry.id === undefined || !accepted.has(entry.record_id)) continue
    pushed++
    const model = entry.model as SyncModel
    const sentVersion = sent.get(entry.id)?.version
    // The server moves a record it updates one version up.
    const newVersion =
      entry.operation === 'update' && typeof sentVersion === 'number' ? sentVersion + 1 : undefined
    const current = await db.outbox.get(entry.id)

    if (!current && entry.operation === 'create') {
      // Deleted while its creation was in flight: the outbox dropped both, but
      // the server did create it, so the delete still has to go.
      await addToOutbox(model, 'delete', entry.record_id, { id: entry.record_id })
      continue
    }
    if (current && current.created_at !== entry.created_at) {
      // Edited again while the push was in flight: keep the newer edit queued,
      // on top of the version the server now has. A stock adjustment is rebased
      // too: the server already applied it up to the quantity that was sent,
      // so only what came after is still pending.
      const rebased: Record<string, unknown> = { ...current.payload }
      if (newVersion !== undefined) rebased.version = newVersion
      const sentQuantity = sent.get(entry.id)?.quantity
      if (rebased.quantity_base !== undefined && sentQuantity !== undefined) {
        rebased.quantity_base = sentQuantity
      }
      if (newVersion !== undefined || rebased.quantity_base !== current.payload.quantity_base) {
        await db.outbox.update(entry.id, { payload: rebased })
      }
      // The row moves to that version too: an offline stock adjustment copies
      // the row's version into the outbox, and the old one would be stale.
      if (newVersion !== undefined) {
        await table(model).update(entry.record_id, { version: newVersion })
      }
      continue
    }
    await db.outbox.delete(entry.id)
    await table(model).update(entry.record_id, {
      _dirty: false,
      _synced_at: syncNow,
      ...(newVersion !== undefined ? { version: newVersion } : {}),
    })
  }

  // Conflicts: the server's copy wins over what was sent. Whatever was queued
  // for the record while the push was in flight is newer than that copy and
  // stays queued on top of it (`keepInFlightChange`).
  const conflicts = flatten(response.conflicts)
  for (const record of conflicts) {
    const model = modelOf.get(record.id)
    if (!model) continue
    const entry = entryOf.get(record.id)!
    const current = entry.id !== undefined ? await db.outbox.get(entry.id) : undefined
    if (await keepInFlightChange(model, entry, sentState.get(record.id)!, current, record)) {
      continue
    }
    await applyServerCopy(model, record, syncNow)
    await removeFromOutbox(model, record.id)
  }

  // Rejections: the change is undone, back to the server's copy, or gone if the
  // server has none. Kept in the outbox it would be refused again every minute.
  // What was queued for the record while the push was in flight was never
  // sent, and stays queued unless it would earn the same refusal
  // (`keepAfterRejection`).
  const rejected = response.rejected ?? []
  for (const item of rejected) {
    const model = isSyncModel(item.model) ? item.model : modelOf.get(item.id)
    if (!model) continue
    console.warn('[TerraCore] sync rejected', model, item.id, item.detail ?? '')
    const entry = entryOf.get(item.id)
    if (entry && entry.model === model) {
      const current = entry.id !== undefined ? await db.outbox.get(entry.id) : undefined
      if (await keepAfterRejection(model, entry, sentState.get(item.id)!, current, item)) continue
    }
    if (item.record) {
      await applyServerCopy(model, item.record, syncNow)
    } else {
      await table(model).delete(item.id)
    }
    await removeFromOutbox(model, item.id)
  }

  return { pushed, conflicts: conflicts.length, rejected: rejected.length }
}

type SyncSuccess = {
  success: true
  pushed: number
  conflicts: number
  rejected: number
  readOnly?: boolean
  pulled: PullCounts
}
type SyncFailure = { success: false; error: string }

/**
 * Push, then pull. A read-only account cannot push, but it still pulls: its
 * outbox waits and the data on screen keeps up with the server.
 */
export async function syncAll(fetch: FetchFn): Promise<SyncSuccess | SyncFailure> {
  try {
    await claimLocalData(ownerFromToken(getStoredToken()))
    const pushResult = await pushToServer(fetch)
    const pullResult = await pullFromServer(fetch)
    return { success: true, ...pushResult, ...pullResult }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[TerraCore] sync failed:', message)
    return { success: false, error: message }
  }
}
