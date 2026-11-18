export interface PeriodOption {
  id: string
  label: string
}

/** Producción's periods. */
export const PRODUCTION_PERIODS: PeriodOption[] = [
  { id: '7d', label: '7 días' },
  { id: '30d', label: '30 días' },
  { id: '90d', label: '90 días' },
  { id: 'year', label: 'Año' },
  { id: 'custom', label: 'Personalizado' },
]

/**
 * Histórico's periods: its monthly list, three presets and a custom range. A window
 * shared with Producción carries the same label there and here.
 */
export const HISTORY_PERIODS: PeriodOption[] = [
  { id: 'month', label: 'Mensual' },
  { id: '7d', label: '7 días' },
  { id: '90d', label: '90 días' },
  { id: '180d', label: '180 días' },
  { id: 'custom', label: 'Personalizado' },
]

/**
 * A `?period=` link into Producción, as the period and range it opens with.
 * `month` is the calendar month so far (the "Producción mensual" card) and `Nm`
 * (`3m`, `6m`, `12m`) the last N calendar months of the dashboard chart, the
 * current one included.
 * Any other preset id opens as that preset; an unknown value is ignored.
 */
export function productionPeriodFromParam(
  param: string | null,
  today: string,
): { period: string; from?: string; to?: string } | null {
  if (!param) return null
  const [y, m] = today.split('-').map(Number)
  const firstOf = (monthsBack: number) => {
    const d = new Date(Date.UTC(y, m - 1 - monthsBack, 1))
    return d.toISOString().slice(0, 10)
  }
  if (param === 'month') return { period: 'custom', from: firstOf(0), to: today }
  const months = /^(\d{1,2})m$/.exec(param)
  if (months && Number(months[1]) >= 1)
    return { period: 'custom', from: firstOf(Number(months[1]) - 1), to: today }
  if (PRODUCTION_PERIODS.some((p) => p.id === param)) return { period: param }
  return null
}
