import { todayInBogota } from '@/lib/dates'

/** Periods of Histórico: its monthly list (`month`), three presets and a custom range. */
export type HistoryPeriod = 'month' | '7d' | '90d' | '180d' | 'custom'

/** The most days one range may span, like the backend (`statements/range/`). */
export const MAX_RANGE_DAYS = 366

const PRESET_DAYS: Partial<Record<string, number>> = { '7d': 7, '90d': 90, '180d': 180 }

export function addDaysISO(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return dt.toISOString().slice(0, 10)
}

export function daysBetweenISO(start: string, end: string): number {
  const [ys, ms, ds] = start.split('-').map(Number)
  const [ye, me, de] = end.split('-').map(Number)
  return Math.round((Date.UTC(ye, me - 1, de) - Date.UTC(ys, ms - 1, ds)) / 86_400_000)
}

/**
 * The days a preset covers, ending today (the Colombia day, like the backend),
 * today included: Semana is the last 7 days, 3 meses 90 and 6 meses 180.
 * `null` for the monthly list and for the custom range.
 */
export function presetRange(
  period: string,
  today: string = todayInBogota(),
): { start: string; end: string } | null {
  const days = PRESET_DAYS[period]
  if (!days) return null
  return { start: addDaysISO(today, -(days - 1)), end: today }
}

export interface RangeErrors {
  start?: string
  end?: string
}

/** What is wrong with a custom range, by field; `null` when it is valid. */
export function validateRange(
  start: string,
  end: string,
  today: string = todayInBogota(),
): RangeErrors | null {
  const errors: RangeErrors = {}
  if (!start) errors.start = 'Elige la fecha de inicio.'
  if (!end) errors.end = 'Elige la fecha final.'
  if (start && end) {
    if (end < start) errors.end = 'La fecha final no puede ser anterior a la de inicio.'
    else if (daysBetweenISO(start, end) + 1 > MAX_RANGE_DAYS)
      errors.end = `El rango puede abarcar como máximo ${MAX_RANGE_DAYS} días.`
  }
  if (end && !errors.end && end > today) errors.end = 'La fecha final no puede ser futura.'
  return errors.start || errors.end ? errors : null
}

/** One line for the error under the date pickers. */
export function rangeErrorText(errors: RangeErrors | null): string | null {
  return errors ? (errors.start ?? errors.end ?? null) : null
}

/**
 * The range Histórico loads for the selected period, or `null` while there is
 * nothing to load (monthly list, or a custom range that is not valid yet).
 */
export function resolveHistoryRange(
  period: string,
  customFrom: string,
  customTo: string,
  today: string = todayInBogota(),
): { start: string; end: string } | null {
  if (period === 'custom')
    return validateRange(customFrom, customTo, today) ? null : { start: customFrom, end: customTo }
  return presetRange(period, today)
}
