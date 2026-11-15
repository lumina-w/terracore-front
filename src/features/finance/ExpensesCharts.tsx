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
import { EXPENSE_CATEGORY_LABEL, type Expense, type Payment } from './moneyTypes'

const EXPENSE_SERIES = [
  { key: 'gastos', label: 'Gastos registrados', color: chartColor(1) },
  { key: 'pagos', label: 'Pagos realizados', color: chartColor(0) },
]

type CategoryTotal = { total: number; count: number }

/** Expense-only figures, composed from the shared chart cards and chart primitives. */
export function ExpensesCharts({
  expenses,
  payments,
}: {
  expenses: Expense[]
  payments: Payment[]
}) {
  const [period, setPeriod] = useState<ProductionPeriod>('6')
  const months = PRODUCTION_PERIODS.find((item) => item.value === period)?.months ?? 6
  const expenseIds = useMemo(() => new Set(expenses.map((expense) => expense.id)), [expenses])
  const periodMonths = useMemo(
    () => new Set(lastMonths(todayISO(), months).map((month) => month.key)),
    [months],
  )
  const visibleExpenses = useMemo(
    () => expenses.filter((expense) => periodMonths.has(expense.date.slice(0, 7))),
    [expenses, periodMonths],
  )

  const monthlyData = useMemo<SeriesChartPoint[]>(() => {
    const rows = new Map(
      lastMonths(todayISO(), months).map(({ key, label }) => [key, { label, gastos: 0, pagos: 0 }]),
    )
    for (const expense of visibleExpenses) {
      const row = rows.get(expense.date.slice(0, 7))
      if (row) row.gastos += expense.amount
    }
    for (const payment of payments) {
      if (payment.target !== 'expense' || !expenseIds.has(payment.targetId)) continue
      const row = rows.get(payment.date.slice(0, 7))
      if (row) row.pagos += payment.amount
    }
    return [...rows.values()]
  }, [expenseIds, months, payments, visibleExpenses])

  const categories = useMemo(() => {
    const totals = new Map<string, CategoryTotal>()
    for (const expense of visibleExpenses) {
      const current = totals.get(expense.category) ?? { total: 0, count: 0 }
      current.total += expense.amount
      current.count += 1
      totals.set(expense.category, current)
    }
    return [...totals.entries()].sort(([, a], [, b]) => b.total - a.total)
  }, [visibleExpenses])

  const totalExpenses = visibleExpenses.reduce((total, expense) => total + expense.amount, 0)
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
        title={`Gastos y pagos últimos ${period} meses`}
        subtitle="Compara lo registrado con el dinero pagado en cada mes."
      >
        <ChartFilterBar select={periodFilter}>{null}</ChartFilterBar>
        <SeriesChart
          data={monthlyData}
          series={EXPENSE_SERIES}
          kind="grouped"
          formatValue={fmtMoney}
          formatAxis={(value) => fmtMoney(value).replace('$ ', '')}
          emptyIcon="receipt"
          emptyTitle="Sin gastos en el período"
          emptyDescription="Aquí verás lo registrado frente a los pagos realizados en cada mes."
        />
      </SectionCard>

      <SectionCard
        title="Gastos por categoría"
        subtitle="Participación, valor registrado y número de gastos por categoría."
      >
        <ChartFilterBar select={periodFilter}>{null}</ChartFilterBar>
        <DonutChart
          total={fmtMoney(totalExpenses)}
          totalLabel="registrado"
          formatValue={fmtMoney}
          emptyIcon="receipt"
          emptyTitle="Sin gastos en el período"
          emptyDescription="Aquí verás la participación y el valor de gastos por categoría."
          slices={categories.map(([category, item], index) => ({
            name:
              EXPENSE_CATEGORY_LABEL[category as keyof typeof EXPENSE_CATEGORY_LABEL] ?? category,
            value: item.total,
            color: chartColor(index),
            detail: `${fmtMoney(item.total)} · ${item.count} gasto${item.count === 1 ? '' : 's'}`,
          }))}
        />
      </SectionCard>
    </div>
  )
}
