/**
 * The dose of a health event in the unit its supply's stock is kept in: the
 * same rule as the backend (`inventory.units.dose_to_stock`), so the form can
 * show, read-only, what saving will discount.
 */

const ALIASES: Record<string, string> = {
  cc: 'ml',
  mililitro: 'ml',
  mililitros: 'ml',
  gr: 'g',
  gramo: 'g',
}

export function normalizeUnit(unit: string | undefined | null): string {
  const text = (unit ?? '').trim().toLowerCase()
  return ALIASES[text] ?? text
}

export interface StockSupply {
  unidad: string
  contenidoPorUnidad?: number | null
  contenidoUnidad?: string
}

/**
 * Stock quantity a dose uses, rounded to 3 decimals and never below 0.001; null
 * when the dose cannot be converted (no equivalence for that unit).
 */
export function doseToStock(supply: StockSupply, dose: number, doseUnit: string): number | null {
  if (!(dose > 0)) return null
  const unit = normalizeUnit(doseUnit)
  if (unit === normalizeUnit(supply.unidad)) return dose
  const content = supply.contenidoPorUnidad
  if (content && content > 0 && unit === normalizeUnit(supply.contenidoUnidad)) {
    const q = Math.round((dose / content) * 1000) / 1000
    return Math.max(q, 0.001)
  }
  return null
}
