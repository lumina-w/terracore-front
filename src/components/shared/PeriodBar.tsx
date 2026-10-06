import { Segmented, Segment } from '@/components/molecules/segmented'
import { Icon } from '@/components/ui/icon'
import { DatePickerInput } from './form-fields'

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

/**
 * The period control of Producción and Histórico: a segmented control and, when
 * the option with id `custom` is chosen, a from → to date range. Both pages use
 * this one component; only the option set (and the latest selectable day, `max`)
 * differ.
 */
export function PeriodBar({
  period,
  setPeriod,
  customFrom,
  customTo,
  setCustomFrom,
  setCustomTo,
  options = PRODUCTION_PERIODS,
  max,
  error,
}: {
  period: string
  setPeriod: (p: string) => void
  customFrom: string
  customTo: string
  setCustomFrom: (v: string) => void
  setCustomTo: (v: string) => void
  options?: PeriodOption[]
  /** Latest selectable day (YYYY-MM-DD). */
  max?: string
  /** What is wrong with the custom range, shown under it. */
  error?: string | null
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-3 flex-wrap">
        <Segmented
          value={period}
          onValueChange={setPeriod}
          ariaLabel="Período"
          className="max-md:w-full md:w-fit"
        >
          {options.map((o) => (
            <Segment key={o.id} value={o.id}>
              {o.id === 'custom' && <Icon name="calendar-range" size={14} />}
              {o.label}
            </Segment>
          ))}
        </Segmented>
        {period === 'custom' && (
          <div className="inline-flex items-center gap-2 flex-wrap">
            <DatePickerInput value={customFrom} onChange={setCustomFrom} max={max} />
            <span className="text-sm text-muted-foreground">→</span>
            <DatePickerInput value={customTo} onChange={setCustomTo} max={max} />
          </div>
        )}
      </div>
      {period === 'custom' && error && (
        <p role="alert" className="m-0 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
