/** Supplies actually consumed by production batches, for the "Consumo de insumos" chart. */

export const CONSUMPTION_PERIODS = [
  { value: '7', label: '7 días', days: 7 },
  { value: '30', label: '30 días', days: 30 },
  { value: '90', label: '90 días', days: 90 },
] as const

export type ConsumptionPeriod = (typeof CONSUMPTION_PERIODS)[number]['value']

export interface ConsumedLine {
  name: string
  quantity: number | string
  unit: string
  supply_id?: string | null
}

export interface ConsumptionBatch {
  date: string
  supplies_used?: ConsumedLine[] | null
}

export interface ConsumptionSupply {
  id: string
  name: string
  category: string
}

export interface ConsumptionBar {
  label: string
  quantity: number
  unit: string
  category: string
}

/** First day of the period ending `today` (both inclusive), as `YYYY-MM-DD`. */
export function periodStart(today: string, days: number): string {
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - (days - 1))
  return d.toISOString().slice(0, 10)
}

export function batchesInPeriod<T extends ConsumptionBatch>(
  batches: T[],
  today: string,
  days: number,
): T[] {
  const from = periodStart(today, days)
  return batches.filter((b) => b.date >= from && b.date <= today)
}

/**
 * One bar per supply and unit, summed over the batches. The category comes from
 * the linked inventory supply, or from a supply with the same name for lines
 * saved before the link existed; anything else falls under "otro".
 */
export function consumedSupplies(
  batches: ConsumptionBatch[],
  supplies: ConsumptionSupply[],
): ConsumptionBar[] {
  const byId = new Map(supplies.map((s) => [s.id, s]))
  const byName = new Map(supplies.map((s) => [s.name.trim().toLowerCase(), s]))
  const bars = new Map<string, ConsumptionBar>()
  for (const b of batches) {
    for (const line of b.supplies_used ?? []) {
      const qty = Number(line.quantity) || 0
      if (qty <= 0) continue
      const supply =
        (line.supply_id ? byId.get(line.supply_id) : undefined) ??
        byName.get(line.name.trim().toLowerCase())
      const label = supply?.name ?? line.name
      const unit = line.unit ?? ''
      const key = `${label.toLowerCase()}|${unit}`
      const bar = bars.get(key)
      if (bar) bar.quantity = Math.round((bar.quantity + qty) * 1000) / 1000
      else
        bars.set(key, {
          label,
          quantity: qty,
          unit,
          category: String(supply?.category ?? 'otro').toLowerCase(),
        })
    }
  }
  return [...bars.values()].sort((a, b) => b.quantity - a.quantity)
}

/** Categories with consumption, busiest first, with how many supplies each one has. */
export function consumedCategories(bars: ConsumptionBar[]): { category: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const b of bars) counts.set(b.category, (counts.get(b.category) ?? 0) + 1)
  return [...counts.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category))
}
