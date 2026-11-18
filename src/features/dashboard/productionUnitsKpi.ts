import { addQty, fmtQty } from '@/lib/quantity'
import { batchTypeUnit, buildProductionSeries } from '@/components/dashboard/productionSeries'

export interface UnitBatch {
  date: string
  quantity: number | string
  unit?: string | null
  product_type?: string
}

export interface ProductionKpiFigure {
  /** The figure on the card: with its unit when the month has only one. */
  value: string
  /** The units summed together when there are several, else null. */
  mixedUnits: string[] | null
}

/**
 * "Producción del mes" from the batches of the month up to `today` (the window of
 * `production_this_month`). Quantities in different units do not add up to a real
 * amount, so the unit is shown when there is one, and the mix is reported when not.
 */
export function productionKpiFigure(batches: UnitBatch[], today: string): ProductionKpiFigure {
  const first = `${today.slice(0, 7)}-01`
  let total = 0
  const units = new Map<string, string>()
  for (const b of batches) {
    const day = String(b.date).slice(0, 10)
    if (day < first || day > today) continue
    total = addQty(total, Number(b.quantity) || 0)
    const unit = String(b.unit ?? '').trim()
    if (unit && !units.has(unit.toLowerCase())) units.set(unit.toLowerCase(), unit)
  }
  const figure = fmtQty(total)
  if (units.size <= 1) {
    const [unit] = units.values()
    return { value: total && unit ? `${figure} ${unit}` : figure, mixedUnits: null }
  }
  return { value: figure, mixedUnits: [...units.values()].sort((a, b) => a.localeCompare(b)) }
}

/**
 * "Desglose del mes" of the same card: the batches of the month up to `today`,
 * one row per type and unit, labelled like the lines of the production chart.
 */
export function productionKpiBreakdown(
  batches: UnitBatch[],
  today: string,
): { label: string; value: string }[] {
  const first = `${today.slice(0, 7)}-01`
  const month = batches
    .filter((b) => {
      const day = String(b.date).slice(0, 10)
      return day >= first && day <= today
    })
    .map((b) => ({ ...b, product_type: b.product_type ?? '' }))
  const { data, series } = buildProductionSeries(month, today, 1)
  return series
    .map((s) => ({ label: s.label, total: Number(data[0]?.[s.key]) || 0, unit: s.unit }))
    .filter((r) => r.total > 0)
    .map((r) => ({ label: r.label, value: `${fmtQty(r.total)} ${r.unit}`.trim() }))
}

export interface ProductionKpiProduct {
  /** Production type of the catalog, for the line's icon and colours. */
  type: string
  label: string
  /** The quantity with its unit, as the breakdown shows it. */
  value: string
  total: number
  unit: string
  /** Batches of the month behind the line. */
  lots: number
}

/**
 * The lines of the month (a type in one unit) with their total and their number of
 * batches, in the order and with the labels of `productionKpiBreakdown`.
 */
export function productionKpiProducts(batches: UnitBatch[], today: string): ProductionKpiProduct[] {
  const first = `${today.slice(0, 7)}-01`
  const month = batches
    .filter((b) => {
      const day = String(b.date).slice(0, 10)
      return day >= first && day <= today
    })
    .map((b) => ({ ...b, product_type: b.product_type ?? '' }))
  const { data, series } = buildProductionSeries(month, today, 1)
  // The same ids and order `buildProductionSeries` gives its lines.
  const totals = new Map<string, number>()
  const lots = new Map<string, number>()
  for (const b of month) {
    const { type, unit } = batchTypeUnit(b)
    const id = `${type}|${unit.toLowerCase()}`
    totals.set(id, addQty(totals.get(id) ?? 0, Number(b.quantity) || 0))
    lots.set(id, (lots.get(id) ?? 0) + 1)
  }
  const ids = [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id]) => id)
  return series
    .map((s, i) => ({
      type: ids[i]?.split('|')[0] ?? 'otro',
      label: s.label,
      total: Number(data[0]?.[s.key]) || 0,
      unit: s.unit,
      lots: lots.get(ids[i]) ?? 0,
    }))
    .filter((r) => r.total > 0)
    .map((r) => ({ ...r, value: `${fmtQty(r.total)} ${r.unit}`.trim() }))
}

/**
 * The quantity produced in this month up to `today` (`offset` 0), or in the month before
 * up to the same day (`offset` 1): what colours "Producción del mes" against the month
 * before. The same span on both sides, so the 14th is never compared with a whole month.
 * A day the month before does not have (the 31st against a 30-day month) ends on its last.
 */
export function productionMonthTotal(batches: UnitBatch[], today: string, offset: 0 | 1): number {
  const [y, m, d] = today.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1 - offset, 1))
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate()
  const key = first.toISOString().slice(0, 7)
  const until = `${key}-${String(Math.min(d, lastDay)).padStart(2, '0')}`
  let total = 0
  for (const b of batches) {
    const day = String(b.date).slice(0, 10)
    if (day.slice(0, 7) !== key || day > until) continue
    total = addQty(total, Number(b.quantity) || 0)
  }
  return total
}
