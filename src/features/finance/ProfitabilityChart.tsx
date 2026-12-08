import { useMemo, useState } from 'react'
import { ChartFilterBar } from '@/components/molecules/chart-filter-bar'
import { SectionCard } from '@/components/molecules/section-card'
import { SeriesChart, type SeriesChartPoint } from '@/components/molecules/series-chart'
import { chartColor } from '@/lib/chartColors'
import { fmtMoney, fmtMoneyShort } from '@/features/finance/format'

type ProfitabilityMetric = 'revenue' | 'costs' | 'profit'

const METRICS: Record<ProfitabilityMetric, { label: string; color: string }> = {
  revenue: { label: 'Ingresos', color: chartColor(0) },
  costs: { label: 'Costos', color: chartColor(1) },
  profit: { label: 'Utilidad', color: chartColor(2) },
}

/** Reusable profitability comparison, using the shared card, filter and series chart. */
export function ProfitabilityChart({
  title,
  subtitle,
  rows,
  inPeriod = 'en este período',
}: {
  title: string
  subtitle: string
  rows: { label: string; revenue: number; costs: number; profit: number }[]
  inPeriod?: string
}) {
  const [metric, setMetric] = useState<ProfitabilityMetric>('profit')
  const data = useMemo<SeriesChartPoint[]>(
    () =>
      [...rows]
        .sort((a, b) => b[metric] - a[metric])
        .map((row) => ({ label: row.label, value: row[metric] })),
    [metric, rows],
  )
  const selected = METRICS[metric]

  return (
    <SectionCard title={title} subtitle={subtitle}>
      <ChartFilterBar
        select={{
          ariaLabel: 'Métrica del gráfico',
          value: selected.label,
          options: Object.values(METRICS).map((item) => item.label),
          onChange: (label) =>
            setMetric(
              (Object.entries(METRICS).find(([, item]) => item.label === label)?.[0] ??
                'profit') as ProfitabilityMetric,
            ),
          searchPlaceholder: 'Buscar métrica…',
        }}
      >
        {null}
      </ChartFilterBar>
      <SeriesChart
        data={data}
        series={[{ key: 'value', label: selected.label, color: selected.color }]}
        kind="grouped"
        formatValue={fmtMoney}
        formatAxis={(value) => fmtMoneyShort(value).replace('$ ', '')}
        emptyIcon="percent"
        emptyTitle={`Sin lotes ${inPeriod}`}
        emptyDescription="Aquí verás la comparativa de ingresos, costos y utilidad por lote."
      />
    </SectionCard>
  )
}
