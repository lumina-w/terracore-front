/** The periods the Resumen can show, and the days each one covers. */

export type PeriodKey = 'month' | 'last_month' | 'year' | 'custom'

export const PERIODS: { id: PeriodKey; label: string }[] = [
  { id: 'month', label: 'Este mes' },
  { id: 'last_month', label: 'Mes anterior' },
  { id: 'year', label: 'Este año' },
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
