import { CustomSelect, DatePickerInput } from '@/components/shared/form-fields'
import { LIST_PERIODS, type ListPeriodKey } from '@/features/finance/summaryPeriod'

export function FinancePeriodBar<T extends string = ListPeriodKey>({
  period,
  onPeriodChange,
  custom,
  onCustomChange,
  today,
  options = LIST_PERIODS as unknown as { id: T; label: string }[],
  ariaLabel = 'Período',
  error,
}: {
  period: T
  onPeriodChange: (period: T) => void
  custom: { from: string; to: string }
  onCustomChange: (next: { from: string; to: string }) => void
  today: string
  options?: { id: T; label: string }[]
  ariaLabel?: string
  error?: string | null
}) {
  const invalidCustom =
    period === 'custom' && Boolean(custom.from && custom.to && custom.from > custom.to)

  const handlePeriodChange = (value: string) => {
    const next = value as T
    if (next === 'custom' && (!custom.from || !custom.to)) {
      const [y, m] = today.split('-')
      onCustomChange({
        from: custom.from || `${y}-${m}-01`,
        to: custom.to || today,
      })
    }
    onPeriodChange(next)
  }

  return (
    <div className="flex flex-col gap-1.5 sm:items-end">
      <div className="flex w-full items-center gap-3 flex-wrap sm:justify-end">
        <div className="w-full sm:w-56">
          <CustomSelect
            ariaLabel={ariaLabel}
            value={period}
            onChange={handlePeriodChange}
            options={options.map((item) => ({ value: item.id, label: item.label }))}
            searchable
            searchPlaceholder="Buscar período…"
          />
        </div>
        {period === 'custom' && (
          <div className="inline-flex items-center gap-2 flex-wrap">
            <DatePickerInput
              value={custom.from}
              max={today}
              ariaLabel="Desde"
              onChange={(from) => onCustomChange({ ...custom, from })}
            />
            <span className="text-sm text-muted-foreground">→</span>
            <DatePickerInput
              value={custom.to}
              max={today}
              ariaLabel="Hasta"
              onChange={(to) => onCustomChange({ ...custom, to })}
            />
          </div>
        )}
      </div>
      {(error || invalidCustom) && (
        <p role="alert" className="m-0 text-xs text-destructive">
          {error ?? 'La fecha inicial no puede ser posterior a la final.'}
        </p>
      )}
    </div>
  )
}
