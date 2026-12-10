import { useMemo } from 'react'
import { DonutChart } from '@/components/molecules/donut-chart'
import { SectionCard } from '@/components/molecules/section-card'
import { SeriesChart, type SeriesChartPoint } from '@/components/molecules/series-chart'
import { chartColor } from '@/lib/chartColors'
import { fmtNumber, todayISO, fmtMoneyCompact } from '@/features/finance/format'
import {
  PERSONNEL_CATEGORIES,
  type Expense,
  type WorkLog,
  type Worker,
} from '@/features/finance/moneyTypes'
import {
  filterByDateRange,
  inPeriodPhrase,
  monthsInRange,
  periodTitleSuffix,
  type ListPeriodKey,
} from '@/features/finance/summaryPeriod'

type WorkerCost = { total: number; count: number }

/** Labour figures, composed from the shared chart cards and chart primitives. */
export function PersonnelCharts({
  workers,
  workLogs,
  expenses,
  period = 'month',
  custom,
  range = null,
}: {
  workers: Worker[]
  workLogs: WorkLog[]
  expenses: Expense[]
  period?: ListPeriodKey
  custom?: { from: string; to: string }
  range?: { start: string; end: string } | null
}) {
  const suffix = periodTitleSuffix(period, custom)
  const inPeriod = inPeriodPhrase(period, custom)
  const workerName = useMemo(
    () => new Map(workers.map((worker) => [worker.id, worker.name])),
    [workers],
  )

  const visibleLogs = useMemo(
    () => filterByDateRange(workLogs, (log) => log.date, range),
    [range, workLogs],
  )
  const visibleExpenses = useMemo(
    () =>
      filterByDateRange(expenses, (expense) => expense.date, range).filter((expense) =>
        PERSONNEL_CATEGORIES.includes(expense.category),
      ),
    [expenses, range],
  )

  const monthBuckets = useMemo(
    () =>
      monthsInRange(
        range,
        [...visibleLogs.map((l) => l.date), ...visibleExpenses.map((e) => e.date)],
        todayISO(),
      ),
    [range, visibleExpenses, visibleLogs],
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
    for (const { key, label } of monthBuckets) {
      rows.set(key, { label, ...Object.fromEntries(hourWorkers.map((worker) => [worker.key, 0])) })
    }
    const keys = new Map(hourWorkers.map((worker) => [worker.id, worker.key]))
    for (const log of visibleLogs) {
      const row = rows.get(log.date.slice(0, 7))
      const key = keys.get(log.worker)
      if (row && key) row[key] = Number(row[key]) + log.hours
    }
    return [...rows.values()]
  }, [hourWorkers, monthBuckets, visibleLogs])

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

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <SectionCard
        title={`Horas trabajadas ${suffix}`}
        subtitle={`Distribución mensual de las horas registradas por trabajador ${inPeriod}.`}
      >
        <SeriesChart
          data={hoursData}
          series={hourWorkers}
          formatValue={(value) => `${fmtNumber(value)} h`}
          formatAxis={(value) => `${fmtNumber(value)} h`}
          totalLabel="Horas totales"
          emptyIcon="clock"
          emptyTitle={`Sin horas ${inPeriod}`}
          emptyDescription="Aquí verás las horas registradas por trabajador."
        />
      </SectionCard>

      <SectionCard
        title={`Gastos de personal ${suffix}`}
        subtitle={`Participación, valor y número de gastos por trabajador ${inPeriod}.`}
      >
        <DonutChart
          size="large"
          total={fmtMoneyCompact(totalCosts)}
          totalLabel="registrado"
          formatValue={fmtMoneyCompact}
          formatCenter={fmtMoneyCompact}
          emptyIcon="hard-hat"
          emptyTitle={`Sin gastos de personal ${inPeriod}`}
          emptyDescription="Aquí verás los pagos de salarios, jornales y contratistas por trabajador."
          slices={costs.map(([worker, item], index) => {
            const worked = worker === 'unassigned' ? 0 : (hours.get(worker) ?? 0)
            return {
              name:
                worker === 'unassigned'
                  ? 'Sin trabajador'
                  : (workerName.get(worker) ?? 'Sin trabajador'),
              value: item.total,
              color: chartColor(index),
              detail: `${fmtMoneyCompact(item.total)} · ${item.count} gasto${item.count === 1 ? '' : 's'}${worked ? ` · ${fmtNumber(worked)} h` : ''}`,
            }
          })}
        />
        <div className="sr-only">Horas registradas: {fmtNumber(totalHours)}.</div>
      </SectionCard>
    </div>
  )
}
