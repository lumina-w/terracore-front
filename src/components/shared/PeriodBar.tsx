import { Segmented, Segment } from '@/components/molecules/segmented'
import { Icon } from '@/components/ui/icon'
import { todayInBogota } from '@/lib/dates'
import { DatePickerInput } from '@/components/shared/form-fields'
import { PRODUCTION_PERIODS, type PeriodOption } from '@/components/shared/periods'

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
  const handlePeriodChange = (next: string) => {
    if (next === 'custom' && (!customFrom || !customTo)) {
      const end = max ?? todayInBogota()
      const [y, m] = end.split('-')
      if (!customFrom) setCustomFrom(`${y}-${m}-01`)
      if (!customTo) setCustomTo(end)
    }
    setPeriod(next)
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-3 flex-wrap">
        <Segmented
          value={period}
          onValueChange={handlePeriodChange}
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
