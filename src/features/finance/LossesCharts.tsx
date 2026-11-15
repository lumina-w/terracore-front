import { useMemo, useState } from 'react'
import {
  PRODUCTION_PERIODS,
  lastMonths,
  type ProductionPeriod,
} from '@/components/dashboard/productionSeries'
import { ChartFilterBar } from '@/components/molecules/chart-filter-bar'
import { DonutChart } from '@/components/molecules/donut-chart'
import { SectionCard } from '@/components/molecules/section-card'
import { SeriesChart, type SeriesChartPoint } from '@/components/molecules/series-chart'
import { chartColor } from '@/lib/chartColors'
import { fmtMoney, todayISO } from './format'
import type { LossCause, LossRecord } from './types'

const CAUSE_LABELS: Record<LossCause, string> = {
  enfermedad: 'Enfermedad',
  mortalidad: 'Mortalidad',
  desperdicio: 'Desperdicio',
  robo: 'Robo',
  clima: 'Clima',
  otro: 'Otro',
}

/** Loss figures, composed from the shared chart cards and chart primitives. */
export function LossesCharts({ losses }: { losses: LossRecord[] }) {
  const [period, setPeriod] = useState<ProductionPeriod>('6')
  const months = PRODUCTION_PERIODS.find((item) => item.value === period)?.months ?? 6
  const periodMonths = useMemo(
    () => new Set(lastMonths(todayISO(), months).map((month) => month.key)),
    [months],
  )
  const visibleLosses = useMemo(
    () => losses.filter((loss) => periodMonths.has(loss.occurredAt.slice(0, 7))),
    [losses, periodMonths],
  )
  const monthlyData = useMemo<SeriesChartPoint[]>(() => {
    const rows = new Map(
      lastMonths(todayISO(), months).map(({ key, label }) => [key, { label, perdidas: 0 }]),
    )
    for (const loss of visibleLosses) {
      const row = rows.get(loss.occurredAt.slice(0, 7))
      if (row) row.perdidas += loss.estimatedValue
    }
    return [...rows.values()]
  }, [months, visibleLosses])
  const causes = useMemo(() => {
    const totals = new Map<LossCause, { total: number; count: number }>()
    for (const loss of visibleLosses) {
      const current = totals.get(loss.cause) ?? { total: 0, count: 0 }
      current.total += loss.estimatedValue
      current.count += 1
      totals.set(loss.cause, current)
    }
    return [...totals.entries()].sort(([, a], [, b]) => b.total - a.total)
  }, [visibleLosses])
  const total = visibleLosses.reduce((sum, loss) => sum + loss.estimatedValue, 0)
  const periodFilter = {
    ariaLabel: 'Periodo del gráfico',
    value: PRODUCTION_PERIODS.find((item) => item.value === period)?.label ?? '',
    options: PRODUCTION_PERIODS.map((item) => item.label),
    onChange: (label: string) =>
      setPeriod(PRODUCTION_PERIODS.find((item) => item.label === label)?.value ?? '6'),
    searchPlaceholder: 'Buscar período…',
  }

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <SectionCard
        title={`Pérdidas últimos ${period} meses`}
        subtitle="Valor estimado de las pérdidas registradas en cada mes."
      >
        <ChartFilterBar select={periodFilter}>{null}</ChartFilterBar>
        <SeriesChart
          data={monthlyData}
          series={[{ key: 'perdidas', label: 'Pérdidas', color: 'var(--color-destructive)' }]}
          kind="grouped"
          formatValue={fmtMoney}
          formatAxis={(value) => fmtMoney(value).replace('$ ', '')}
          emptyIcon="trending-down"
          emptyTitle="Sin pérdidas en el período"
          emptyDescription="Aquí verás el valor estimado de las pérdidas registradas en cada mes."
        />
      </SectionCard>
      <SectionCard
        title="Pérdidas por causa"
        subtitle="Participación, valor estimado y número de registros por causa."
      >
        <ChartFilterBar select={periodFilter}>{null}</ChartFilterBar>
        <DonutChart
          total={fmtMoney(total)}
          totalLabel="pérdidas"
          formatValue={fmtMoney}
          emptyIcon="trending-down"
          emptyTitle="Sin pérdidas en el período"
          emptyDescription="Aquí verás la participación y el valor estimado por causa."
          slices={causes.map(([cause, item], index) => ({
            name: CAUSE_LABELS[cause],
            value: item.total,
            color: chartColor(index),
            detail: `${fmtMoney(item.total)} · ${item.count} registro${item.count === 1 ? '' : 's'}`,
          }))}
        />
      </SectionCard>
    </div>
  )
}
