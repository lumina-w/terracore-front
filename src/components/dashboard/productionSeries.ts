import { addQty } from '@/lib/quantity'
import {
  TYPE_INFO,
  normalizeType,
  typeLabel,
  type ProductionType,
} from '@/features/produccion/catalog'
import { MONTHS_ES } from '@/components/dashboard/productionUnits'

/** Monthly series for the "Producción" line chart. */

export const PRODUCTION_PERIODS = [
  { value: '3', label: '3 meses', months: 3 },
  { value: '6', label: '6 meses', months: 6 },
  { value: '12', label: '12 meses', months: 12 },
] as const

export type ProductionPeriod = (typeof PRODUCTION_PERIODS)[number]['value']

export interface SeriesBatch {
  date: string
  product_type: string
  quantity: number | string
  unit?: string | null
}

/** One line of the chart: a production type in one unit. */
export interface ProductionSerie {
  /** Data key of the line, `s0`, `s1`... (a unit could carry a dot, which recharts reads as a path). */
  key: string
  label: string
  unit: string
}

/**
 * The type and unit a batch counts under: legacy types (`huevo`, `queso`) under
 * the current one, and the batch's own unit, else the type's.
 */
export function batchTypeUnit(b: { product_type: string; unit?: string | null }) {
  const type = normalizeType(b.product_type)
  const unit = String(b.unit ?? '').trim() || TYPE_INFO[type].unit
  return { type, unit }
}

/** The last `count` calendar months ending with the month of `today` (`YYYY-MM-DD`). */
export function lastMonths(today: string, count: number) {
  const [y, m] = today.split('-').map(Number)
  const out: { key: string; label: string }[] = []
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1))
    const month = d.getUTCMonth()
    out.push({
      key: `${d.getUTCFullYear()}-${String(month + 1).padStart(2, '0')}`,
      label: MONTHS_ES[month],
    })
  }
  return out
}

/**
 * One row per month with the quantity of each line, plus the lines that
 * produced anything in the period, biggest total first. A line is a type in one
 * unit: litres and kilos of the same type are two lines, never one sum, and the
 * unit joins the label only then.
 */
export function buildProductionSeries(batches: SeriesBatch[], today: string, count: number) {
  const months = lastMonths(today, count)
  const inPeriod = new Set(months.map((m) => m.key))
  const byMonth = new Map<string, Map<string, number>>()
  const totals = new Map<string, number>()
  const meta = new Map<string, { type: ProductionType; unit: string }>()
  for (const b of batches) {
    const month = String(b.date).slice(0, 7)
    if (!inPeriod.has(month)) continue
    const qty = Number(b.quantity) || 0
    const { type, unit } = batchTypeUnit(b)
    const id = `${type}|${unit.toLowerCase()}`
    if (!meta.has(id)) meta.set(id, { type, unit })
    const row = byMonth.get(month) ?? new Map<string, number>()
    row.set(id, addQty(row.get(id) ?? 0, qty))
    byMonth.set(month, row)
    totals.set(id, addQty(totals.get(id) ?? 0, qty))
  }
  const unitsOfType = new Map<string, number>()
  for (const { type } of meta.values()) unitsOfType.set(type, (unitsOfType.get(type) ?? 0) + 1)
  const ids = [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id]) => id)
  const series: ProductionSerie[] = ids.map((id, i) => {
    const { type, unit } = meta.get(id)!
    const label = typeLabel(type)
    return { key: `s${i}`, label: unitsOfType.get(type)! > 1 ? `${label} (${unit})` : label, unit }
  })
  const data = months.map((mo) => {
    const entry: Record<string, number | string> = { mes: mo.label }
    const row = byMonth.get(mo.key)
    ids.forEach((id, i) => (entry[`s${i}`] = row?.get(id) ?? 0))
    return entry
  })
  return { data, series }
}
