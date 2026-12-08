import { BRANCH_LABEL } from '@/features/produccion/catalog'
import type { LoteProd, SupplyItem } from '@/features/produccion/types'

/** The "Rama" of a batch: Pecuaria or Agrícola. */
export function batchBranch(l: Pick<LoteProd, 'rama' | 'crop'>): string {
  return BRANCH_LABEL[l.rama ?? (l.crop ? 'agricola' : 'pecuaria')]
}

/**
 * Cost of the supplies a batch used: each line at the unit cost frozen when it
 * was consumed, or, for a line saved before costs were frozen (or not synced
 * yet), at the cost the supply has now.
 */
export function suppliesCost(
  supplies: SupplyItem[],
  unitCostOf: (supplyId: string) => number | null | undefined,
): number {
  return supplies.reduce((sum, s) => {
    const unit = s.unit_cost ?? (s.supply_id ? unitCostOf(s.supply_id) : null)
    return sum + (unit != null ? unit * s.quantity : 0)
  }, 0)
}

/**
 * Cost of producing a batch: supplies consumed plus its extra cost, and that
 * total per unit produced (null without a quantity). Linked expenses of
 * Finanzas are added there, in Rentabilidad por lote.
 */
export function batchProductionCost(
  l: Pick<LoteProd, 'cantidad' | 'costo' | 'suppliesUsed'>,
  unitCostOf: (supplyId: string) => number | null | undefined = () => null,
): { supplies: number; extra: number; total: number; perUnit: number | null } {
  const supplies = Math.round(suppliesCost(l.suppliesUsed, unitCostOf) * 100) / 100
  const extra = l.costo ?? 0
  const total = Math.round((supplies + extra) * 100) / 100
  return { supplies, extra, total, perUnit: l.cantidad > 0 ? total / l.cantidad : null }
}

/**
 * "Variación": what the batch earned or lost, the sale (quantity times the sale
 * price per unit) minus its production cost and the supplies it used (the same
 * two costs `compute_lote_cost` adds up on the server). Positive is a gain,
 * negative a loss; null while the sale price is unknown.
 */
export function batchVariation(
  l: Pick<LoteProd, 'cantidad' | 'sale_price' | 'costo' | 'suppliesUsed'>,
  unitCostOf: (supplyId: string) => number | null | undefined = () => null,
): number | null {
  if (l.sale_price == null) return null
  const income = l.cantidad * l.sale_price
  const cost = (l.costo ?? 0) + suppliesCost(l.suppliesUsed, unitCostOf)
  return Math.round((income - cost) * 100) / 100
}

/** What left the batch, split as sold, other exits and the net of adjustments (all positive but adjustments). */
export function stockFlow(lines: { quantity: number; movement?: { kind: string } }[]): {
  sold: number
  exited: number
  adjusted: number
} {
  return lines.reduce(
    (acc, l) => {
      if (!l.movement) acc.sold += -l.quantity
      else if (l.movement.kind === 'ajuste') acc.adjusted += l.quantity
      else acc.exited += -l.quantity
      return acc
    },
    { sold: 0, exited: 0, adjusted: 0 },
  )
}

/** Sale price minus cost per unit, and that as a share of the price; null without both. */
export function unitMargin(
  salePrice: number | null | undefined,
  costPerUnit: number | null,
): { value: number; pct: number | null } | null {
  if (salePrice == null || costPerUnit == null) return null
  const value = Math.round((salePrice - costPerUnit) * 100) / 100
  return { value, pct: salePrice > 0 ? (value / salePrice) * 100 : null }
}
