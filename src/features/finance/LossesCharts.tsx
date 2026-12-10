import { useMemo } from 'react'
import { DonutChart } from '@/components/molecules/donut-chart'
import { SectionCard } from '@/components/molecules/section-card'
import { SeriesChart, type SeriesChartPoint } from '@/components/molecules/series-chart'
import { chartColor } from '@/lib/chartColors'
import { fmtMoney, todayISO, fmtMoneyCompact } from '@/features/finance/format'
import {
  filterByDateRange,
  inPeriodPhrase,
  monthsInRange,
  periodTitleSuffix,
  type ListPeriodKey,
} from '@/features/finance/summaryPeriod'
import type { LossCause, LossRecord } from '@/features/finance/types'

const CAUSE_LABELS: Record<LossCause, string> = {
  enfermedad: 'Enfermedad',
  mortalidad: 'Mortalidad',
  desperdicio: 'Desperdicio',
  robo: 'Robo',
  clima: 'Clima',
  otro: 'Otro',
}

/** Loss figures, composed from the shared chart cards and chart primitives. */
export function LossesCharts({
  losses,
  period = 'month',
  custom,
  range = null,
}: {
  losses: LossRecord[]
  period?: ListPeriodKey
  custom?: { from: string; to: string }
  range?: { start: string; end: string } | null
}) {
  const suffix = periodTitleSuffix(period, custom)
  const inPeriod = inPeriodPhrase(period, custom)
  const visibleLosses = useMemo(
    () => filterByDateRange(losses, (loss) => loss.occurredAt, range),
    [losses, range],
  )
  const monthBuckets = useMemo(
    () =>
      monthsInRange(
        range,
        visibleLosses.map((l) => l.occurredAt),
        todayISO(),
      ),
    [range, visibleLosses],
  )
  const monthlyData = useMemo<SeriesChartPoint[]>(() => {
    const rows = new Map(monthBuckets.map(({ key, label }) => [key, { label, perdidas: 0 }]))
    for (const loss of visibleLosses) {
      const row = rows.get(loss.occurredAt.slice(0, 7))
      if (row) row.perdidas += loss.estimatedValue
    }
    return [...rows.values()]
  }, [monthBuckets, visibleLosses])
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

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <SectionCard
        title={`Pérdidas ${suffix}`}
        subtitle={`Valor estimado de las pérdidas registradas ${inPeriod}.`}
      >
        <SeriesChart
          data={monthlyData}
          series={[{ key: 'perdidas', label: 'Pérdidas', color: 'var(--color-destructive)' }]}
          kind="grouped"
          formatValue={fmtMoney}
          formatAxis={(value) => fmtMoney(value).replace('$ ', '')}
          emptyIcon="trending-down"
          emptyTitle={`Sin pérdidas ${inPeriod}`}
          emptyDescription="Aquí verás el valor estimado de las pérdidas registradas en cada mes."
        />
      </SectionCard>
      <SectionCard
        title={`Pérdidas por causa ${suffix}`}
        subtitle={`Participación, valor estimado y número de registros ${inPeriod}.`}
      >
        <DonutChart
          size="large"
          total={fmtMoneyCompact(total)}
          totalLabel="pérdidas"
          formatValue={fmtMoneyCompact}
          formatCenter={fmtMoneyCompact}
          emptyIcon="trending-down"
          emptyTitle={`Sin pérdidas ${inPeriod}`}
          emptyDescription="Aquí verás la participación y el valor estimado por causa."
          slices={causes.map(([cause, item], index) => ({
            name: CAUSE_LABELS[cause],
            value: item.total,
            color: chartColor(index),
            detail: `${fmtMoneyCompact(item.total)} · ${item.count} registro${item.count === 1 ? '' : 's'}`,
          }))}
        />
      </SectionCard>
    </div>
  )
}
