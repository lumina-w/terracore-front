import { CustomSelect, DatePickerInput } from '@/components/shared/form-fields'
import { LIST_PERIODS, type ListPeriodKey } from './summaryPeriod'

export function FinancePeriodBar({
  period,
  onPeriodChange,
  custom,
  onCustomChange,
  today,
  options = LIST_PERIODS,
  ariaLabel = 'Período',
}: {
  period: ListPeriodKey
  onPeriodChange: (period: ListPeriodKey) => void
  custom: { from: string; to: string }
  onCustomChange: (next: { from: string; to: string }) => void
  today: string
  options?: { id: ListPeriodKey; label: string }[]
  ariaLabel?: string
}) {
  const invalidCustom =
    period === 'custom' && Boolean(custom.from && custom.to && custom.from > custom.to)

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-3 flex-wrap">
        <div className="w-full sm:max-w-56">
          <CustomSelect
            ariaLabel={ariaLabel}
            value={period}
            onChange={(value) => onPeriodChange(value as ListPeriodKey)}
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
      {invalidCustom && (
        <p role="alert" className="m-0 text-xs text-destructive">
          La fecha inicial no puede ser posterior a la final.
        </p>
      )}
    </div>
  )
}
