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
import { fmtMoney, fmtNumber, todayISO } from './format'
import type { Payment, Sale } from './moneyTypes'

const SALES_SERIES = [
  { key: 'ventas', label: 'Ventas registradas', color: chartColor(0) },
  { key: 'cobros', label: 'Cobros recibidos', color: chartColor(1) },
]

type ProductTotal = {
  total: number
  count: number
  quantities: Map<string, number>
}

function quantityDetail(quantities: Map<string, number>) {
  return [...quantities.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([unit, quantity]) => `${fmtNumber(quantity)}${unit ? ` ${unit}` : ''}`)
    .join(' · ')
}

/** Sales-only figures, composed exclusively from the shared chart cards and chart primitives. */
export function SalesCharts({ sales, payments }: { sales: Sale[]; payments: Payment[] }) {
  const [period, setPeriod] = useState<ProductionPeriod>('6')
  const months = PRODUCTION_PERIODS.find((item) => item.value === period)?.months ?? 6
  const salesIds = useMemo(() => new Set(sales.map((sale) => sale.id)), [sales])
  const periodMonths = useMemo(
    () => new Set(lastMonths(todayISO(), months).map((month) => month.key)),
    [months],
  )
  const visibleSales = useMemo(
    () => sales.filter((sale) => periodMonths.has(sale.date.slice(0, 7))),
    [periodMonths, sales],
  )

  const monthlyData = useMemo<SeriesChartPoint[]>(() => {
    const rows = new Map(
      lastMonths(todayISO(), months).map(({ key, label }) => [
        key,
        { label, ventas: 0, cobros: 0 },
      ]),
    )
    for (const sale of visibleSales) {
      const row = rows.get(sale.date.slice(0, 7))
      if (row) row.ventas += sale.total
    }
    for (const payment of payments) {
      if (payment.target !== 'sale' || !salesIds.has(payment.targetId)) continue
      const row = rows.get(payment.date.slice(0, 7))
      if (row) row.cobros += payment.amount
    }
    return [...rows.values()]
  }, [months, payments, salesIds, visibleSales])

  const products = useMemo(() => {
    const totals = new Map<string, ProductTotal>()
    for (const sale of visibleSales) {
      const name = sale.product.trim() || 'Sin producto'
      const current = totals.get(name) ?? { total: 0, count: 0, quantities: new Map() }
      current.total += sale.total
      current.count += 1
      current.quantities.set(sale.unit, (current.quantities.get(sale.unit) ?? 0) + sale.quantity)
      totals.set(name, current)
    }
    return [...totals.entries()].sort(([, a], [, b]) => b.total - a.total)
  }, [visibleSales])

  const totalSold = visibleSales.reduce((total, sale) => total + sale.total, 0)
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
        title={`Ventas y cobros últimos ${period} meses`}
        subtitle="Compara lo vendido con el dinero recibido en cada mes."
      >
        <ChartFilterBar select={periodFilter}>{null}</ChartFilterBar>
        <SeriesChart
          data={monthlyData}
          series={SALES_SERIES}
          kind="grouped"
          formatValue={fmtMoney}
          formatAxis={(value) => fmtMoney(value).replace('$ ', '')}
          emptyIcon="hand-coins"
          emptyTitle="Sin ventas en el período"
          emptyDescription="Aquí verás lo vendido frente a los cobros recibidos en cada mes."
        />
      </SectionCard>

      <SectionCard
        title="Ventas por producto"
        subtitle="Participación, valor vendido y cantidad registrada por producto."
      >
        <ChartFilterBar select={periodFilter}>{null}</ChartFilterBar>
        <DonutChart
          total={fmtMoney(totalSold)}
          totalLabel="vendido"
          formatValue={fmtMoney}
          emptyIcon="hand-coins"
          emptyTitle="Sin ventas en el período"
          emptyDescription="Aquí verás la participación, valor y cantidad vendida por producto."
          slices={products.map(([name, product], index) => ({
            name,
            value: product.total,
            color: chartColor(index),
            detail: `${fmtMoney(product.total)} · ${product.count} venta${product.count === 1 ? '' : 's'} · ${quantityDetail(product.quantities)}`,
          }))}
        />
      </SectionCard>
    </div>
  )
}
