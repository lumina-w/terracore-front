/**
 * In-memory stand-in for the Dexie tables the sync code uses. jsdom has no
 * IndexedDB, so tests that need real reads and writes mock `@/lib/db` with this:
 *
 *   vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())
 */

type Row = Record<string, unknown>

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
    return row[this.key]
  }

  async add(row: Row) {
    const copy = structuredClone(row)
    if (this.autoIncrement && copy[this.key] === undefined) copy[this.key] = this.nextId++
    this.store.set(copy[this.key], copy)
    return copy[this.key]
  }

  async bulkPut(rows: Row[]) {
    for (const row of rows) await this.put(row)
  }

  async update(id: unknown, changes: Row) {
    const row = this.store.get(id)
    if (!row) return 0
    this.store.set(id, { ...row, ...structuredClone(changes) })
    return 1
  }

  async delete(id: unknown) {
    this.store.delete(id)
  }

  async bulkDelete(ids: unknown[]) {
    for (const id of ids) this.store.delete(id)
  }

  async clear() {
    this.store.clear()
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
    outbox: new FakeTable('id', true),
    sync_meta: new FakeTable(),
    sync_rejections: new FakeTable(),
    async transaction(_mode: string, _tables: unknown, fn: () => Promise<unknown>) {
      return fn()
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
    db.outbox,
    db.sync_meta,
    db.sync_rejections,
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
