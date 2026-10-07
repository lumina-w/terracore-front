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

/** Histórico's periods: its monthly list, three presets and a custom range. */
export const HISTORY_PERIODS: PeriodOption[] = [
  { id: 'month', label: 'Mensual' },
  { id: '7d', label: 'Semana' },
  { id: '90d', label: '3 meses' },
  { id: '180d', label: '6 meses' },
  { id: 'custom', label: 'Rango' },
]
