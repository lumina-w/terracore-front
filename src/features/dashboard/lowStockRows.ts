import { getStockLevel } from '@/features/insumos/stock'
import { fmtQty } from '@/lib/quantity'

export interface LowStockSupply {
  id: string
  name: string
  /** Decimal strings as the API sends them (`"10.000"`), or numbers. */
  quantity: number | string
  min_quantity: number | string
  unit: string
}

/**
 * The "Stock bajo" list of the Panel: the same "Bajo" as Insumos, so it matches its
 * `?filter=stock_bajo` link. Figures go through `fmtQty`: a raw "10.000" reads as ten
 * thousand in Spanish.
 */
export function lowStockRows(supplies: LowStockSupply[], limit = 5) {
  return supplies
    .filter((s) => getStockLevel(Number(s.quantity), Number(s.min_quantity)) === 'Bajo')
    .slice(0, limit)
    .map((s) => ({
      id: s.id,
      nombre: s.name,
      minimo: fmtQty(Number(s.min_quantity) || 0),
      actual: fmtQty(Number(s.quantity) || 0),
      unidad: s.unit,
    }))
}
