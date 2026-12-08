import { useMemo } from 'react'
import { DonutChart } from '@/components/molecules/donut-chart'
import { SectionCard } from '@/components/molecules/section-card'
import { SeriesChart, type SeriesChartPoint } from '@/components/molecules/series-chart'
import { chartColor } from '@/lib/chartColors'
import { fmtMoney, todayISO, fmtMoneyCompact } from '@/features/finance/format'
import { EXPENSE_CATEGORY_LABEL, type Expense, type Payment } from '@/features/finance/moneyTypes'
import {
  filterByDateRange,
  inPeriodPhrase,
  monthsInRange,
  periodTitleSuffix,
  type ListPeriodKey,
} from '@/features/finance/summaryPeriod'

const EXPENSE_SERIES = [
  { key: 'gastos', label: 'Gastos registrados', color: chartColor(1) },
  { key: 'pagos', label: 'Pagos realizados', color: chartColor(0) },
]

type CategoryTotal = { total: number; count: number }

/** Expense-only figures, composed from the shared chart cards and chart primitives. */
export function ExpensesCharts({
  expenses,
  payments,
  period = 'month',
  custom,
  range = null,
}: {
  expenses: Expense[]
  payments: Payment[]
  period?: ListPeriodKey
  custom?: { from: string; to: string }
  range?: { start: string; end: string } | null
}) {
  const suffix = periodTitleSuffix(period, custom)
  const inPeriod = inPeriodPhrase(period, custom)
  const expenseIds = useMemo(() => new Set(expenses.map((expense) => expense.id)), [expenses])
  const visibleExpenses = useMemo(
    () => filterByDateRange(expenses, (expense) => expense.date, range),
    [expenses, range],
  )
  const visiblePayments = useMemo(
    () =>
      filterByDateRange(payments, (payment) => payment.date, range).filter(
        (payment) => payment.target === 'expense' && expenseIds.has(payment.targetId),
      ),
    [expenseIds, payments, range],
  )

  const monthBuckets = useMemo(
    () =>
      monthsInRange(
        range,
        [...visibleExpenses.map((e) => e.date), ...visiblePayments.map((p) => p.date)],
        todayISO(),
      ),
    [range, visibleExpenses, visiblePayments],
  )

  const monthlyData = useMemo<SeriesChartPoint[]>(() => {
    const rows = new Map(
      monthBuckets.map(({ key, label }) => [key, { label, gastos: 0, pagos: 0 }]),
    )
    for (const expense of visibleExpenses) {
      const row = rows.get(expense.date.slice(0, 7))
      if (row) row.gastos += expense.amount
    }
    for (const payment of visiblePayments) {
      const row = rows.get(payment.date.slice(0, 7))
      if (row) row.pagos += payment.amount
    }
    return [...rows.values()]
  }, [monthBuckets, visibleExpenses, visiblePayments])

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

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <SectionCard
        title={`Gastos y pagos ${suffix}`}
        subtitle={`Compara lo registrado con el dinero pagado ${inPeriod}.`}
      >
        <SeriesChart
          data={monthlyData}
          series={EXPENSE_SERIES}
          kind="grouped"
          formatValue={fmtMoney}
          formatAxis={(value) => fmtMoney(value).replace('$ ', '')}
          emptyIcon="receipt"
          emptyTitle={`Sin gastos ${inPeriod}`}
          emptyDescription="Aquí verás lo registrado frente a los pagos realizados en cada mes."
        />
      </SectionCard>

      <SectionCard
        title={`Gastos por categoría ${suffix}`}
        subtitle={`Participación, valor registrado y número de gastos ${inPeriod}.`}
      >
        <DonutChart
          size="large"
          total={fmtMoneyCompact(totalExpenses)}
          totalLabel="registrado"
          formatValue={fmtMoneyCompact}
          formatCenter={fmtMoneyCompact}
          emptyIcon="receipt"
          emptyTitle={`Sin gastos ${inPeriod}`}
          emptyDescription="Aquí verás la participación y el valor de gastos por categoría."
          slices={categories.map(([category, item], index) => ({
            name:
              EXPENSE_CATEGORY_LABEL[category as keyof typeof EXPENSE_CATEGORY_LABEL] ?? category,
            value: item.total,
            color: chartColor(index),
            detail: `${fmtMoneyCompact(item.total)} · ${item.count} gasto${item.count === 1 ? '' : 's'}`,
          }))}
        />
      </SectionCard>
    </div>
  )
}
