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
import type { Payment } from './moneyTypes'
import type { Purchase } from './types'

const PURCHASE_SERIES = [
  { key: 'compras', label: 'Compras registradas', color: chartColor(1) },
  { key: 'pagos', label: 'Pagos realizados', color: chartColor(0) },
]

type SupplierTotal = { total: number; count: number }

/** Purchase figures, composed from the shared chart cards and chart primitives. */
export function PurchasesCharts({
  purchases,
  payments,
}: {
  purchases: Purchase[]
  payments: Payment[]
}) {
  const [period, setPeriod] = useState<ProductionPeriod>('6')
  const months = PRODUCTION_PERIODS.find((item) => item.value === period)?.months ?? 6
  const periodMonths = useMemo(
    () => new Set(lastMonths(todayISO(), months).map((month) => month.key)),
    [months],
  )
  const visiblePurchases = useMemo(
    () => purchases.filter((purchase) => periodMonths.has(purchase.date.slice(0, 7))),
    [periodMonths, purchases],
  )
  const purchaseIds = useMemo(() => new Set(purchases.map((purchase) => purchase.id)), [purchases])

  const monthlyData = useMemo<SeriesChartPoint[]>(() => {
    const rows = new Map(
      lastMonths(todayISO(), months).map(({ key, label }) => [
        key,
        { label, compras: 0, pagos: 0 },
      ]),
    )
    for (const purchase of visiblePurchases) {
      const row = rows.get(purchase.date.slice(0, 7))
      if (row) row.compras += purchase.totalAmount
    }
    for (const payment of payments) {
      if (payment.target !== 'purchase' || !purchaseIds.has(payment.targetId)) continue
      const row = rows.get(payment.date.slice(0, 7))
      if (row) row.pagos += payment.amount
    }
    return [...rows.values()]
  }, [months, payments, purchaseIds, visiblePurchases])

  const suppliers = useMemo(() => {
    const totals = new Map<string, SupplierTotal>()
    for (const purchase of visiblePurchases) {
      const name = purchase.supplierName || 'Sin proveedor'
      const current = totals.get(name) ?? { total: 0, count: 0 }
      current.total += purchase.totalAmount
      current.count += 1
      totals.set(name, current)
    }
    return [...totals.entries()].sort(([, a], [, b]) => b.total - a.total)
  }, [visiblePurchases])
  const total = visiblePurchases.reduce((sum, purchase) => sum + purchase.totalAmount, 0)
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
        title={`Compras y pagos últimos ${period} meses`}
        subtitle="Compara lo comprado con el dinero pagado en cada mes."
      >
        <ChartFilterBar select={periodFilter}>{null}</ChartFilterBar>
        <SeriesChart
          data={monthlyData}
          series={PURCHASE_SERIES}
          kind="grouped"
          formatValue={fmtMoney}
          formatAxis={(value) => fmtMoney(value).replace('$ ', '')}
          emptyIcon="shopping-cart"
          emptyTitle="Sin compras en el período"
          emptyDescription="Aquí verás lo comprado frente a los pagos realizados en cada mes."
        />
      </SectionCard>
      <SectionCard
        title="Compras por proveedor"
        subtitle="Participación, valor comprado y número de compras por proveedor."
      >
        <ChartFilterBar select={periodFilter}>{null}</ChartFilterBar>
        <DonutChart
          total={fmtMoney(total)}
          totalLabel="comprado"
          formatValue={fmtMoney}
          emptyIcon="shopping-cart"
          emptyTitle="Sin compras en el período"
          emptyDescription="Aquí verás la participación y el valor comprado por proveedor."
          slices={suppliers.map(([name, supplier], index) => ({
            name,
            value: supplier.total,
            color: chartColor(index),
            detail: `${fmtMoney(supplier.total)} · ${supplier.count} compra${supplier.count === 1 ? '' : 's'}`,
          }))}
        />
      </SectionCard>
    </div>
  )
}
