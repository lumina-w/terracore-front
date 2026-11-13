export type StockLevel = 'Suficiente' | 'Bajo' | 'Crítico'

/**
 * "Below minimum", with exactly the backend's rule: `Supply.is_low_stock` in
 * terracore-back `backend/inventory/models.py` is `quantity < min_quantity`,
 * the same comparison the dashboard's low-stock count uses
 * (`backend/dashboard/services.py`). A supply at its minimum is not low.
 *
 * The API already sends `is_low_stock`, but the supplies list renders from
 * Dexie, which `/sync/` fills with a `fields = "__all__"` serializer that does
 * not carry that property, so it is recomputed here. Change both together.
 */
export function isLowStock(cantidad: number, minimo: number): boolean {
  return (Number(cantidad) || 0) < (Number(minimo) || 0)
}

/**
 * Level shown in the pill, the filters and the summary cards.
 *
 * - `Crítico`: below minimum (`isLowStock`), the one condition the backend
 *   alerts on. The dashboard links its low-stock count here.
 * - `Bajo`: not below minimum yet, but within 1.5 times it. A front-only early
 *   warning: it never marks as low something the backend does not.
 * - `Suficiente`: everything else, including a supply with no minimum set.
 */
export function getStockLevel(cantidad: number, minimo: number): StockLevel {
  const c = Number(cantidad) || 0
  const m = Number(minimo) || 0
  if (isLowStock(c, m)) return 'Crítico'
  if (m > 0 && c <= m * 1.5) return 'Bajo'
  return 'Suficiente'
}
