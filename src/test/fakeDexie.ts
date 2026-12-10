/**
 * In-memory stand-in for the Dexie tables the sync code uses. jsdom has no
 * IndexedDB, so tests that need real reads and writes mock `@/lib/db` with this:
 *
 *   vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
 */

type Row = Record<string, unknown>

/** Tables tell the live queries of the tests when a row changed. */
const listeners = new Set<() => void>()
export function onFakeDbChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
const notify = () => listeners.forEach((fn) => fn())

class FakeCollection {
  private readonly table: FakeTable
  private readonly match: (row: Row) => boolean

  constructor(table: FakeTable, match: (row: Row) => boolean) {
    this.table = table
    this.match = match
  }

  and(fn: (row: Row) => boolean) {
    return new FakeCollection(this.table, (row) => this.match(row) && fn(row))
  }

  async toArray() {
    return this.table.rows().filter(this.match)
  }

  async first() {
    return this.table.rows().find(this.match)
  }

  async delete() {
    const doomed = this.table.rows().filter(this.match)
    for (const row of doomed) this.table.store.delete(row[this.table.key])
    notify()
    return doomed.length
  }
}

export class FakeTable {
  readonly store = new Map<unknown, Row>()
  readonly key: string
  private readonly autoIncrement: boolean
  private nextId = 1

  constructor(key = 'id', autoIncrement = false) {
    this.key = key
    this.autoIncrement = autoIncrement
  }

  rows(): Row[] {
    return [...this.store.values()].map((r) => structuredClone(r))
  }

  async get(id: unknown) {
    const row = this.store.get(id)
    return row ? structuredClone(row) : undefined
  }

  async put(row: Row) {
    this.store.set(row[this.key], structuredClone(row))
    notify()
    return row[this.key]
  }

  async add(row: Row) {
    const copy = structuredClone(row)
    if (this.autoIncrement && copy[this.key] === undefined) copy[this.key] = this.nextId++
    this.store.set(copy[this.key], copy)
    notify()
    return copy[this.key]
  }

  async bulkPut(rows: Row[]) {
    for (const row of rows) await this.put(row)
  }

  async update(id: unknown, changes: Row) {
    const row = this.store.get(id)
    if (!row) return 0
    this.store.set(id, { ...row, ...structuredClone(changes) })
    notify()
    return 1
  }

  async delete(id: unknown) {
    this.store.delete(id)
    notify()
  }

  async bulkDelete(ids: unknown[]) {
    for (const id of ids) this.store.delete(id)
    notify()
  }

  async clear() {
    this.store.clear()
    notify()
  }

  async count() {
    return this.store.size
  }

  async toArray() {
    return this.rows()
  }

  filter(fn: (row: Row) => boolean) {
    return new FakeCollection(this, fn)
  }

  where(field: string) {
    return {
      equals: (value: unknown) => new FakeCollection(this, (row) => row[field] === value),
    }
  }
}

export function createFakeDb() {
  return {
    animals: new FakeTable(),
    supplies: new FakeTable(),
    tools: new FakeTable(),
    production_batches: new FakeTable(),
    vaccine_records: new FakeTable(),
    crops: new FakeTable(),
    facilities: new FakeTable(),
    suppliers: new FakeTable(),
    purchases: new FakeTable(),
    losses: new FakeTable(),
    workers: new FakeTable(),
    sales: new FakeTable(),
    expenses: new FakeTable(),
    work_logs: new FakeTable(),
    payments: new FakeTable(),
    batch_movements: new FakeTable(),
    tool_maintenances: new FakeTable(),
    locations: new FakeTable(),
    pending_actions: new FakeTable('id', true),
    outbox: new FakeTable('id', true),
    sync_meta: new FakeTable(),
    sync_rejections: new FakeTable(),
    api_cache: new FakeTable('key'),
    local_effects: new FakeTable(),
    async transaction(_mode: string, _tables: unknown, fn: () => Promise<unknown>) {
      return fn()
    },
    table(name: string) {
      return (this as unknown as Record<string, FakeTable>)[name]
    },
  }
}

export type FakeDb = ReturnType<typeof createFakeDb>

export function fakeDbModule() {
  return { db: createFakeDb() }
}

export function resetFakeDb(db: FakeDb) {
  for (const t of [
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
  ]) {
    t.store.clear()
  }
}

export function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => structuredClone(body),
  } as Response
}
