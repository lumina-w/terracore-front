/** The periods the Resumen can show, and the days each one covers. */

export type PeriodKey = 'month' | 'last_month' | 'year' | 'custom'
export type ListPeriodKey = 'all' | PeriodKey

export const PERIODS: { id: PeriodKey; label: string }[] = [
  { id: 'month', label: 'Este mes' },
  { id: 'last_month', label: 'Mes anterior' },
  { id: 'year', label: 'Este año' },
  { id: 'custom', label: 'Personalizado' },
]

export const LIST_PERIODS: { id: ListPeriodKey; label: string }[] = [
  { id: 'month', label: 'Este mes' },
  { id: 'last_month', label: 'Mes anterior' },
  { id: 'year', label: 'Este año' },
  { id: 'all', label: 'Todo' },
  { id: 'custom', label: 'Personalizado' },
]

/** First and last day of a period, or null for the current month (the page's summary). */
export function periodRange(
  key: PeriodKey,
  today: string,
  custom: { from: string; to: string },
): { start: string; end: string } | null {
  const [y, m] = today.split('-').map(Number)
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  if (key === 'last_month') {
    return {
      start: iso(new Date(Date.UTC(y, m - 2, 1))),
      end: iso(new Date(Date.UTC(y, m - 1, 0))),
    }
  }
  if (key === 'year') return { start: `${y}-01-01`, end: today }
  if (key === 'custom') {
    return custom.from && custom.to && custom.from <= custom.to
      ? { start: custom.from, end: custom.to }
      : null
  }
  return null
}

/** Date range for list tabs (includes 'all' -> null and 'month' -> current month). */
export function listPeriodRange(
  key: ListPeriodKey,
  today: string,
  custom: { from: string; to: string },
): { start: string; end: string } | null {
  if (key === 'all') return null
  if (key === 'month') {
    const [y, m] = today.split('-').map(Number)
    const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
    return { start: `${y}-${String(m).padStart(2, '0')}-01`, end }
  }
  return periodRange(key, today, custom)
}

/** Filter records whose ISO date falls inside `range`, or return all when `range` is null. */
export function filterByDateRange<T>(
  items: T[],
  getDate: (item: T) => string,
  range: { start: string; end: string } | null,
): T[] {
  if (!range) return items
  return items.filter((item) => {
    const d = getDate(item).slice(0, 10)
    return d >= range.start && d <= range.end
  })
}
