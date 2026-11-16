/** The periods the Resumen can show, and the days each one covers. */

export type PeriodKey = 'month' | 'last_month' | 'semester' | 'year' | 'custom'
export type ListPeriodKey = 'all' | PeriodKey

export const PERIODS: { id: PeriodKey; label: string }[] = [
  { id: 'month', label: 'Este mes' },
  { id: 'last_month', label: 'Mes anterior' },
  { id: 'semester', label: 'Este semestre' },
  { id: 'year', label: 'Este año' },
  { id: 'custom', label: 'Personalizado' },
]

export const LIST_PERIODS: { id: ListPeriodKey; label: string }[] = [
  { id: 'month', label: 'Este mes' },
  { id: 'last_month', label: 'Mes anterior' },
  { id: 'semester', label: 'Este semestre' },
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
  if (key === 'semester') {
    return { start: `${y}-${m <= 6 ? '01' : '07'}-01`, end: today }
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

const SHORT_MONTHS = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
]

/** Formats an ISO date (`YYYY-MM-DD`) as `DD/MM/YYYY`. */
export function fmtSlashDate(iso: string): string {
  const clean = iso.slice(0, 10)
  const parts = clean.split('-')
  if (parts.length !== 3) return iso
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

function customRangeLabel(custom?: { from: string; to: string }): string {
  if (custom?.from && custom?.to && custom.from <= custom.to) {
    return ` (${fmtSlashDate(custom.from)} - ${fmtSlashDate(custom.to)})`
  }
  return ''
}

/** Suffix for KPI and chart titles, e.g. "de este mes" or "del período (01/11/2026 - 30/11/2026)". */
export function periodTitleSuffix(
  period: ListPeriodKey,
  custom?: { from: string; to: string },
): string {
  if (period === 'month') return 'de este mes'
  if (period === 'last_month') return 'del mes anterior'
  if (period === 'semester') return 'de este semestre'
  if (period === 'year') return 'de este año'
  if (period === 'all') return 'en total'
  return `del período${customRangeLabel(custom)}`
}

/** Prepositional phrase for subtitles/empty states, e.g. "en este mes". */
export function inPeriodPhrase(
  period: ListPeriodKey,
  custom?: { from: string; to: string },
): string {
  if (period === 'month') return 'en este mes'
  if (period === 'last_month') return 'en el mes anterior'
  if (period === 'semester') return 'en este semestre'
  if (period === 'year') return 'en este año'
  if (period === 'all') return 'en total'
  return `en el período${customRangeLabel(custom)}`
}

/** Suffix for Histórico KPIs/cards based on `HISTORY_PERIODS` id. */
export function historyPeriodTitleSuffix(
  period: string,
  custom?: { from: string; to: string },
): string {
  if (period === '7d') return 'de los últimos 7 días'
  if (period === '90d') return 'de los últimos 90 días'
  if (period === '180d') return 'de los últimos 180 días'
  if (period === 'custom') return `del período${customRangeLabel(custom)}`
  return 'del período'
}

/** Calendar month buckets (`YYYY-MM`) covering `range`, or all `dates` when `range` is null. */
export function monthsInRange(
  range: { start: string; end: string } | null,
  dates: string[],
  fallbackToday: string,
): { key: string; label: string }[] {
  let startYm: string
  let endYm: string
  if (range) {
    startYm = range.start.slice(0, 7)
    endYm = range.end.slice(0, 7)
  } else {
    const valid = dates
      .map((d) => d.slice(0, 7))
      .filter((ym) => /^\d{4}-\d{2}$/.test(ym))
      .sort()
    if (valid.length > 0) {
      startYm = valid[0]
      endYm = valid[valid.length - 1]
    } else {
      startYm = fallbackToday.slice(0, 7)
      endYm = startYm
    }
  }
  const [sy, sm] = startYm.split('-').map(Number)
  const [ey, em] = endYm.split('-').map(Number)
  if (!sy || !sm || !ey || !em) return []
  const result: { key: string; label: string }[] = []
  let y = sy
  let m = sm
  let guard = 0
  while ((y < ey || (y === ey && m <= em)) && guard < 48) {
    const key = `${y}-${String(m).padStart(2, '0')}`
    result.push({ key, label: `${SHORT_MONTHS[m - 1]} ${String(y).slice(2)}` })
    m += 1
    if (m > 12) {
      m = 1
      y += 1
    }
    guard += 1
  }
  return result
}
