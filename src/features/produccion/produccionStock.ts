import type { LoteProd } from '@/features/produccion/types'
import type { CreateLoteResult } from '@/hooks/useProduccion'
import { ApiError } from '@/lib/apiError'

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

/** The supplies the backend found short of stock (`insufficient_supplies`), or null. */
function shortSupplies(e: unknown): Record<string, unknown>[] | null {
  const body = e instanceof ApiError ? e.body : null
  const short =
    body && typeof body === 'object' && 'insufficient_supplies' in body
      ? (body as { insufficient_supplies: unknown }).insufficient_supplies
      : null
  return Array.isArray(short) && short.length > 0 ? (short as Record<string, unknown>[]) : null
}

/**
 * The message for a failed create. When the backend refused it for lack of
 * stock it lists which supplies fell short (`insufficient_supplies`), which
 * says more than its generic `detail`.
 */
export function createErrorMessage(e: unknown): string {
  const short = shortSupplies(e)
  if (!short) return e instanceof Error ? e.message : String(e)
  const parts = short.map((s) => {
    const available = Number(s.available).toLocaleString('es-CO')
    const requested = Number(s.requested).toLocaleString('es-CO')
    return `${String(s.supply_name ?? '')} (hay ${available}, pides ${requested})`
  })
  return `Stock insuficiente: ${parts.join(', ')}.`
}

/**
 * The message for a failed edit. On an edit the backend only takes what the
 * batch asks for beyond what it already had, so `requested` is that extra
 * amount, not the quantity written in the line.
 */
export function updateErrorMessage(e: unknown): string {
  const short = shortSupplies(e)
  if (!short) return e instanceof Error ? e.message : String(e)
  const parts = short.map((s) => {
    const available = Number(s.available).toLocaleString('es-CO')
    const requested = Number(s.requested).toLocaleString('es-CO')
    return `${String(s.supply_name ?? '')} (hay ${available}, el cambio necesita ${requested} más)`
  })
  return `Stock insuficiente: ${parts.join(', ')}.`
}
