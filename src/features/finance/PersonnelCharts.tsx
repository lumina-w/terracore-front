import { useMemo, useState } from 'react'
import {
  PRODUCTION_PERIODS,
  lastMonths,
  type ProductionPeriod,
} from '@/components/dashboard/productionSeries'
import { ChartFilterBar } from '@/components/molecules/chart-filter-bar'
import { DonutChart } from '@/components/molecules/donut-chart'
import { EmptyState } from '@/components/molecules/empty-state'
import { SectionCard } from '@/components/molecules/section-card'
import { SeriesChart, type SeriesChartPoint } from '@/components/molecules/series-chart'
import { chartColor } from '@/lib/chartColors'
import { fmtMoney, fmtNumber, todayISO } from './format'
import { PERSONNEL_CATEGORIES, type Expense, type WorkLog, type Worker } from './moneyTypes'

type WorkerCost = { total: number; count: number }

/** Labour figures, composed from the shared chart cards and chart primitives. */
export function PersonnelCharts({
  workers,
  workLogs,
  expenses,
}: {
  workers: Worker[]
  workLogs: WorkLog[]
  expenses: Expense[]
}) {
  const [period, setPeriod] = useState<ProductionPeriod>('6')
  const months = PRODUCTION_PERIODS.find((item) => item.value === period)?.months ?? 6
  const workerName = useMemo(
    () => new Map(workers.map((worker) => [worker.id, worker.name])),
    [workers],
  )

  const range = useMemo(() => lastMonths(todayISO(), months), [months])
  const monthKeys = useMemo(() => new Set(range.map((month) => month.key)), [range])
  const visibleLogs = useMemo(
    () => workLogs.filter((log) => monthKeys.has(log.date.slice(0, 7))),
    [monthKeys, workLogs],
  )
  const visibleExpenses = useMemo(
    () =>
      expenses.filter(
        (expense) =>
          PERSONNEL_CATEGORIES.includes(expense.category) &&
          monthKeys.has(expense.date.slice(0, 7)),
      ),
    [expenses, monthKeys],
  )

  const hours = useMemo(() => {
    const totals = new Map<string, number>()
    for (const log of visibleLogs) totals.set(log.worker, (totals.get(log.worker) ?? 0) + log.hours)
    return totals
  }, [visibleLogs])
  const hourWorkers = useMemo(
    () =>
      [...hours.entries()]
        .sort(([, a], [, b]) => b - a)
        .map(([id], index) => ({
          key: `worker${index}`,
          id,
          label: workerName.get(id) ?? 'Sin trabajador',
          color: chartColor(index),
        })),
    [hours, workerName],
  )
  const hoursData = useMemo<SeriesChartPoint[]>(() => {
    const rows = new Map<string, SeriesChartPoint>()
    for (const { key, label } of range) {
      rows.set(key, { label, ...Object.fromEntries(hourWorkers.map((worker) => [worker.key, 0])) })
    }
    const keys = new Map(hourWorkers.map((worker) => [worker.id, worker.key]))
    for (const log of visibleLogs) {
      const row = rows.get(log.date.slice(0, 7))
      const key = keys.get(log.worker)
      if (row && key) row[key] = Number(row[key]) + log.hours
    }
    return [...rows.values()]
  }, [hourWorkers, range, visibleLogs])

  const costs = useMemo(() => {
    const totals = new Map<string, WorkerCost>()
    for (const expense of visibleExpenses) {
      const worker = expense.worker ?? 'unassigned'
      const current = totals.get(worker) ?? { total: 0, count: 0 }
      current.total += expense.amount
      current.count += 1
      totals.set(worker, current)
    }
    return [...totals.entries()].sort(([, a], [, b]) => b.total - a.total)
  }, [visibleExpenses])
  const totalHours = visibleLogs.reduce((total, log) => total + log.hours, 0)
  const totalCosts = visibleExpenses.reduce((total, expense) => total + expense.amount, 0)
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
        title={`Horas trabajadas últimos ${period} meses`}
        subtitle="Distribución mensual de las horas registradas por trabajador."
      >
        <ChartFilterBar select={periodFilter}>{null}</ChartFilterBar>
        {hourWorkers.length ? (
          <SeriesChart
            data={hoursData}
            series={hourWorkers}
            formatValue={(value) => `${fmtNumber(value)} h`}
            formatAxis={(value) => `${fmtNumber(value)} h`}
            totalLabel="Horas totales"
          />
        ) : (
          <EmptyState
            icon="clock"
            title="Sin horas en el período"
            description="Aquí verás las horas registradas por trabajador."
            className="flex-1 justify-center"
          />
        )}
      </SectionCard>

      <SectionCard
        title={`Gastos de personal últimos ${period} meses`}
        subtitle="Participación, valor y número de gastos por trabajador."
      >
        <ChartFilterBar select={periodFilter}>{null}</ChartFilterBar>
        {costs.length ? (
          <DonutChart
            total={fmtMoney(totalCosts)}
            totalLabel="registrado"
            formatValue={fmtMoney}
            slices={costs.map(([worker, item], index) => {
              const worked = worker === 'unassigned' ? 0 : (hours.get(worker) ?? 0)
              return {
                name:
                  worker === 'unassigned'
                    ? 'Sin trabajador'
                    : (workerName.get(worker) ?? 'Sin trabajador'),
                value: item.total,
                color: chartColor(index),
                detail: `${fmtMoney(item.total)} · ${item.count} gasto${item.count === 1 ? '' : 's'}${worked ? ` · ${fmtNumber(worked)} h` : ''}`,
              }
            })}
          />
        ) : (
          <EmptyState
            icon="hard-hat"
            title="Sin gastos de personal en el período"
            description="Aquí verás los pagos de salarios, jornales y contratistas por trabajador."
            className="flex-1 justify-center"
          />
        )}
        <div className="sr-only">Horas registradas: {fmtNumber(totalHours)}.</div>
      </SectionCard>
    </div>
  )
}
