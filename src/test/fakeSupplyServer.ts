import { jsonResponse } from '@/test/fakeDexie'

/**
 * In-memory stand-in for the backend endpoints that touch a supply, following
 * the rules of `backend/sync/services.py` and `backend/inventory/views.py` as
 * of #217:
 *
 * - A REST PATCH writes the fields `SupplySerializer` lets an update write
 *   (never `quantity`) and moves `version` one up.
 * - `decrease-stock` moves the stock and `version`, and answers the new
 *   `version` at the root.
 * - `POST /sync/` compares the `version` of each record with its own. An older
 *   one is a conflict: its fields lose, but a relative stock adjustment
 *   (`quantity_base`) is still added to the current stock, and the answer is
 *   the server's copy. A current one writes the same fields as the REST PATCH,
 *   moves `version` one up and applies the stock adjustment. An
 *   `adjustment_id` already recorded is skipped, so a retry counts once.
 * - `GET /sync/` answers the rows changed after `last_sync`.
 *
 * Only what the sync tests of supplies need: no creation, deletion, roles or
 * facilities.
 */

type Row = Record<string, unknown>

/** The fields an update of `SupplySerializer` writes; `quantity` is read-only there. */
const WRITABLE = [
  'facility',
  'code',
  'name',
  'category',
  'min_quantity',
  'unit',
  'supplier',
  'last_purchase',
  'unit_cost',
  'nota',
]

const FIELD_SUMMARY =
  'Hay errores en los campos enviados. Revisa la información e intenta de nuevo.'

function money(value: number): string {
  return value.toFixed(2)
}

export class FakeSupplyServer {
  readonly rows = new Map<string, Row>()
  /** Every stock movement, in order: its id (when the client gave one) and its delta. */
  readonly movements: { id: string | null; delta: number }[] = []
  private tick = 0

  private now(): string {
    this.tick++
    return new Date(Date.UTC(2026, 8, 29, 12, 0, this.tick)).toISOString()
  }

  seed(row: Row): void {
    this.rows.set(String(row.id), {
      version: 1,
      deleted_at: null,
      ...row,
      quantity: money(Number(row.quantity ?? 0)),
      updated_at: this.now(),
    })
  }

  copy(id: string): Row {
    return structuredClone(this.rows.get(id)!)
  }

  private writeFields(row: Row, body: Row): void {
    for (const key of WRITABLE) if (key in body) row[key] = body[key]
  }

  /** `PATCH /inventory/supplies/<id>/`, from this device or any other. */
  restPatch(id: string, body: Row): Row {
    const row = this.rows.get(id)!
    this.writeFields(row, body)
    row.version = Number(row.version) + 1
    row.updated_at = this.now()
    return this.copy(id)
  }

  private moveStock(row: Row, delta: number, id: string | null): void {
    row.quantity = money(Number(row.quantity) + delta)
    row.updated_at = this.now()
    this.movements.push({ id, delta })
  }

  /** `_apply_offline_stock`: what an update pushed through /sync/ does to the stock. */
  private applyOfflineStock(row: Row, record: Row): string | null {
    if (record.quantity === undefined || record.quantity === null) return null
    const queued = Number(record.quantity)
    if (record.quantity_base === undefined || record.quantity_base === null) {
      // An absolute quantity, as older apps sent it.
      const delta = queued - Number(row.quantity)
      if (delta !== 0) this.moveStock(row, delta, null)
      return null
    }
    const base = Number(record.quantity_base)
    if (queued === base) return null
    const id = typeof record.adjustment_id === 'string' ? record.adjustment_id : null
    if (id && this.movements.some((m) => m.id === id)) return null
    const target = Number(row.quantity) + queued - base
    if (target < 0) return `Stock insuficiente. Disponible: ${Number(row.quantity)}.`
    this.moveStock(row, queued - base, id)
    return null
  }

  /** A field refusal as `_validation_rejection` builds it, with the server's copy. */
  private refusal(id: string, message: string): Row {
    return {
      model: 'supplies',
      id,
      detail: FIELD_SUMMARY,
      errors: { quantity: [message] },
      record: this.copy(id),
    }
  }

  push(body: Record<string, Row[]>) {
    const accepted: string[] = []
    const conflicts: Row[] = []
    const rejected: Row[] = []
    for (const record of body.supplies ?? []) {
      const id = String(record.id)
      const row = this.rows.get(id)!
      const version = typeof record.version === 'number' ? record.version : 1
      if (version < Number(row.version)) {
        const refused = record.quantity_base != null ? this.applyOfflineStock(row, record) : null
        if (refused) {
          rejected.push(this.refusal(id, refused))
        } else {
          conflicts.push(this.copy(id))
        }
        continue
      }
      const before = structuredClone(row)
      this.writeFields(row, record)
      const refused = this.applyOfflineStock(row, record)
      if (refused) {
        this.rows.set(id, before)
        rejected.push(this.refusal(id, refused))
        continue
      }
      row.version = Number(row.version) + 1
      row.updated_at = this.now()
      accepted.push(id)
    }
    return { server_timestamp: this.now(), accepted, conflicts, rejected }
  }

  pull(lastSync: string | null) {
    const since = lastSync ? Date.parse(lastSync) : -Infinity
    const supplies = [...this.rows.values()]
      .filter((row) => Date.parse(String(row.updated_at)) > since)
      .map((row) => structuredClone(row))
    return {
      server_timestamp: this.now(),
      animals: [],
      supplies,
      tools: [],
      production_batches: [],
      vaccine_records: [],
    }
  }

  /** `decrease-stock`: a stock movement made online, which moves `version` too. */
  decreaseStock(id: string, quantity: number) {
    const row = this.rows.get(id)!
    const before = Number(row.quantity)
    this.moveStock(row, -quantity, null)
    row.version = Number(row.version) + 1
    return {
      id,
      cantidad_anterior: before,
      cantidad_nueva: Number(row.quantity),
      version: row.version,
      quantity_decreased: quantity,
      movement: null,
    }
  }

  /** A `fetch` that answers the requests the app sends for these endpoints. */
  readonly fetch = async (url: string, init?: RequestInit): Promise<Response> => {
    const parsed = new URL(url, 'http://x')
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : {}
    if (parsed.pathname === '/api/v1/sync/') {
      if (method === 'POST') return jsonResponse(200, this.push(body))
      return jsonResponse(200, this.pull(parsed.searchParams.get('last_sync')))
    }
    const stock = parsed.pathname.match(
      /^\/api\/v1\/inventory\/supplies\/([^/]+)\/decrease-stock\/$/,
    )
    if (stock && method === 'POST') {
      return jsonResponse(200, this.decreaseStock(stock[1], Number(body.quantity)))
    }
    const detail = parsed.pathname.match(/^\/api\/v1\/inventory\/supplies\/([^/]+)\/$/)
    if (detail && method === 'PATCH') return jsonResponse(200, this.restPatch(detail[1], body))
    return jsonResponse(404, { detail: 'No encontrado.' })
  }
}
