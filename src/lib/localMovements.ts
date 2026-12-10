import { db } from '@/lib/db'
import { readCachedList } from '@/lib/apiCache'
import { todayInBogota } from '@/lib/dates'

/**
 * Stock movements as far as this device knows them, for the offline summary of
 * Finanzas (Semilla's supply expense is built from them). They are not a Dexie
 * table: the REST list is saved by `warmApiCache` / `fetchWithAuth`, and what was
 * done on this device since is still in the outbox.
 *
 * - `server`: the saved `/inventory/movements/` list. An `entrada` carries the
 *   supply's unit cost of that moment (`unit_cost`, read-only, null on old rows).
 * - `pending`: an adjustment or an initial stock still in the outbox, valued at
 *   the supply's unit cost it carries now, on the day it was queued.
 *
 * Best effort and said so on screen (`OfflineBanner`): a movement that the
 * server already took but this list has not been refreshed with is missing until
 * the next warm-up.
 */
export interface LedgerEntry {
  supply: string
  tipo: 'entrada' | 'salida'
  cantidad: number
  /** Null when the movement has no cost (it does not count). */
  unit_cost: number | null
  /** Calendar day of the movement, Colombia time. */
  day: string
  /** Why the stock moved (`StockMovement.reason`); empty for a manual change. */
  reason?: string
  sale_date?: string | null
  sale_total?: number | null
}

type Row = Record<string, unknown>

const MOVEMENTS_URL = '/api/v1/inventory/movements/?page_size=500'

const num = (v: unknown): number => {
  const n = Number(v ?? 0)
  return Number.isFinite(n) ? n : 0
}

const costOf = (v: unknown): number | null =>
  v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v)

function dayOf(value: unknown): string {
  if (typeof value !== 'string' || !value) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? value.slice(0, 10) : todayInBogota(d)
}

export async function readMovementLedger(): Promise<LedgerEntry[]> {
  const out: LedgerEntry[] = []

  const saved = (await readCachedList<Row>(MOVEMENTS_URL).catch(() => null)) ?? []
  for (const m of saved) {
    if (m.tipo !== 'entrada' && m.tipo !== 'salida') continue
    out.push({
      supply: String(m.supply ?? ''),
      tipo: m.tipo,
      cantidad: num(m.cantidad),
      unit_cost: costOf(m.unit_cost),
      day: dayOf(m.created_at),
      ...(m.reason ? { reason: String(m.reason) } : {}),
      ...(m.sale_date ? { sale_date: String(m.sale_date) } : {}),
      ...(m.sale_total != null ? { sale_total: num(m.sale_total) } : {}),
    })
  }

  const outbox = await db.outbox.where('model').equals('supplies').toArray()
  for (const e of outbox) {
    if (e.operation === 'delete') continue
    const p = e.payload as Row
    if (e.operation === 'create') {
      const qty = num(p.quantity)
      if (qty > 0)
        out.push({
          supply: e.record_id,
          tipo: 'entrada',
          cantidad: qty,
          unit_cost: costOf(p.unit_cost),
          day: dayOf(e.created_at),
        })
    } else if (p.quantity_base !== undefined) {
      // A manual adjustment of this device: the stock moved by quantity - quantity_base.
      const delta = Math.round((num(p.quantity) - num(p.quantity_base)) * 1000) / 1000
      if (delta !== 0)
        out.push({
          supply: e.record_id,
          tipo: delta > 0 ? 'entrada' : 'salida',
          cantidad: Math.abs(delta),
          // Like `adjust-stock`: only an entry carries the cost it was paid at.
          unit_cost: delta > 0 ? costOf(p.unit_cost) : null,
          day: dayOf(e.created_at),
        })
    }
  }
  return out
}
