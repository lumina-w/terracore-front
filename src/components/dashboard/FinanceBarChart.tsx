import { useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  Cell,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartFilterBar } from '@/components/molecules/chart-filter-bar'
import { ChartLegend } from '@/components/molecules/chart-legend'
import { BarChartPlaceholder } from '@/components/molecules/chart-placeholders'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { EmptyState } from '@/components/molecules/empty-state'
import { CustomSelect } from '@/components/shared/form-fields'
import { fmtMoney, fmtMoneyShort } from '@/features/finance/format'
import { monthsInRange } from '@/features/finance/summaryPeriod'
import type { ExpenseBreakdown, FinancePlanLevel } from '@/features/finance/types'
import { chartColor } from '@/lib/chartColors'
import { financeSummary, type LocalSnapshot } from '@/lib/localMetrics'
import { PRODUCTION_PERIODS, lastMonths } from '@/components/dashboard/productionSeries'

// eslint-disable-next-line react-refresh/only-export-components
export const FINANCE_PERIODS = [
  { value: '2', label: 'Este mes y el anterior', months: 2 },
  ...PRODUCTION_PERIODS,
] as const

export type FinancePeriod = (typeof FINANCE_PERIODS)[number]['value']
import { MONTHS_ES_FULL } from '@/components/dashboard/productionUnits'
import { EXPENSE_CATEGORIES } from '@/components/dashboard/financeCategories'

const SERIES = [
  { key: 'ingresos', label: 'Ingresos' },
  { key: 'gastos', label: 'Gastos' },
  { key: 'resultado', label: 'Resultado' },
] as const
type SeriesKey = (typeof SERIES)[number]['key']

// The axis drops the "$ " of the short amount: the tooltip carries the full one.
const shortMoney = (v: number) => fmtMoneyShort(v).replace('$ ', '')
// A month that lost money draws its result in red, whatever the series colour.
const LOSS = 'var(--color-destructive)'

/**
 * "Finanzas": income, expenses and result of each month, the same figures the
 * Resumen of Finanzas gives for that month, from the local data. The period can
 * be controlled from outside so the card title follows it.
 */
export function FinanceBarChart({
  snapshot,
  level,
  facilityId,
  today,
  period: periodProp,
  onPeriodChange,
  dateRange,
  tall = false,
}: {
  snapshot: LocalSnapshot
  level: FinancePlanLevel
  facilityId: string | null
  today: string
  period?: FinancePeriod
  onPeriodChange?: (p: FinancePeriod) => void
  dateRange?: { start: string; end: string } | null
  /** Taller plotting area for the dashboard from tablet widths. */
  tall?: boolean
}) {
  const [ownPeriod, setOwnPeriod] = useState<FinancePeriod>('6')
  const period = periodProp ?? ownPeriod
  const setPeriod = (p: FinancePeriod) => {
    setOwnPeriod(p)
    onPeriodChange?.(p)
  }
  const [seriesFilter, setSeriesFilter] = useState<SeriesKey | 'all'>('all')
  const [category, setCategory] = useState<keyof ExpenseBreakdown>('total')
  const [active, setActive] = useState<string | null>(null)
  const months = FINANCE_PERIODS.find((p) => p.value === period)?.months ?? 6
  const controlledByTab = dateRange !== undefined

  const data = useMemo(() => {
    const buckets = controlledByTab
      ? monthsInRange(dateRange ?? null, [], today)
      : lastMonths(today, months)
    return buckets.map(({ key, label }) => {
      const [y, m] = key.split('-').map(Number)
      const monthStart = `${key}-01`
      const monthEnd = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
      const start = dateRange && dateRange.start > monthStart ? dateRange.start : monthStart
      let end = monthEnd > today ? today : monthEnd
      if (dateRange && dateRange.end < end) end = dateRange.end
      const s = financeSummary(snapshot, level, facilityId, today, { start, end })
      return {
        key,
        mes: label,
        ingresos: s.ingresos_mes,
        gastos: s.gastos?.[category] ?? 0,
        resultado: s.utilidad_estimada,
      }
    })
  }, [snapshot, level, facilityId, today, months, category, controlledByTab, dateRange])
  // A category the plan does not have (Herramientas on Semilla) is left out.
  const sample = useMemo(
    () => financeSummary(snapshot, level, facilityId, today).gastos,
    [snapshot, level, facilityId, today],
  )
  const categories = EXPENSE_CATEGORIES.filter((c) => sample?.[c.key] !== undefined)
  const shown = seriesFilter === 'all' ? SERIES : SERIES.filter((s) => s.key === seriesFilter)
  const empty = data.every((d) => d.ingresos === 0 && d.gastos === 0 && d.resultado === 0)
  const categoryLabel = EXPENSE_CATEGORIES.find((c) => c.key === category)?.label ?? ''
  const seriesLabel = (k: SeriesKey) =>
    k === 'gastos' && category !== 'total'
      ? `Gastos: ${categoryLabel}`
      : SERIES.find((s) => s.key === k)!.label

  const filters = (
    <ChartFilterBar
      select={{
        ariaLabel: 'Categoría de gasto',
        value: categoryLabel,
        options: categories.map((c) => c.label),
        onChange: (label) => setCategory(categories.find((c) => c.label === label)?.key ?? 'total'),
        searchPlaceholder: 'Buscar categoría…',
      }}
    >
      {!controlledByTab && (
        <div className="w-auto min-w-36">
          <CustomSelect
            ariaLabel="Periodo del gráfico"
            value={period}
            options={FINANCE_PERIODS.map((item) => ({ value: item.value, label: item.label }))}
            onChange={(value) => setPeriod(value as FinancePeriod)}
            searchable
            searchPlaceholder="Buscar período…"
            size="sm"
          />
        </div>
      )}
      <div className="w-auto min-w-40">
        <CustomSelect
          ariaLabel="Serie del gráfico"
          value={seriesFilter}
          options={[
            { value: 'all', label: 'Todas las series' },
            ...SERIES.map((item) => ({ value: item.key, label: item.label })),
          ]}
          onChange={(value) => setSeriesFilter(value as SeriesKey | 'all')}
          searchable
          searchPlaceholder="Buscar serie…"
          size="sm"
        />
      </div>
    </ChartFilterBar>
  )

  if (empty || shown.length === 0) {
    return (
      <div className="flex flex-1 flex-col">
        {filters}
        <EmptyState
          icon="dollar-sign"
          title={empty ? 'Sin movimientos registrados' : 'Sin series elegidas'}
          description={
            empty
              ? `Aquí verás los ingresos, gastos y el resultado de cada mes de los últimos ${months} meses.`
              : 'Aquí verás las series que elijas arriba.'
          }
          illustration={<BarChartPlaceholder />}
          className="flex-1 justify-center"
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col">
      {filters}
      <div className={tall ? 'h-60 px-4 pt-2 md:h-80 md:px-6' : 'h-60 px-4 pt-2 md:px-6'}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="var(--color-muted)" vertical={false} />
            <XAxis
              dataKey="mes"
              tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)' }}
              axisLine={false}
              tickLine={false}
              width={64}
              tickFormatter={shortMoney}
            />
            <ReferenceLine y={0} stroke="var(--color-border)" />
            <Tooltip
              cursor={{ fill: 'var(--color-muted)', opacity: 0.6 }}
              content={({ active: on, payload }) =>
                on && payload?.length ? (
                  <ChartTooltip
                    title={MONTHS_ES_FULL[String(payload[0].payload.mes)] ?? payload[0].payload.mes}
                    rows={payload.map((p) => ({
                      label: seriesLabel(p.dataKey as SeriesKey),
                      value: fmtMoney(Number(p.value) || 0),
                      color:
                        p.dataKey === 'resultado' && Number(p.value) < 0
                          ? LOSS
                          : String(p.color ?? ''),
                    }))}
                  />
                ) : null
              }
            />
            {shown.map((s) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                fill={chartColor(SERIES.indexOf(s))}
                radius={[6, 6, 2, 2]}
                opacity={active && active !== s.key ? 0.25 : 1}
                isAnimationActive={false}
              >
                {s.key === 'resultado' &&
                  data.map((d) => (
                    <Cell
                      key={d.key}
                      fill={d.resultado < 0 ? LOSS : chartColor(SERIES.indexOf(s))}
                    />
                  ))}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ChartLegend
        className="px-5 pt-2 pb-4"
        activeKey={active}
        onActiveChange={setActive}
        items={shown.map((s) => ({
          key: s.key,
          label: seriesLabel(s.key),
          // The result's swatch is half gain, half loss: its bars take either colour.
          color:
            s.key === 'resultado'
              ? `linear-gradient(90deg, ${chartColor(SERIES.indexOf(s))} 50%, ${LOSS} 50%)`
              : chartColor(SERIES.indexOf(s)),
        }))}
      />
    </div>
  )
}
