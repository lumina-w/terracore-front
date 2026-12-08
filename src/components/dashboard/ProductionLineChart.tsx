import { useState } from 'react'
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  LabelList,
  Legend,
} from 'recharts'
import { EmptyState } from '@/components/molecules/empty-state'
import { LineChartPlaceholder } from '@/components/molecules/chart-placeholders'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { ChartLegend } from '@/components/molecules/chart-legend'
import { chartColor } from '@/lib/chartColors'
import { Chip } from '@/components/ui/chip'
import { ChartChipGroup, ChartFilterBar } from '@/components/molecules/chart-filter-bar'
import { todayInBogota } from '@/lib/dates'
import { fmtQty } from '@/lib/quantity'
import { MONTHS_ES_FULL } from '@/components/dashboard/productionUnits'
import {
  PRODUCTION_PERIODS,
  buildProductionSeries,
  lastMonths,
  type ProductionPeriod,
  type ProductionSerie,
  type SeriesBatch,
} from '@/components/dashboard/productionSeries'
import {
  ALL_ORIGINS,
  batchesFromOrigin,
  originOptions,
  type OriginAnimal,
  type OriginBatch,
  type OriginCrop,
} from '@/components/dashboard/productionOriginFilter'

export type ChartBatch = SeriesBatch & Partial<OriginBatch>

function ProdTooltip({
  active,
  payload,
  label,
  series,
}: {
  active?: boolean
  payload?: { dataKey?: unknown; value: number; color: string }[]
  label?: string
  series: ProductionSerie[]
}) {
  if (!active || !payload?.length) return null
  return (
    <ChartTooltip
      title={MONTHS_ES_FULL[label ?? ''] ?? label ?? ''}
      rows={payload
        .filter((p) => p.value > 0)
        .map((p) => {
          const serie = series.find((s) => s.key === p.dataKey)
          return {
            label: serie?.label ?? '',
            value: `${fmtQty(p.value)} ${serie?.unit ?? ''}`.trim(),
            color: p.color,
          }
        })}
    />
  )
}

/**
 * "Producción": one line per product type, biggest first, over the chosen
 * period and origin. The period can be controlled from outside so the card
 * title follows it.
 */
export function ProductionLineChart({
  batches,
  crops = [],
  animals = [],
  period: periodProp,
  onPeriodChange,
  tall = false,
}: {
  batches: ChartBatch[]
  /** Crop cycles and animals (given de baja too), to name where each batch came from. */
  crops?: OriginCrop[]
  animals?: OriginAnimal[]
  period?: ProductionPeriod
  onPeriodChange?: (p: ProductionPeriod) => void
  /** Taller plotting area for the dashboard from tablet widths. */
  tall?: boolean
}) {
  const [hoveredLine, setHoveredLine] = useState<string | null>(null)
  const [ownPeriod, setOwnPeriod] = useState<ProductionPeriod>('6')
  const [hidden, setHidden] = useState<string[]>([])
  const [origin, setOrigin] = useState<string | null>(null)
  const period = periodProp ?? ownPeriod
  const setPeriod = (p: ProductionPeriod) => {
    setOwnPeriod(p)
    onPeriodChange?.(p)
  }
  const months = PRODUCTION_PERIODS.find((p) => p.value === period)?.months ?? 6
  const today = todayInBogota()
  // The picker offers only what produced in the period, like the batch picker of Insumos.
  const periodKeys = new Set(lastMonths(today, months).map((m) => m.key))
  const inPeriod = batches.filter((b) => periodKeys.has(String(b.date).slice(0, 7)))
  const origins = originOptions(inPeriod as OriginBatch[], crops, animals)
  const activeOrigin = origin && origins.some((o) => o.value === origin) ? origin : null
  const { data: lineData, series: allSeries } = buildProductionSeries(
    batchesFromOrigin(inPeriod as (ChartBatch & OriginBatch)[], activeOrigin, animals),
    today,
    months,
  )
  // Hidden by label: the keys are positional and move when the period changes.
  const shown = allSeries.filter((s) => !hidden.includes(s.label))
  const toggleProduct = (t: string) =>
    setHidden((h) => (h.includes(t) ? h.filter((x) => x !== t) : [...h, t]))

  const filters = (
    <ChartFilterBar
      select={{
        ariaLabel: 'Origen',
        value: origins.find((o) => o.value === activeOrigin)?.label ?? ALL_ORIGINS,
        options: [ALL_ORIGINS, ...origins.map((o) => o.label)],
        onChange: (label) => setOrigin(origins.find((o) => o.label === label)?.value ?? null),
        searchPlaceholder: 'Buscar origen…',
      }}
    >
      <ChartChipGroup label="Periodo">
        {PRODUCTION_PERIODS.map((p) => (
          <Chip key={p.value} active={period === p.value} onClick={() => setPeriod(p.value)}>
            {p.label}
          </Chip>
        ))}
      </ChartChipGroup>
      {allSeries.length > 1 && (
        <ChartChipGroup label="Producto">
          {allSeries.map((s) => (
            <Chip
              key={s.key}
              active={!hidden.includes(s.label)}
              onClick={() => toggleProduct(s.label)}
            >
              {s.label}
            </Chip>
          ))}
        </ChartChipGroup>
      )}
    </ChartFilterBar>
  )

  if (shown.length === 0) {
    return (
      <div className="flex flex-1 flex-col">
        {filters}
        <EmptyState
          icon="trending-up"
          title="Sin producción registrada"
          description={
            allSeries.length === 0
              ? `Aquí verás la cantidad producida cada mes de los últimos ${months} meses, por producto.`
              : 'Aquí verás los productos que elijas arriba.'
          }
          illustration={<LineChartPlaceholder />}
          className="flex-1 justify-center"
        />
      </div>
    )
  }
  return (
    <div className="flex flex-col">
      {filters}
      <div
        className={tall ? 'h-[280px] px-4 pt-2 pb-4 md:h-80 md:px-6' : 'px-4 pt-2 pb-4 md:px-6'}
        style={tall ? undefined : { height: 280 }}
      >
        <ResponsiveContainer width="100%" height={tall ? '100%' : 248}>
          <LineChart data={lineData} margin={{ top: 16, right: 48, left: 12, bottom: 0 }}>
            <CartesianGrid stroke="var(--color-muted)" vertical={false} />
            <XAxis
              dataKey="mes"
              tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }}
              axisLine={false}
              tickLine={false}
              padding={{ left: 40, right: 40 }}
            />
            <YAxis
              tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)' }}
              axisLine={false}
              tickLine={false}
              width={48}
            />
            <Tooltip wrapperStyle={{ zIndex: 9999 }} content={<ProdTooltip series={allSeries} />} />
            <Legend
              content={({ payload }) => (
                <ChartLegend
                  className="pt-2"
                  activeKey={hoveredLine}
                  items={(payload ?? []).map((entry) => {
                    const dk =
                      typeof entry.dataKey === 'string'
                        ? entry.dataKey
                        : String(entry.dataKey ?? '')
                    const label = allSeries.find((s) => s.key === dk)?.label ?? ''
                    return {
                      key: dk,
                      label,
                      color: String(entry.color ?? ''),
                      selectLabel: `Resaltar ${label}`,
                      onSelect: () => setHoveredLine(hoveredLine === dk ? null : dk),
                    }
                  })}
                >
                  {hoveredLine && (
                    <ClearFiltersButton size="sm" onClick={() => setHoveredLine(null)} />
                  )}
                </ChartLegend>
              )}
            />
            {shown.map(({ key: type, unit }, i) => (
              <Line
                key={type}
                type="monotone"
                dataKey={type}
                stroke={chartColor(i)}
                strokeWidth={2}
                opacity={hoveredLine ? (hoveredLine === type ? 1 : 0.12) : 1}
                dot={{ r: 3, strokeWidth: 1 }}
                activeDot={{ r: 5 }}
                connectNulls
                isAnimationActive={false}
              >
                <LabelList
                  dataKey={type}
                  position="top"
                  style={{
                    fontSize: 11,
                    fill: chartColor(i),
                    fontWeight: 600,
                  }}
                  formatter={(v) =>
                    hoveredLine === type ? `${fmtQty(Number(v) || 0)} ${unit}`.trim() : ''
                  }
                />
              </Line>
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
