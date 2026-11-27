import {
  SeriesChart,
  type ChartSeries,
  type SeriesChartPoint,
} from '@/components/molecules/series-chart'
import { DataHead, DataRow, DataTable, StaticTh, TD } from '@/components/shared/DataTable'
import { Badge } from '@/components/ui/badge'
import { Swatch } from '@/components/ui/swatch'
import { productionTypeColor } from '@/components/ui/production-icons'
import { productTypeFromLabel } from '@/features/produccion/produccionService'
import { fmtQty } from '@/lib/quantity'
import { cn } from '@/lib/utils'

export interface MonthComparisonRow {
  producto: string
  unidad: string
  actual: number
  anterior: number
  /** Percentage change from `anterior` to `actual`. */
  delta: number
}

const PREVIOUS_COLOR = 'var(--color-idle)'
const CURRENT_COLOR = 'var(--color-primary)'

const capitalize = (value: string) =>
  value ? value.charAt(0).toUpperCase() + value.slice(1) : value

/** "Comparación con el mes anterior": grouped bar chart on the left and table on the right. */
export function MonthComparisonTable({
  rows,
  current,
  previous,
}: {
  rows: MonthComparisonRow[]
  /** Month names, "noviembre" and "octubre". */
  current: string
  previous: string
}) {
  if (rows.length === 0) {
    return <DataTable isEmpty>{null}</DataTable>
  }

  const productCounts = new Map<string, number>()
  for (const r of rows) {
    productCounts.set(r.producto, (productCounts.get(r.producto) ?? 0) + 1)
  }

  const chartData: SeriesChartPoint[] = rows.map((r) => ({
    label: (productCounts.get(r.producto) ?? 0) > 1 ? `${r.producto} (${r.unidad})` : r.producto,
    title: r.unidad ? `${r.producto} (${r.unidad})` : r.producto,
    anterior: r.anterior,
    actual: r.actual,
  }))

  const chartSeries: ChartSeries[] = [
    { key: 'anterior', label: capitalize(previous), color: PREVIOUS_COLOR },
    { key: 'actual', label: capitalize(current), color: CURRENT_COLOR },
  ]

  return (
    <div className="grid grid-cols-1 divide-y divide-border xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:divide-x xl:divide-y-0">
      <div
        className="flex min-w-0 flex-col justify-center"
        role="region"
        aria-label="Gráfico de comparación con el mes anterior"
      >
        <SeriesChart data={chartData} series={chartSeries} kind="grouped" formatValue={fmtQty} />
      </div>
      <div className="min-w-0">
        <DataTable className="w-full [&_table]:w-full">
          <DataHead>
            <StaticTh label="Producto" />
            <StaticTh label={previous} align="right" />
            <StaticTh label={current} align="right" />
            <StaticTh label="Variación vs. mes anterior" align="right" />
          </DataHead>
          <tbody>
            {rows.map((r) => {
              const none = r.anterior === 0 && r.actual === 0
              const rounded = none ? 0 : Math.round(r.delta)
              const isHigherPositive = r.actual > 0 && r.actual > r.anterior
              return (
                <DataRow key={`${r.producto}-${r.unidad}`}>
                  <td className={cn(TD, 'font-medium')}>
                    <span className="inline-flex items-center gap-2">
                      <Swatch color={productionTypeColor(productTypeFromLabel(r.producto))} />
                      {r.producto}
                    </span>
                  </td>
                  <td className={cn(TD, 'text-right tabular-nums text-muted-foreground')}>
                    {fmtQty(r.anterior)} {r.unidad}
                  </td>
                  <td
                    className={cn(
                      TD,
                      'text-right font-bold tabular-nums',
                      isHigherPositive ? 'text-success-foreground' : 'text-accent',
                    )}
                  >
                    {fmtQty(r.actual)} {r.unidad}
                  </td>
                  <td className={cn(TD, 'text-right tabular-nums')}>
                    <Badge tone={rounded === 0 ? 'neutral' : rounded > 0 ? 'success' : 'error'}>
                      {`${rounded > 0 ? '+' : ''}${rounded}%`}
                    </Badge>
                  </td>
                </DataRow>
              )
            })}
          </tbody>
        </DataTable>
      </div>
    </div>
  )
}
