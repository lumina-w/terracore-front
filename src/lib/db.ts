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
  gender: string | null
  birth_date: string | null
  weight: number | null
  status: string
  purchase_price: number | null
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
  responsible: string | null
  created_at: string
  [key: string]: unknown
}

interface OutboxEntry {
  id?: number
  model: 'animals' | 'supplies' | 'tools' | 'production_batches' | 'vaccine_records'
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
}

/**
 * A change the server refused in a push of `/sync/`, kept so the user can see
 * it: the push already undid the change on this device (`pushToServer`). One
 * per record, the latest refusal; it goes when the record syncs, or when the
 * user dismisses it. Its own table and not a field of the row, because a
 * refused creation leaves no row to hold it.
 */
interface SyncRejection {
  /** `<model>:<record_id>`. */
  id: string
  model: OutboxEntry['model']
  record_id: string
  operation: OutboxEntry['operation'] | null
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

class TerraCoreDexie extends Dexie {
  animals!: Table<LocalAnimal>
  supplies!: Table<LocalSupply>
  tools!: Table<LocalTool>
  production_batches!: Table<LocalProductionBatch>
  vaccine_records!: Table<LocalVaccineRecord>
  outbox!: Table<OutboxEntry>
  sync_meta!: Table<SyncMeta>
  sync_rejections!: Table<SyncRejection>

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
  }
}

export const db = new TerraCoreDexie()
export type {
  LocalAnimal,
  LocalSupply,
  LocalTool,
  LocalProductionBatch,
  LocalVaccineRecord,
  OutboxEntry,
  SyncMeta,
  SyncRejection,
}
