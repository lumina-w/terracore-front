import { useState } from 'react'
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartLegend } from '@/components/molecules/chart-legend'
import {
  BarChartPlaceholder,
  LineChartPlaceholder,
} from '@/components/molecules/chart-placeholders'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { EmptyState } from '@/components/molecules/empty-state'
import { ChartSkeleton, useInitialSkeleton } from '@/components/ui/skeleton'

export interface ChartSeries {
  key: string
  label: string
  /** The series colour, the same in the chart, its legend and its tooltip. */
  color: string
}

export type SeriesChartKind = 'stacked' | 'grouped' | 'lines'

export interface SeriesChartPoint {
  /** The x axis label of the point (a week, a month). */
  label: string
  /** The tooltip title of the point, when it differs from the axis label. */
  title?: string
  [series: string]: number | string | undefined
}

const TOTAL = 'var(--color-primary)'

/**
 * The chart of several series over time: stacked bars (with a line over their total),
 * side by side bars, or one line per series. Same axes, tooltip and legend as every
 * Panel chart; hovering a legend entry fades the other series.
 */
export function SeriesChart({
  data,
  series,
  kind = 'stacked',
  formatValue = (n) => String(n),
  formatAxis = formatValue,
  totalLabel = 'Total',
  height = 240,
  emptyIcon = 'bar-chart-3',
  emptyTitle = 'Sin datos en este período',
  emptyDescription = 'Cuando haya registros aparecerán aquí.',
}: {
  data: SeriesChartPoint[]
  series: ChartSeries[]
  kind?: SeriesChartKind
  formatValue?: (n: number) => string
  formatAxis?: (n: number) => string
  /** Tooltip row and line of the stacked total; left out for one series. */
  totalLabel?: string
  height?: number
  emptyIcon?: string
  emptyTitle?: string
  emptyDescription?: string
}) {
  const initialSkeleton = useInitialSkeleton()
  const [active, setActive] = useState<string | null>(null)
  if (initialSkeleton) return <ChartSkeleton />
  const hasValues =
    data.length > 0 &&
    series.length > 0 &&
    data.some((d) => series.some((s) => Number(d[s.key] ?? 0) !== 0))
  if (!hasValues) {
    return (
      <EmptyState
        icon={emptyIcon}
        title={emptyTitle}
        description={emptyDescription}
        illustration={kind === 'lines' ? <LineChartPlaceholder /> : <BarChartPlaceholder />}
        className="flex-1 justify-center"
      />
    )
  }
  const withTotal = kind === 'stacked' && series.length > 1
  const rows = withTotal
    ? data.map((d) => ({
        ...d,
        __total: series.reduce((s, x) => s + (Number(d[x.key]) || 0), 0),
      }))
    : data
  const fade = (key: string) => (active && active !== key ? 0.25 : 1)

  return (
    <div className="flex flex-col">
      <div className="px-4 pt-2 md:px-6" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="var(--color-muted)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)' }}
              axisLine={false}
              tickLine={false}
              width={48}
              tickFormatter={(v) => formatAxis(Number(v) || 0)}
            />
            <Tooltip
              wrapperStyle={{ zIndex: 50 }}
              cursor={kind === 'lines' ? undefined : { fill: 'var(--color-muted)', opacity: 0.6 }}
              content={({ active: on, payload }) => {
                if (!on || !payload?.length) return null
                const point = payload[0].payload as SeriesChartPoint & { __total?: number }
                const body = series
                  .filter((s) => (Number(point[s.key]) || 0) > 0)
                  .map((s) => ({
                    label: s.label,
                    value: formatValue(Number(point[s.key])),
                    color: s.color,
                  }))
                return (
                  <ChartTooltip
                    title={point.title ?? point.label}
                    rows={
                      withTotal
                        ? [...body, { label: totalLabel, value: formatValue(point.__total ?? 0) }]
                        : body
                    }
                  />
                )
              }}
            />
            {series.map((s) =>
              kind === 'lines' ? (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  stroke={s.color}
                  strokeWidth={2}
                  opacity={fade(s.key)}
                  dot={{ r: 3, strokeWidth: 1 }}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                />
              ) : (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  stackId={kind === 'stacked' ? 'stack' : undefined}
                  fill={s.color}
                  radius={kind === 'stacked' ? 0 : [6, 6, 2, 2]}
                  opacity={fade(s.key)}
                  maxBarSize={36}
                  isAnimationActive={false}
                />
              ),
            )}
            {withTotal && (
              <Line
                type="monotone"
                dataKey="__total"
                stroke={TOTAL}
                strokeOpacity={0.55}
                strokeWidth={2}
                dot={{ r: 3, fill: 'var(--color-card)', stroke: TOTAL, strokeWidth: 2 }}
                activeDot={false}
                opacity={active ? 0.25 : 1}
                isAnimationActive={false}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ChartLegend
        className="px-5 pt-2 pb-4"
        activeKey={active}
        onActiveChange={setActive}
        items={series.map((s) => ({ key: s.key, label: s.label, color: s.color }))}
      />
    </div>
  )
}
