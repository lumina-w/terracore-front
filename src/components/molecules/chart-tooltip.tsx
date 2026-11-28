import { Swatch } from '@/components/ui/swatch'

export type ChartTooltipRow = { label: string; value: string; color?: string }

/** The tooltip of every chart and summary card: a title and one row per series. */
export function ChartTooltip({
  title,
  rows,
  omitValues = [],
}: {
  title: string
  rows: ChartTooltipRow[]
  /** Values already visible in the chip can be removed by a KPI distribution. */
  omitValues?: string[]
}) {
  const details = rows.filter((row) => !omitValues.includes(row.value))
  return (
    <div className="pointer-events-none min-w-52 rounded-xl border border-primary/30 bg-white px-4 pt-3 pb-3.5 shadow-lg">
      <div className="mb-2 text-sm font-semibold text-foreground">{title}</div>
      {details.map((r) => (
        <div key={r.label} className="mb-1 flex items-center gap-2">
          {r.color && <Swatch color={r.color} shape="dot" />}
          <span className="flex-1 text-xs text-muted-foreground">{r.label}</span>
          <span className="text-xs font-semibold text-foreground">{r.value}</span>
        </div>
      ))}
    </div>
  )
}
