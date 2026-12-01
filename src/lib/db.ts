import Dexie, { type Table, type Transaction } from 'dexie'

interface SyncBase {
  id: string
  updated_at: string
  deleted_at: string | null
  version: number
  _dirty: boolean
  _synced_at: string | null
}

interface LocalAnimal extends SyncBase {
  tenant: string
  name: string
  code: string
  type: string
  breed: string | null
  sex?: string
  species?: string
  purposes?: string[]
  mother?: string | null
  birth_date: string | null
  weight_kg?: number | string | null
  health_status?: string
  location?: string
  facility?: string | null
  purchase_price: number | string | null
  /** Date the animal joined the herd (YYYY-MM-DD). */
  acquired_at?: string | null
  /** Set when the animal was given de baja; all three travel together. */
  exit_reason?: 'venta' | 'muerte' | 'beneficio' | 'otro' | null
  sale_value?: number | string | null
  exited_at?: string | null
  exit_note?: string
  health_before_exit?: string
  note?: string | null
  created_at: string
  [key: string]: unknown
}

interface LocalSupply extends SyncBase {
  tenant: string
  name: string
  category: string | null
  quantity: number
  unit: string | null
  unit_cost: number | null
  created_at: string
  [key: string]: unknown
}

interface LocalTool extends SyncBase {
  tenant: string
  name: string
  status: string | null
  purchase_cost: number | null
  maintenance_cost: number | null
  created_at: string
  [key: string]: unknown
}

interface LocalProductionBatch extends SyncBase {
  tenant: string
  name: string
  type: string | null
  quantity: number | null
  unit: string | null
  sale_price: number | null
  created_at: string
  [key: string]: unknown
}

interface LocalVaccineRecord extends SyncBase {
  tenant: string
  animal: string
  vaccine_name: string
  applied_at: string | null
  expires_at: string | null
  next_dose_applied?: boolean
  responsible: string | null
  created_at: string
  [key: string]: unknown
}

/**
 * The models that travel through `/sync/`. The first five are the original
 * ones; `crops`, `facilities`, `suppliers`, `purchases` and `losses` were added
 * so every module works offline. The order is the push order: a record is sent
 * after what it points at (a facility before what lives in it, a supplier
 * before its purchases).
 */
type SyncModelKey =
  | 'facilities'
  | 'locations'
  | 'crops'
  | 'suppliers'
  | 'animals'
  | 'supplies'
  | 'tools'
  | 'tool_maintenances'
  | 'production_batches'
  | 'batch_movements'
  | 'vaccine_records'
  | 'purchases'
  | 'workers'
  | 'sales'
  | 'expenses'
  | 'work_logs'
  | 'payments'
  | 'losses'

/** Crop as `/sync/` and `/crops/` carry it (REST field names). */
interface LocalCrop extends SyncBase {
  code: string
  type: string
  variety: string
  area_hectares: string | number
  planting_date: string
  planting_cost?: string | number | null
  maintenance_cost?: string | number | null
  status: string
  facility: string | null
  note: string
  [key: string]: unknown
}

interface LocalFacility extends SyncBase {
  name: string
  type: string
  address: string
  is_active: boolean
  created_at: string
  [key: string]: unknown
}

interface LocalSupplier extends SyncBase {
  name: string
  nit: string
  contact_name: string
  phone: string
  email: string
  address: string
  notes: string
  is_active: boolean
  created_at: string
  [key: string]: unknown
}

interface LocalPurchase extends SyncBase {
  supplier: string
  facility: string | null
  date: string
  invoice_number: string
  status: string
  total_amount: string | number
  notes: string
  items: Record<string, unknown>[]
  [key: string]: unknown
}

interface LocalLoss extends SyncBase {
  cause: string
  facility: string | null
  description: string
  estimated_value: string | number
  occurred_at: string
  animal: string | null
  batch: string | null
  supply: string | null
  quantity: string | number | null
  created_at: string
  [key: string]: unknown
}

/**
 * The money records of Finanzas (Semilla): who works on the farm, the
 * expenses and sales, the hours worked and the payments that settle them. REST
 * field names, as `/sync/` carries them.
 */
interface LocalWorker extends SyncBase {
  name: string
  facility: string | null
  pay_type: string
  is_active: boolean
  [key: string]: unknown
}

interface LocalExpense extends SyncBase {
  category: string
  description: string
  facility: string | null
  date: string
  amount: string | number
  batch: string | null
  health_events: string[]
  [key: string]: unknown
}

interface LocalWorkLog extends SyncBase {
  worker: string
  facility: string | null
  date: string
  hours: string | number
  activity: string
  [key: string]: unknown
}

interface LocalSale extends SyncBase {
  date: string
  facility: string | null
  batch: string | null
  product: string
  quantity: string | number
  unit_price: string | number
  total: string | number
  [key: string]: unknown
}

/** Exit or stock adjustment of a production batch (REST field names). */
/** One maintenance of a tool (`/inventory/tool-maintenances/`), Profesional and above. */
interface LocalToolMaintenance extends SyncBase {
  tool: string
  date: string
  cost: string | number
  notes: string
  created_by?: string | null
  created_at?: string
  [key: string]: unknown
}

interface LocalBatchMovement extends SyncBase {
  batch: string
  kind: 'salida' | 'ajuste'
  reason: string
  reason_detail: string
  quantity: string | number
  date: string
  note: string
  [key: string]: unknown
}

/** A place inside a facility (Potrero 1, Gallinero 2): the shared catalog. */
interface LocalLocation extends SyncBase {
  facility: string
  name: string
  [key: string]: unknown
}

interface LocalPayment extends SyncBase {
  direction: 'cobro' | 'pago'
  facility: string | null
  sale: string | null
  expense: string | null
  purchase: string | null
  date: string
  amount: string | number
  [key: string]: unknown
}

interface OutboxEntry {
  id?: number
  model: SyncModelKey
  operation: 'create' | 'update' | 'delete'
  record_id: string
  payload: Record<string, unknown>
  created_at: string
}

interface SyncMeta {
  id: string
  last_sync: string | null
  /** Only on the `owner` row: `<tenant_id>:<user_id>` of the data stored here. */
  owner?: string | null
  /**
   * Only on the `facility_scope` row: the facilities the server cut the rows of
   * this device by, `null` for no restriction (`lib/sync.ts`, `pullFromServer`).
   */
  scope?: string[] | null
}

/**
 * A change the server refused in a push of `/sync/`, kept so the user can see
 * it: the push already undid the change on this device (`pushToServer`). One
 * per record, the latest refusal; it goes when the record syncs, or when the
 * user dismisses it. Its own table and not a field of the row, because a
 * refused creation leaves no row to hold it.
 */
interface SyncRejection {
  /** `<model>:<record_id>`, or `action:<id>` for a deferred REST action. */
  id: string
  model: OutboxEntry['model'] | 'action'
  record_id: string
  operation: OutboxEntry['operation'] | null
  /** Module the user knows it by, for refusals of deferred actions. */
  module?: string
  /** Name and code of the record as it was sent, or null when it has neither. */
  label: string | null
  /** What the server said, in Spanish, ready to show. */
  message: string
  rejected_at: string
}

/**
 * Upgrade to version 3: takes `attempts` and `last_error` off the outbox rows.
 * They were written as `0` and `null` on every entry and nothing ever read or
 * updated them: a network failure leaves the entry as it is for the next push,
 * and a refusal from the server goes to `sync_rejections`, not to the entry.
 *
 * It only edits the rows in place: every entry stays, with its `id`, `model`,
 * `operation`, `record_id`, `payload` and `created_at` untouched, so nothing
 * pending is lost. Neither field was ever an index, so the stores do not change.
 */
export function dropOutboxBookkeeping(tx: Transaction) {
  return tx
    .table('outbox')
    .toCollection()
    .modify((entry: Record<string, unknown>) => {
      delete entry.attempts
      delete entry.last_error
    })
}

/**
 * Upgrade to version 5: the models that joined `/sync/` have no rows on a
 * device seeded before, so the next pull has to ask for everything. Writing the
 * `full_pull` marker with no date is what `requestFullPull` does.
 */
export async function requestFullPullOnUpgrade(tx: Transaction) {
  const meta = tx.table('sync_meta')
  if (await meta.get('global')) await meta.put({ id: 'full_pull', last_sync: null })
}

/**
 * Last good answer of a GET to the REST API, kept so the screens that read
 * straight from the server (Panel, Sedes, Usuarios, Finanzas, Suscripción,
 * Cultivos, notificaciones) can still paint something without a connection.
 * One row per request path (with its query string). See `lib/apiCache.ts`.
 */
interface ApiCacheRow {
  /** Path and query of the request, e.g. `/api/v1/crops/?facility=...`. */
  key: string
  /** The JSON body, as the server sent it. */
  body: string
  cached_at: string
}

/**
 * A write that is not a record of a synced model (invite a user, change a role,
 * grant a facility, edit the profile, mark a notification, cancel the plan...)
 * and could not reach the server. `lib/pendingActions.ts` replays it in order
 * when the connection returns. See that file for the rules.
 */
interface PendingAction {
  id?: number
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** Path and query, e.g. `/api/v1/auth/users/`. */
  url: string
  /** JSON body as text, or null. */
  body: string | null
  /** Short Spanish label for the user ("Invitar a Ana"). */
  label: string
  /** Module the user knows it by ("Usuarios", "Suscripción"...). */
  module: string
  /** A pending action with the same key is replaced by the newer one. */
  dedupe_key: string | null
  created_at: string
  /** Attempts that did not get an answer (network or 5xx). */
  attempts: number
  /** Do not retry before this instant (ISO). */
  next_attempt_at: string | null
  last_error: string | null
  /** `sending` while a request of this action may have reached the server. */
  state: 'pending' | 'sending'
  /** Id of the placeholder row shown meanwhile, if any. */
  temp_id: string | null
}

/**
 * The stock a record made offline will move on the server when it syncs
 * (a batch consumes supplies, takes or gives back the difference when it is
 * edited and gives everything back when it is deleted; a vaccine record
 * discounts or gives one back), shown on this device meanwhile. Provisional:
 * it is an overlay on top of the supply row, never written into it, so the
 * server's figure replaces it without being added twice. See
 * `lib/localEffects.ts`.
 */
interface LocalEffect {
  /**
   * `<source_model>:<source_id>:<source_op>`: one pending effect per record and
   * operation. An `update` the server accepted moves to its own key, so the
   * next edit of the record made before the pull has its slot free.
   */
  id: string
  source_model: SyncModelKey
  source_id: string
  /** What was done to the source: its creation, an edit of it once synced, or its delete. */
  source_op: 'create' | 'update' | 'delete'
  /** Signed stock change per supply. */
  lines: { supply_id: string; delta: number }[]
  /**
   * `pending` counts only while the source still has its outbox entry (a
   * rejected, cancelled or overwritten record stops counting by itself).
   * `sent` is a source the server accepted: the server already applied the
   * effect and the supply row does not know it until a pull replaces it.
   */
  state: 'pending' | 'sent'
  created_at: string
  sent_at: string | null
}

class TerraCoreDexie extends Dexie {
  crops!: Table<LocalCrop>
  facilities!: Table<LocalFacility>
  suppliers!: Table<LocalSupplier>
  purchases!: Table<LocalPurchase>
  losses!: Table<LocalLoss>
  workers!: Table<LocalWorker>
  sales!: Table<LocalSale>
  expenses!: Table<LocalExpense>
  work_logs!: Table<LocalWorkLog>
  payments!: Table<LocalPayment>
  batch_movements!: Table<LocalBatchMovement>
  locations!: Table<LocalLocation>
  pending_actions!: Table<PendingAction>
  animals!: Table<LocalAnimal>
  supplies!: Table<LocalSupply>
  tools!: Table<LocalTool>
  tool_maintenances!: Table<LocalToolMaintenance>
  production_batches!: Table<LocalProductionBatch>
  vaccine_records!: Table<LocalVaccineRecord>
  outbox!: Table<OutboxEntry>
  sync_meta!: Table<SyncMeta>
  sync_rejections!: Table<SyncRejection>
  api_cache!: Table<ApiCacheRow>
  local_effects!: Table<LocalEffect>

  constructor() {
    super('terracore_db')
    this.version(1).stores({
      animals: 'id, tenant, updated_at, deleted_at, _dirty, status, type',
      supplies: 'id, tenant, updated_at, deleted_at, _dirty',
      tools: 'id, tenant, updated_at, deleted_at, _dirty',
      production_batches: 'id, tenant, updated_at, deleted_at, _dirty',
      vaccine_records: 'id, tenant, updated_at, deleted_at, _dirty, animal',
      outbox: '++id, model, record_id, operation, created_at',
      sync_meta: 'id',
    })
    // Version 2 only adds a table: Dexie keeps the ones above as they are and
    // creates the new one empty, so there is nothing to migrate (no `upgrade`).
    this.version(2).stores({
      sync_rejections: 'id, model, record_id, rejected_at',
    })
    // Version 3 changes no store, only the outbox rows (see the function).
    this.version(3).upgrade(dropOutboxBookkeeping)
    // Version 4 only adds the read cache of the online-only modules.
    this.version(4).stores({
      api_cache: 'key, cached_at',
    })
    // Version 5: the models that joined `/sync/` (every module works offline)
    // and the queue of deferred REST actions. Only new tables: nothing to migrate.
    this.version(5).stores({
      crops: 'id, tenant, updated_at, deleted_at, _dirty, facility',
      facilities: 'id, tenant, updated_at, deleted_at, _dirty',
      suppliers: 'id, tenant, updated_at, deleted_at, _dirty',
      purchases: 'id, tenant, updated_at, deleted_at, _dirty, facility',
      losses: 'id, tenant, updated_at, deleted_at, _dirty, facility',
      pending_actions: '++id, created_at, dedupe_key',
    })
    // The new tables start empty and the incremental pull would never fill
    // them (it only brings what changed after `last_sync`): ask for one full
    // pull. A device that was never seeded has no row to touch.
    this.version(5).upgrade(requestFullPullOnUpgrade)
    // Version 6: provisional stock effects of records waiting to sync. A new
    // table only: nothing to migrate.
    this.version(6).stores({
      local_effects: 'id, source_id, state',
    })
    // Version 7: the money records of Finanzas. New tables only, filled by one
    // full pull, like version 5.
    this.version(7).stores({
      workers: 'id, tenant, updated_at, deleted_at, _dirty, facility',
      sales: 'id, tenant, updated_at, deleted_at, _dirty, facility, batch',
      expenses: 'id, tenant, updated_at, deleted_at, _dirty, facility, batch',
      work_logs: 'id, tenant, updated_at, deleted_at, _dirty, facility, worker',
      payments: 'id, tenant, updated_at, deleted_at, _dirty, sale, expense, purchase',
    })
    this.version(7).upgrade(requestFullPullOnUpgrade)
    // Version 8: batch exits and adjustments, and the catalog of places of each
    // facility. New tables only, filled by one full pull.
    this.version(8).stores({
      batch_movements: 'id, tenant, updated_at, deleted_at, _dirty, batch',
      locations: 'id, tenant, updated_at, deleted_at, _dirty, facility',
    })
    this.version(8).upgrade(requestFullPullOnUpgrade)
    // Version 9: the maintenance history of the tools. New table, filled by one full pull.
    this.version(9).stores({
      tool_maintenances: 'id, tenant, updated_at, deleted_at, _dirty, tool',
    })
    this.version(9).upgrade(requestFullPullOnUpgrade)
  }
}

export const db = new TerraCoreDexie()
export type {
  LocalToolMaintenance,
  LocalAnimal,
  LocalSupply,
  LocalTool,
  LocalProductionBatch,
  LocalVaccineRecord,
  LocalCrop,
  LocalFacility,
  LocalSupplier,
  LocalPurchase,
  LocalLoss,
  LocalWorker,
  LocalSale,
  LocalExpense,
  LocalWorkLog,
  LocalPayment,
  LocalBatchMovement,
  LocalLocation,
  SyncModelKey,
  PendingAction,
  OutboxEntry,
  SyncMeta,
  SyncRejection,
  ApiCacheRow,
  LocalEffect,
}
