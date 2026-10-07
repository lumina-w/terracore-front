import type { LoteProd, SupplyItem } from './types'
import { roundQty } from '@/lib/quantity'
import type { Insumo } from '@/features/insumos/types'
import type { CreateLoteResult } from '@/hooks/useProduccion'
import { ApiError } from '@/lib/apiError'

function normalizeName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

/**
 * The inventory supply a batch line points at: by id when the line carries one,
 * otherwise by name among the supplies of the facility on screen (batches saved
 * before lines were linked only have the name).
 */
export function resolveSupply(
  line: { supply_id?: string | null; supplyId?: string; name: string },
  insumos: Insumo[],
): Insumo | undefined {
  const id = line.supply_id ?? line.supplyId
  if (id) return insumos.find((x) => x._uuid === id)
  const key = normalizeName(line.name ?? '')
  return key ? insumos.find((x) => normalizeName(x.nombre ?? '') === key) : undefined
}

/** Key used to compare the consumption of a batch before and after an edit. */
export function supplyKey(line: SupplyItem, insumos: Insumo[]): string {
  const found = resolveSupply(line, insumos)
  if (found) return found._uuid
  return line.supply_id || `name:${normalizeName(line.name ?? '')}`
}

/**
 * What changed in the consumption of each supply between two versions of a
 * batch, keyed by the supply it resolves to in `insumos`. Lines that resolve to
 * no supply are reported with `supply: undefined` so the caller can say so.
 */
export function supplyDeltas(
  before: SupplyItem[],
  after: SupplyItem[],
  insumos: Insumo[],
): Array<{ key: string; name: string; delta: number; supply: Insumo | undefined }> {
  const acc = new Map<string, { name: string; delta: number; supply: Insumo | undefined }>()
  const add = (line: SupplyItem, sign: 1 | -1) => {
    if (!(line.name ?? '').trim() && !line.supply_id) return
    const key = supplyKey(line, insumos)
    const cur = acc.get(key) ?? {
      name: (line.name ?? '').trim(),
      delta: 0,
      supply: resolveSupply(line, insumos),
    }
    cur.delta += sign * Number(line.quantity || 0)
    acc.set(key, cur)
  }
  before.forEach((l) => add(l, -1))
  after.forEach((l) => add(l, 1))
  return [...acc.entries()]
    .map(([key, v]) => ({ key, ...v, delta: roundQty(v.delta) }))
    .filter((d) => d.delta !== 0)
}

/** Toast after a create: the code the backend assigned and what it discounted. */
export function createdBatchMessage(row: LoteProd, result: CreateLoteResult): string {
  if (result.offline) {
    const linked = row.suppliesUsed.some((s) => s.supply_id)
    if (!linked) return 'Lote guardado sin conexión. Se enviará al reconectar.'
    // The discount is already shown in Insumos on this device; the server
    // applies the real one when the batch syncs, and its figure replaces this.
    const base =
      'Lote guardado sin conexión. El stock de los insumos ya se descontó en este dispositivo y se confirmará al reconectar. No necesitas ajustar Insumos a mano.'
    const short = result.shortages ?? []
    if (short.length === 0) return base
    const parts = short.map(
      (s) =>
        `${s.name} (hay ${s.available.toLocaleString('es-CO')}, pides ${s.requested.toLocaleString('es-CO')})`,
    )
    return `${base} Aviso: según lo que hay aquí no alcanza ${parts.join(', ')}; si el servidor lo rechaza por falta de stock, el descuento se revierte y lo verás en los cambios rechazados.`
  }
  const code = result.batchCode ? `Lote ${result.batchCode} creado` : 'Lote creado'
  if (result.discounts.length === 0) return code
  const parts = result.discounts.map((d) => {
    const unit = row.suppliesUsed.find((s) => s.supply_id === d.supply_id)?.unit ?? ''
    const qty = d.quantity_decreased.toLocaleString('es-CO')
    const left = d.remaining.toLocaleString('es-CO')
    return `${d.supply_name} ${qty}${unit ? ` ${unit}` : ''} (quedan ${left})`
  })
  return `${code}. Se descontó del stock: ${parts.join(', ')}.`
}

/**
 * The message for a failed create. When the backend refused it for lack of
 * stock it lists which supplies fell short (`insufficient_supplies`), which
 * says more than its generic `detail`.
 */
export function createErrorMessage(e: unknown): string {
  const base = e instanceof Error ? e.message : String(e)
  const body = e instanceof ApiError ? e.body : null
  const short =
    body && typeof body === 'object' && 'insufficient_supplies' in body
      ? (body as { insufficient_supplies: unknown }).insufficient_supplies
      : null
  if (!Array.isArray(short) || short.length === 0) return base
  const parts = short.map((s: Record<string, unknown>) => {
    const available = Number(s.available).toLocaleString('es-CO')
    const requested = Number(s.requested).toLocaleString('es-CO')
    return `${String(s.supply_name ?? '')} (hay ${available}, pides ${requested})`
  })
  return `Stock insuficiente: ${parts.join(', ')}.`
}
