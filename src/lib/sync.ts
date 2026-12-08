import { db, type OutboxEntry, type SyncModelKey, type SyncRejection } from '@/lib/db'
import { roundQty } from '@/lib/quantity'
import { dropFacilityScopedReads } from '@/lib/apiCache'
import { claimLocalData, ownerFromToken } from '@/lib/localData'
import { addToOutbox } from '@/lib/outbox'
import { markEffectSent, purgeEffects, settleSentEffects } from '@/lib/localEffects'
import { processPendingActions } from '@/lib/pendingActions'
import { nextPlanOf, PLAN_DISPLAY_NAME } from '@/lib/plan'
import { readStatusCache } from '@/lib/statusCache'
import { resetWarmCache } from '@/lib/warmCache'
import { getStoredToken } from '@/services/auth'

type FetchFn = (url: string, options?: RequestInit) => Promise<Response>

/**
 * Every model `/sync/` carries, in the order they are pushed. A record goes
 * after what it points at: facilities first (everything can live in one), then
 * crops and suppliers, the inventory and animals, and last what refers to
 * those (purchases, losses). The server applies the batch in its own order,
 * which is the same.
 */
export const SYNC_MODELS = [
  'facilities',
  'locations',
  'crops',
  'suppliers',
  'animals',
  'supplies',
  'tools',
  'tool_maintenances',
  'production_batches',
  'batch_movements',
  'vaccine_records',
  'purchases',
  'workers',
  'sales',
  'expenses',
  'work_logs',
  'payments',
  'losses',
] as const satisfies readonly SyncModelKey[]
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

/**
 * The facilities the server cut a pull by (`facility_scope` of `GET /sync/`):
 * `null` for a user with no restriction (an admin never has one), or the ids of
 * the facilities a restricted user may see, possibly none.
 */
export type FacilityScope = string[] | null

/** `sync_meta` row that remembers the scope the rows on this device were cut by. */
export const FACILITY_SCOPE = 'facility_scope'

/**
 * The scope a page states, with its ids sorted, or `undefined` when it states
 * none: an older backend does not send the field, and anything else than `null`
 * or a list of ids is not a scope. `undefined` always means "not known", never
 * "no restriction" and never "no facility".
 */
function facilityScopeOf(page: SyncPage): FacilityScope | undefined {
  const raw = page.facility_scope
  if (raw === null) return null
  if (Array.isArray(raw) && raw.every((id) => typeof id === 'string')) return [...raw].sort()
  return undefined
}

/** A record the server refused (role, plan, facility or validation). */
interface RejectedRecord {
  model?: string
  id: string
  /** Stable code of a refusal that has one (today `plan_limit_reached`). */
  code?: string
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
  /** What the server changed in a creation it accepted (a crop code that was taken). */
  reconciled?: { model?: string; id: string; record?: SyncRecord | null }[]
  /**
   * Notices about records that ARE in `accepted`: something the server could
   * not do for them without refusing the record. Today, the applied dose of a
   * vaccination it did not discount for lack of stock (`dose_not_discounted`).
   * Absent on a backend from before it discounted the dose.
   */
  warnings?: { model?: string; id: string; code?: string; detail?: string }[]
}

type PullCounts = Record<SyncModel, number>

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

/** What a walk over the pages of `GET /sync/` found. */
export interface SyncWalk {
  /** `server_timestamp` of the first page. */
  serverTimestamp: string | null
  /** Every model was read to its last page: none stopped with rows left unread. */
  complete: boolean
  /** The facility scope the first page stated, or `undefined` when it stated none. */
  scope: FacilityScope | undefined
  /** No later page stated another scope than the first: the rows were all cut alike. */
  scopeSteady: boolean
}

/**
 * The scope a walk can vouch for the rows it read: stated by the backend, the
 * same on every page, and with no page left unread. `undefined` otherwise.
 */
export function scopeOfWalk(walk: SyncWalk): FacilityScope | undefined {
  return walk.complete && walk.scopeSteady ? walk.scope : undefined
}

/**
 * Walks every page of `GET /sync/` from `lastSync` and hands each one to
 * `onPage` together with the models it still covers.
 *
 * The first request asks for every model; the next ones only for the models
 * that reported more rows, each from its own cursor. A backend that reports
 * `<model>_has_more` without a cursor cannot page: what came is kept and the
 * loop stops there, as it did before paging existed, and the walk is not
 * `complete`.
 *
 * `serverTimestamp` is the one of the first page. That is the one to store as
 * the next `last_sync`: anything changed while the later pages were fetched is
 * newer than it and comes back in the next pull.
 *
 * `scope` is the facility scope of the first page too, for the same reason: the
 * server reads it before the rows, so a scope that changed while the pages were
 * fetched is the newer one and the next pull states it. `scopeSteady` says
 * whether every page agreed with the first.
 */
export async function walkSyncPages(
  fetch: FetchFn,
  lastSync: string | null,
  onPage: (page: SyncPage, models: readonly SyncModel[]) => Promise<void>,
): Promise<SyncWalk> {
  let pending: SyncModel[] = [...SYNC_MODELS]
  const cursors: Partial<Record<SyncModel, string>> = {}
  let serverTimestamp: string | null = null
  let complete = true
  let scope: FacilityScope | undefined
  let scopeSteady = true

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
    const stated = facilityScopeOf(data)
    if (page === 0) scope = stated
    else if (stated !== undefined && !sameValue(scope, stated)) scopeSteady = false
    await onPage(data, pending)

    const next: SyncModel[] = []
    for (const model of pending) {
      if (data[`${model}_has_more`] !== true) continue
      const cursor = data[`${model}_cursor`]
      // No cursor, or one that does not move and would ask for the same page
      // forever: the rows past this page stay unread.
      if (typeof cursor !== 'string' || !cursor || cursor === cursors[model]) {
        complete = false
        continue
      }
      cursors[model] = cursor
      next.push(model)
    }
    pending = next
  }

  return { serverTimestamp, complete, scope, scopeSteady }
}

/** `sync_meta` row whose `last_sync` is when the last full pull ended, or null to ask for one. */
const FULL_PULL = 'full_pull'
const FULL_PULL_EVERY_MS = 24 * 60 * 60 * 1000

/**
 * Makes the next sync pull everything instead of what changed (see
 * `dropOutOfScope`). For when what this user may see could have changed and
 * the server has not said so yet: a change of the facilities they have access
 * to made on this device, or a push refused without the server's copy. A
 * change the server states in the pull (`facility_scope`) needs no request:
 * `pullFromServer` sees it by itself.
 */
export async function requestFullPull(): Promise<void> {
  await db.sync_meta.put({ id: FULL_PULL, last_sync: null })
}

/**
 * Whether the next pull has to ask for everything: when `requestFullPull`
 * asked for it, or a day after the last one. A device that never recorded one
 * starts counting now instead: it has just been seeded, which read everything,
 * or it predates the full pull and gets its first one a day later.
 */
async function fullPullDue(): Promise<boolean> {
  const row = await db.sync_meta.get(FULL_PULL)
  if (!row) {
    await db.sync_meta.put({ id: FULL_PULL, last_sync: new Date().toISOString() })
    return false
  }
  if (!row.last_sync) return true
  const last = Date.parse(row.last_sync)
  return Number.isNaN(last) || Date.now() - last >= FULL_PULL_EVERY_MS
}

/**
 * Drops the rows the server no longer lets this user see, after a pull that
 * asked for everything and read every page: that pull returns exactly the
 * records visible to the user (`build_pull` cuts them by tenant and by
 * `scope_to_permitted_facilities`), so a row it did not bring is out of their
 * scope, most often because they lost access to its facility. The incremental
 * pull cannot tell: it only brings rows changed after `last_sync`, and a
 * record that leaves the scope does not change, it just stops coming.
 *
 * Only rows with nothing of this device's to lose go, the conservative side:
 * never one marked dirty, one with an entry in the outbox (its push gets the
 * server's answer for it, a refusal if it is out of scope), or one written
 * after the pull started (an online write the next pull brings).
 */
async function dropOutOfScope(
  seen: Record<SyncModel, Set<string>>,
  startedAt: string,
): Promise<number> {
  const queued = new Set((await db.outbox.toArray()).map((e) => `${e.model}:${e.record_id}`))
  let removed = 0
  for (const model of SYNC_MODELS) {
    const t = table(model)
    const rows: Record<string, unknown>[] = await t.toArray()
    for (const row of rows) {
      const id = String(row.id)
      if (seen[model].has(id) || row._dirty || queued.has(`${model}:${id}`)) continue
      if (typeof row._synced_at === 'string' && row._synced_at >= startedAt) continue
      await t.delete(id)
      removed++
    }
  }
  return removed
}

interface PullRun {
  pulled: PullCounts
  removed: number
  walk: SyncWalk
  /** It asked for everything and read every page, so `dropOutOfScope` ran. */
  reconciled: boolean
}

/**
 * One pull: what changed on the server since `last_sync`, or everything when
 * there is no `last_sync` or `full` asks for it. A full pull that reads every
 * page also drops the rows the server no longer lets this user see
 * (`dropOutOfScope`).
 */
async function pullOnce(fetch: FetchFn, full: boolean): Promise<PullRun> {
  const meta = await db.sync_meta.get('global')
  const lastSync = full ? null : (meta?.last_sync ?? null)
  const now = new Date().toISOString()
  const counts = Object.fromEntries(SYNC_MODELS.map((m) => [m, 0])) as PullCounts
  // Every id a full pull brings, deleted or not: what the user may still see.
  const seen =
    lastSync === null
      ? (Object.fromEntries(SYNC_MODELS.map((m) => [m, new Set<string>()])) as Record<
          SyncModel,
          Set<string>
        >)
      : null

  // Supplies whose server figure was written into their row by this pull: the
  // provisional stock effects already sent for them are in it (`localEffects`).
  const incorporated = new Set<string>()

  const walk = await walkSyncPages(fetch, lastSync, async (data, models) => {
    for (const model of models) {
      const records: SyncRecord[] = data[model] ?? []
      const t = table(model)

      for (const record of records) {
        seen?.[model].add(record.id)
        // Deleted on the server: whatever was queued for it is settled, a
        // delete confirmed and an edit lost to the delete.
        if (record.deleted_at !== null) {
          await noteLostEdit(
            model,
            await pendingEntry(model, record.id),
            (await t.get(record.id)) ?? undefined,
            record,
          )
          await t.delete(record.id)
          await removeFromOutbox(model, record.id)
          counts[model]++
          continue
        }

        const local = await t.get(record.id)
        const pending = await pendingEntry(model, record.id)

        if (pending && (pending.operation === 'delete' || local)) {
          // A change still waits in the outbox, made on the version its entry
          // carries. The server only turns it down when it holds a newer
          // version (the rule the push applies), so until then the local row,
          // or its absence for a pending delete, is what stays on screen. An
          // edit kept by the push after a conflict or an accepted push lands
          // here in the pull that follows it. Past that version the server's
          // copy wins, except for a relative stock adjustment, which the push
          // still applies (`keepStaleStockAdjustment`).
          //
          // The entry decides, not the row's `_dirty` mark: an online write
          // stored before `applyServerAnswer` existed could leave the row clean
          // with its entry still queued, and the row has to keep it too.
          const base = versionOf(pending.payload) ?? versionOf(local) ?? 0
          if ((versionOf(record) ?? 0) > base) {
            if (!(await keepStaleStockAdjustment(model, pending, record))) {
              await noteLostEdit(model, pending, local ?? undefined, record)
              await t.put({ ...record, _dirty: false, _synced_at: now })
              await removeFromOutbox(model, record.id)
            }
            if (model === 'supplies') incorporated.add(record.id)
            counts[model]++
          }
          continue
        }

        if (!local) {
          await t.put({ ...record, _dirty: false, _synced_at: now })
          if (model === 'supplies') incorporated.add(record.id)
          counts[model]++
        } else if (!local._dirty) {
          await t.put({ ...record, _dirty: false, _synced_at: now })
          if (model === 'supplies') incorporated.add(record.id)
          counts[model]++
        } else {
          // Conflict: compare versions (last-write-wins)
          const serverVer: number = record.version ?? 0
          const localVer: number = local.version ?? 0
          if (serverVer >= localVer) {
            // Server wins: overwrite local, remove from outbox
            await t.put({ ...record, _dirty: false, _synced_at: now })
            await removeFromOutbox(model, record.id)
            if (model === 'supplies') incorporated.add(record.id)
            counts[model]++
          }
          // else client wins: keep local, will push later
        }
      }
    }
  })

  // The server's stock now includes what the records it accepted consumed, so
  // their provisional effects stop counting. A supply this device holds a change
  // of keeps them until its own row is replaced (`settleSentEffects`).
  await settleSentEffects(incorporated, now)
  if (walk.complete) await settleSentEffects('clean', now)

  const reconciled = seen !== null && walk.complete
  const removed = reconciled ? await dropOutOfScope(seen, now) : 0

  await db.sync_meta.put({
    id: 'global',
    last_sync: walk.serverTimestamp ?? now,
  })
  if (reconciled) await db.sync_meta.put({ id: FULL_PULL, last_sync: now })

  return { pulled: counts, removed, walk, reconciled }
}

/**
 * Brings what changed on the server since `last_sync`, or everything when
 * there is no `last_sync` or `full` asks for it (`pullOnce`), and catches up
 * with a change of the user's facility scope.
 *
 * An access granted or revoked changes no row, so the incremental pull cannot
 * tell: the rows of a facility lost just stop coming and stay readable on the
 * device, and the older rows of a facility gained are behind `last_sync`. The
 * server states the scope it cut the pull by (`facility_scope`) and this device
 * remembers the one of its last settled pull (`sync_meta`, wiped with the rest
 * by `clearLocalData`). When they differ, or the device never recorded one, the
 * pull is done again asking for everything and reading every page: that brings
 * what the user gained and `dropOutOfScope` drops what they lost, records with
 * no facility included (a restricted user does not get them) and the ones that
 * inherit their facility (a vaccine record through its animal, the lines of a
 * purchase with it). The device then holds what a new sign-in would, plus its
 * own pending changes. The saved reads of the REST screens go too
 * (`dropFacilityScopedReads`), and the warm-up saves them again right after.
 * `facilities` is not cut by scope on the server, so it is not here either.
 *
 * Nothing pending is lost: `dropOutOfScope` never touches a dirty row or one
 * with an outbox entry, and `syncAll` pushes before it pulls, so an entry that
 * points at a facility lost was already refused by the server and is in the
 * "Cambios rechazados" tray by the time the scope is looked at. A pull made on
 * its own keeps those rows until the push that settles them.
 *
 * The new scope is recorded only once that full pull is settled. It is
 * forgotten first, so a pull cut short by the network, or a scope that moved
 * again between pages, is noticed again on the next sync instead of being
 * taken for done.
 *
 * A backend that states no scope (an older one) changes nothing here: nothing
 * is compared, recorded or dropped, and the pull is the one it always was.
 */
export async function pullFromServer(
  fetch: FetchFn,
  { full = false }: { full?: boolean } = {},
): Promise<{ pulled: PullCounts; removed: number; scopeChanged?: boolean }> {
  const hadData = !!(await db.sync_meta.get('global'))?.last_sync
  const known = await db.sync_meta.get(FACILITY_SCOPE)
  const first = await pullOnce(fetch, full)
  const { pulled } = first
  let { removed } = first

  const stated = first.walk.scope
  if (stated === undefined) return { pulled, removed }
  if (known && first.walk.scopeSteady && sameValue(known.scope ?? null, stated)) {
    return { pulled, removed }
  }

  await db.sync_meta.delete(FACILITY_SCOPE)
  let scope = first.reconciled ? scopeOfWalk(first.walk) : undefined
  if (scope === undefined) {
    const again = await pullOnce(fetch, true)
    for (const model of SYNC_MODELS) pulled[model] += again.pulled[model]
    removed += again.removed
    scope = again.reconciled ? scopeOfWalk(again.walk) : undefined
  }
  // Not settled (pages left unread, or the scope moved again): the next sync retries.
  if (scope === undefined) return { pulled, removed }

  // A device that had never synced holds nothing cut by another scope: it only
  // records the one it starts with.
  const scopeChanged = hadData || !!known
  if (scopeChanged) {
    await dropFacilityScopedReads()
    resetWarmCache()
  }
  await db.sync_meta.put({ id: FACILITY_SCOPE, last_sync: null, scope })
  return { pulled, removed, scopeChanged }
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
  return roundQty(value)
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

/** A pending relative stock adjustment moved onto `serverStock`, keeping its difference. */
function rebasedStock(
  model: SyncModel,
  pending: OutboxEntry,
  serverStock: number | undefined,
): { quantity: number; base: number } | undefined {
  if (model !== 'supplies' || serverStock === undefined) return undefined
  const queued = stockOf(pending.payload.quantity)
  const base = stockOf(pending.payload.quantity_base)
  if (queued === undefined || base === undefined) return undefined
  return { quantity: roundStock(serverStock + queued - base), base: serverStock }
}

/**
 * Stores what the server answered to a write made online outside `/sync/` (a
 * REST edit, a stock movement) when a change of that record made offline still
 * waits in the outbox. Returns false when none does, and the caller stores the
 * answer as it always did. A row with a pending change is dirty: a clean one is
 * not looked up in the outbox.
 *
 * Stored plainly, the answer left the row clean with its entry still queued:
 * the next pull overwrote the row, and a later offline stock adjustment took
 * its base from a quantity that no longer counted the pending one while the
 * outbox kept the first base, so part of the stock never reached the server.
 *
 * The answer is a copy of the server, so it is settled the way the pull settles
 * one for a record with a pending change:
 * - Past the version the change was made on (a REST edit and a stock movement
 *   move it), the server's copy wins and only a relative stock adjustment stays
 *   queued, rebased on the stock and the version of the answer
 *   (`keepStaleStockAdjustment`). That is what the push would make of the entry
 *   anyway, and a later offline edit goes out on the version the server has.
 *   `whole: false` is for an answer that carries the stock and not the record
 *   (`decrease-stock`): the rest of the change is not dropped on its word, it
 *   stays queued for the push and the pull to settle against a whole copy.
 * - Otherwise the change still goes out as queued. The row takes the fields of
 *   the answer the change does not carry, keeps its version and stays dirty,
 *   and a pending stock adjustment is rebased on the stock of the answer.
 */
export async function applyServerAnswer(
  model: SyncModel,
  id: string,
  answer: Record<string, unknown>,
  { whole = true }: { whole?: boolean } = {},
): Promise<boolean> {
  const t = table(model)
  const local: Record<string, unknown> | undefined = await t.get(id)
  if (!local?._dirty) return false
  const pending = await pendingEntry(model, id)
  if (!pending || pending.operation === 'delete') return false

  const version = versionOf(answer)
  if (version !== undefined && version > (versionOf(pending.payload) ?? versionOf(local) ?? 0)) {
    // The stock is the answer's or none: the row's counts the pending change.
    const server = { ...local, ...answer, id, quantity: answer.quantity } as unknown as SyncRecord
    if (await keepStaleStockAdjustment(model, pending, server)) return true
    if (whole) {
      await t.put({ ...server, _dirty: false, _synced_at: new Date().toISOString() })
      await removeFromOutbox(model, id)
      return true
    }
  }

  const carried = Object.keys(pending.payload).filter((key) => !isSyncField(key))
  const row: Record<string, unknown> = {
    ...local,
    ...answer,
    ...Object.fromEntries(carried.filter((key) => key in local).map((key) => [key, local[key]])),
    id,
    version: versionOf(local) ?? version,
    _dirty: true,
    _synced_at: null,
  }
  const stock = rebasedStock(model, pending, stockOf(answer.quantity))
  if (stock) {
    await db.outbox.update(pending.id!, {
      payload: { ...pending.payload, quantity: stock.quantity, quantity_base: stock.base },
    })
    row.quantity = stock.quantity
  }
  await t.put(row)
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

function rejectionId(model: SyncModel, recordId: string): string {
  return `${model}:${recordId}`
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/** Name and code of a record, as far as it has them: what the user knows it by. */
function recordLabel(...sources: (Record<string, unknown> | null | undefined)[]): string | null {
  for (const source of sources) {
    if (!source) continue
    const name =
      textOf(source.name) ??
      textOf(source.vaccine_name) ??
      textOf(source.variety) ??
      textOf(source.description)
    const code = textOf(source.code) ?? textOf(source.batch_code) ?? textOf(source.invoice_number)
    if (name && code) return `${name} (${code})`
    if (name || code) return name ?? code
  }
  return null
}

function sameServerValue(a: unknown, b: unknown): boolean {
  if (sameValue(a, b)) return true
  // The server sends decimals as strings ("25.00"): same figure, not an edit lost.
  if (a === null || b === null || a === '' || b === '') return false
  const na = Number(a)
  const nb = Number(b)
  return Number.isFinite(na) && Number.isFinite(nb) && na === nb
}

/**
 * The server won a version conflict and the pending change of this device was
 * dropped: keep that visible in the "Cambios rechazados" tray, where the other
 * refusals are, so an edit made offline never vanishes without a word. Nothing
 * is recorded when nothing was lost: a creation (the server already has the
 * record), a delete the server also has, an edit whose values the server's copy
 * already holds, or a relative stock adjustment (the server applies it on top
 * of its own stock even when its version is old).
 */
async function noteLostEdit(
  model: SyncModel,
  entry: OutboxEntry | undefined,
  state: Record<string, unknown> | undefined,
  server: SyncRecord,
): Promise<void> {
  if (!entry || entry.model !== model || entry.operation === 'create') return
  const deletedOnServer = !!server.deleted_at
  let lost: boolean
  if (entry.operation === 'delete') {
    lost = !deletedOnServer
  } else if (deletedOnServer) {
    lost = true
  } else {
    const relativeStock = model === 'supplies' && entry.payload.quantity_base !== undefined
    lost = Object.entries(entry.payload).some(
      ([key, value]) =>
        !isSyncField(key) &&
        !(relativeStock && key === 'quantity') &&
        !sameServerValue(value, server[key]),
    )
  }
  if (!lost) return
  const what = entry.operation === 'delete' ? 'eliminación' : 'edición'
  await db.sync_rejections.put({
    id: rejectionId(model, entry.record_id),
    model,
    record_id: entry.record_id,
    operation: entry.operation,
    label: recordLabel(state, server),
    message: deletedOnServer
      ? `Tu ${what} hecha sin conexión no se aplicó: otra persona eliminó este registro antes de que se sincronizara.`
      : `Tu ${what} hecha sin conexión no se aplicó: otra persona cambió este registro antes de que se sincronizara. Se muestra la versión del servidor.`,
    rejected_at: new Date().toISOString(),
  })
}

/**
 * What the user reads for a refusal. A field refusal comes with the generic
 * summary in `detail` ("Hay errores en los campos enviados...") and the
 * message that says what is wrong in `errors`, so a field message wins, like
 * `apiErrorMessage` does for REST. Only lists of messages count as one:
 * `errors` also carries context such as `insufficient_supplies`, a list of
 * objects whose own `detail` already says it.
 */
function rejectionMessage(item: RejectedRecord): string {
  // A refusal with a stable code carries its context in `errors` (resource,
  // limit, next_plan...): the message is `detail`, not the first of those.
  if (item.code && textOf(item.detail)) return textOf(item.detail)!
  for (const value of Object.values(item.errors ?? {})) {
    const messages = Array.isArray(value) ? value : [value]
    const found = messages.map(textOf).find((m) => m !== null)
    if (found) return found
  }
  return textOf(item.detail) ?? 'El servidor rechazó este cambio.'
}

/**
 * A facility created offline can exceed the cap of the plan, which only the
 * server counts. Its refusal reads like the "Mejorar a X" modal the online
 * create opens: the server's text plus the way out for the plan last known.
 */
function withUpgradeHint(
  model: SyncModel,
  operation: string | null,
  message: string,
  item: RejectedRecord,
): string {
  if (model !== 'facilities' || operation !== 'create') return message
  const isCap =
    item.code === 'plan_limit_reached' || /plan|l[ií]mite|m[aá]ximo|sedes/i.test(message)
  if (!isCap) return message
  // The server says which plan is next; without it, the plan this device knew.
  const served = item.errors?.next_plan
  const next =
    typeof served === 'string' && served
      ? served.toUpperCase()
      : nextPlanOf(readStatusCache<{ plan?: string }>()?.plan)
  const name = next ? PLAN_DISPLAY_NAME[next] : null
  return name ? `${message} Mejorar a ${name} para tener más sedes.` : message
}

/**
 * Keeps a refusal where the user can see it (`useSyncRejections`): the push
 * undoes the change on this device, and until now only the console heard why.
 * One per record, the latest; it goes when the record syncs or the user
 * dismisses it.
 */
async function recordRejection(
  model: SyncModel,
  item: RejectedRecord,
  entry: OutboxEntry | undefined,
  sentState: Record<string, unknown> | undefined,
): Promise<void> {
  const rejection: SyncRejection = {
    id: rejectionId(model, item.id),
    model,
    record_id: item.id,
    operation: entry?.model === model ? entry.operation : null,
    label: recordLabel(sentState, item.record),
    message: withUpgradeHint(
      model,
      entry?.model === model ? entry.operation : null,
      rejectionMessage(item),
      item,
    ),
    rejected_at: new Date().toISOString(),
  }
  await db.sync_rejections.put(rejection)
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
    // The server applied what the record moves in another module (a batch's
    // consumption, a vaccine's discount): its provisional effect stays on
    // screen until the pull brings the supply, instead of vanishing now.
    await markEffectSent(model, entry.record_id, entry.operation)
    // It synced: an earlier refusal of this record no longer applies.
    await db.sync_rejections.delete(rejectionId(model, entry.record_id))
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

  // Warnings: the record synced, but part of what it should have moved did not
  // (the dose of a vaccination with no stock to take it from). The user was
  // told nothing when it was saved offline, so it goes where the refusals of a
  // sync are read. After the loop above, which clears the record's old notice.
  for (const item of response.warnings ?? []) {
    const model = isSyncModel(item.model) ? item.model : modelOf.get(item.id)
    const message = textOf(item.detail)
    if (!model || !message) continue
    const entry = entryOf.get(item.id)
    await db.sync_rejections.put({
      id: rejectionId(model, item.id),
      model,
      record_id: item.id,
      operation: entry?.model === model ? entry.operation : null,
      label: recordLabel(sentState.get(item.id)),
      message,
      rejected_at: new Date().toISOString(),
    })
  }

  // Reconciled: the server accepted a creation but changed a field (a crop
  // code another device had taken). Its copy replaces the row, unless the user
  // edited the record again while the push was in flight (that edit stays queued).
  for (const item of response.reconciled ?? []) {
    const model = isSyncModel(item.model) ? item.model : modelOf.get(item.id)
    if (!model || !item.record) continue
    const entry = entryOf.get(item.id)
    const current = entry?.id !== undefined ? await db.outbox.get(entry.id) : undefined
    if (current && entry && current.created_at !== entry.created_at) continue
    await applyServerCopy(model, item.record, syncNow)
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
    await noteLostEdit(model, current ?? entry, sentState.get(record.id), record)
    await applyServerCopy(model, record, syncNow)
    await removeFromOutbox(model, record.id)
  }

  // Rejections: the change is undone, back to the server's copy, or gone if the
  // server has none. Kept in the outbox it would be refused again every minute.
  // What was queued for the record while the push was in flight was never
  // sent, and stays queued unless it would earn the same refusal
  // (`keepAfterRejection`). Each refusal is kept for the user to see
  // (`recordRejection`).
  const rejected = response.rejected ?? []
  for (const item of rejected) {
    const model = isSyncModel(item.model) ? item.model : modelOf.get(item.id)
    if (!model) continue
    console.warn('[TerraCore] sync rejected', model, item.id, item.detail ?? '')
    const entry = entryOf.get(item.id)
    await recordRejection(model, item, entry, sentState.get(item.id))
    // An edit or delete of a record this device holds, answered without the
    // server's copy: the record is not there for this user any more, most
    // likely out of their facilities, and others may be too. The pull of this
    // same sync asks for everything and drops what they can no longer see.
    if (!item.record && entry?.model === model && entry.operation !== 'create') {
      await requestFullPull()
    }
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
  /** Rows dropped because the user can no longer see them (`dropOutOfScope`). */
  removed: number
  /** The user's facility scope is not the one of the last sync (`pullFromServer`). */
  scopeChanged?: boolean
  /** Deferred REST actions sent and refused in this run (`lib/pendingActions.ts`). */
  actions?: { sent: number; rejected: number; remaining: number }
}
type SyncFailure = { success: false; error: string }

/**
 * Push, then the deferred actions, then pull. A read-only account cannot push,
 * but it still pulls: its outbox waits and the data on screen keeps up with the
 * server. The pull asks for everything once a day, or when something asked for
 * it (`requestFullPull`), and then drops what the user can no longer see.
 *
 * `sendAction` is how the queue of deferred REST actions reaches the network
 * (`fetchLive`: no offline fallback, so a failed replay stays queued). Without
 * it the queue is not touched, which is what a caller that only wants the
 * records (the import that syncs right after) does. The actions go after the
 * push, so what they point at (a facility created offline) already exists, and
 * before the pull, so what comes back already counts them.
 */
export async function syncAll(
  fetch: FetchFn,
  { sendAction }: { sendAction?: FetchFn } = {},
): Promise<SyncSuccess | SyncFailure> {
  try {
    await claimLocalData(ownerFromToken(getStoredToken()))
    const pushResult = await pushToServer(fetch)
    let actions: SyncSuccess['actions']
    if (sendAction) {
      actions = await processPendingActions(sendAction)
    }
    const pullResult = await pullFromServer(fetch, { full: await fullPullDue() })
    // A rejected or cancelled record already stopped counting; drop what is left of it.
    await purgeEffects()
    return { success: true, ...pushResult, ...pullResult, ...(actions ? { actions } : {}) }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[TerraCore] sync failed:', message)
    return { success: false, error: message }
  }
}
