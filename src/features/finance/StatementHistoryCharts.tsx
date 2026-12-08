import { useMemo, useState } from 'react'
import { PRODUCTION_PERIODS, type ProductionPeriod } from '@/components/dashboard/productionSeries'
import { ChartFilterBar } from '@/components/molecules/chart-filter-bar'
import { DonutChart } from '@/components/molecules/donut-chart'
import { EmptyState } from '@/components/molecules/empty-state'
import { SectionCard } from '@/components/molecules/section-card'
import { SeriesChart, type SeriesChartPoint } from '@/components/molecules/series-chart'
import { chartColor } from '@/lib/chartColors'
import { fmtMoney, fmtMoneyShort, fmtPeriod, fmtMoneyCompact } from '@/features/finance/format'
import type { Statement } from '@/features/finance/types'

const RESULT_SERIES = [
  { key: 'ingresos', label: 'Ingresos', color: chartColor(0) },
  { key: 'gastos', label: 'Gastos', color: chartColor(1) },
  { key: 'resultado', label: 'Utilidad neta', color: chartColor(2) },
]

function monthLabel(date: string) {
  return new Intl.DateTimeFormat('es-CO', { month: 'short', year: '2-digit' })
    .format(new Date(`${date}T12:00:00`))
    .replace('.', '')
}

/** Closed-period figures, composed from the shared chart cards and primitives. */
export function StatementHistoryCharts({
  statements,
  selected,
  onSelectStatement,
}: {
  statements: Statement[]
  selected: Statement
  onSelectStatement: (id: string) => void
}) {
  const [period, setPeriod] = useState<ProductionPeriod>('6')
  const months = PRODUCTION_PERIODS.find((item) => item.value === period)?.months ?? 6
  const data = useMemo<SeriesChartPoint[]>(
    () =>
      [...statements]
        .sort((a, b) => a.periodStart.localeCompare(b.periodStart))
        .map((statement) => ({
          label: monthLabel(statement.periodEnd),
          title: fmtPeriod(statement.periodStart, statement.periodEnd),
          ingresos: statement.revenueTotal,
          gastos: statement.expensesTotal,
          resultado: statement.netProfit,
        })),
    [statements],
  )

  const visibleData = data.slice(-months)
  const expenseSlices = useMemo(() => {
    const rows = [
      ['Animales', selected.animalExpenses],
      ['Insumos consumidos', selected.supplyExpenses],
      ['Salud animal', selected.healthExpenses],
      ['Cultivos', selected.cropExpenses],
      ['Producción', selected.productionCosts],
      ['Herramientas', selected.toolExpenses],
      ['Pérdidas', selected.lossTotal],
    ] as const
    const slices = rows
      .map(([name, value]) => ({ name, value: value ?? 0 }))
      .filter((item) => item.value > 0)
    const detailed = slices.reduce((total, item) => total + item.value, 0)
    const other = Math.max(0, selected.expensesTotal - detailed)
    return other ? [...slices, { name: 'Otros gastos', value: other }] : slices
  }, [selected])
  const trendFilter = {
    ariaLabel: 'Periodo del gráfico',
    value: PRODUCTION_PERIODS.find((item) => item.value === period)?.label ?? '',
    options: PRODUCTION_PERIODS.map((item) => item.label),
    onChange: (label: string) =>
      setPeriod(PRODUCTION_PERIODS.find((item) => item.label === label)?.value ?? '6'),
    searchPlaceholder: 'Buscar período…',
  }
  const statementFilter = {
    ariaLabel: 'Período seleccionado',
    value: selected.id,
    options: statements.map((statement) => ({
      value: statement.id,
      label: fmtPeriod(statement.periodStart, statement.periodEnd),
    })),
    onChange: onSelectStatement,
    searchPlaceholder: 'Buscar período…',
  }

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <SectionCard
        title="Evolución de resultados"
        subtitle="Ingresos, gastos y utilidad neta de los períodos registrados."
      >
        <ChartFilterBar select={trendFilter}>{null}</ChartFilterBar>
        <SeriesChart
          data={visibleData}
          series={RESULT_SERIES}
          kind="grouped"
          formatValue={fmtMoney}
          formatAxis={(value) => fmtMoneyShort(value).replace('$ ', '')}
        />
      </SectionCard>

      <SectionCard
        title="Composición de gastos del período"
        subtitle={fmtPeriod(selected.periodStart, selected.periodEnd)}
      >
        <ChartFilterBar select={statementFilter}>{null}</ChartFilterBar>
        {expenseSlices.length ? (
          <DonutChart
            size="large"
            total={fmtMoneyCompact(selected.expensesTotal)}
            totalLabel="gastos"
            formatValue={fmtMoneyCompact}
            formatCenter={fmtMoneyCompact}
            slices={expenseSlices.map((item, index) => ({
              ...item,
              color: chartColor(index),
              detail: fmtMoneyCompact(item.value),
            }))}
          />
        ) : (
          <EmptyState
            icon="receipt"
            title="Sin gastos en el período"
            description="Aquí verás cómo se distribuyen los gastos del período seleccionado."
            className="flex-1 justify-center"
          />
        )}
      </SectionCard>
    </div>
  )
}
