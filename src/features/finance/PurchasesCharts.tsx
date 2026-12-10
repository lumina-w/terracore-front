import { useMemo } from 'react'
import { DonutChart } from '@/components/molecules/donut-chart'
import { SectionCard } from '@/components/molecules/section-card'
import { SeriesChart, type SeriesChartPoint } from '@/components/molecules/series-chart'
import { chartColor } from '@/lib/chartColors'
import { fmtMoney, todayISO, fmtMoneyCompact } from '@/features/finance/format'
import type { Payment } from '@/features/finance/moneyTypes'
import {
  filterByDateRange,
  inPeriodPhrase,
  monthsInRange,
  periodTitleSuffix,
  type ListPeriodKey,
} from '@/features/finance/summaryPeriod'
import type { Purchase } from '@/features/finance/types'

const PURCHASE_SERIES = [
  { key: 'compras', label: 'Compras registradas', color: chartColor(1) },
  { key: 'pagos', label: 'Pagos realizados', color: chartColor(0) },
]

type SupplierTotal = { total: number; count: number }

/** Purchase figures, composed from the shared chart cards and chart primitives. */
export function PurchasesCharts({
  purchases,
  payments,
  period = 'month',
  custom,
  range = null,
}: {
  purchases: Purchase[]
  payments: Payment[]
  period?: ListPeriodKey
  custom?: { from: string; to: string }
  range?: { start: string; end: string } | null
}) {
  const suffix = periodTitleSuffix(period, custom)
  const inPeriod = inPeriodPhrase(period, custom)
  const visiblePurchases = useMemo(
    () => filterByDateRange(purchases, (purchase) => purchase.date, range),
    [purchases, range],
  )
  const purchaseIds = useMemo(() => new Set(purchases.map((purchase) => purchase.id)), [purchases])
  const visiblePayments = useMemo(
    () =>
      filterByDateRange(payments, (payment) => payment.date, range).filter(
        (payment) => payment.target === 'purchase' && purchaseIds.has(payment.targetId),
      ),
    [payments, purchaseIds, range],
  )

  const monthBuckets = useMemo(
    () =>
      monthsInRange(
        range,
        [...visiblePurchases.map((p) => p.date), ...visiblePayments.map((p) => p.date)],
        todayISO(),
      ),
    [range, visiblePayments, visiblePurchases],
  )

  const monthlyData = useMemo<SeriesChartPoint[]>(() => {
    const rows = new Map(
      monthBuckets.map(({ key, label }) => [key, { label, compras: 0, pagos: 0 }]),
    )
    for (const purchase of visiblePurchases) {
      const row = rows.get(purchase.date.slice(0, 7))
      if (row) row.compras += purchase.totalAmount
    }
    for (const payment of visiblePayments) {
      const row = rows.get(payment.date.slice(0, 7))
      if (row) row.pagos += payment.amount
    }
    return [...rows.values()]
  }, [monthBuckets, visiblePayments, visiblePurchases])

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

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <SectionCard
        title={`Compras y pagos ${suffix}`}
        subtitle={`Compara lo comprado con el dinero pagado ${inPeriod}.`}
      >
        <SeriesChart
          data={monthlyData}
          series={PURCHASE_SERIES}
          kind="grouped"
          formatValue={fmtMoney}
          formatAxis={(value) => fmtMoney(value).replace('$ ', '')}
          emptyIcon="shopping-cart"
          emptyTitle={`Sin compras ${inPeriod}`}
          emptyDescription="Aquí verás lo comprado frente a los pagos realizados en cada mes."
        />
      </SectionCard>
      <SectionCard
        title={`Compras por proveedor ${suffix}`}
        subtitle={`Participación, valor comprado y número de compras ${inPeriod}.`}
      >
        <DonutChart
          size="large"
          total={fmtMoneyCompact(total)}
          totalLabel="comprado"
          formatValue={fmtMoneyCompact}
          formatCenter={fmtMoneyCompact}
          emptyIcon="shopping-cart"
          emptyTitle={`Sin compras ${inPeriod}`}
          emptyDescription="Aquí verás la participación y el valor comprado por proveedor."
          slices={suppliers.map(([name, supplier], index) => ({
            name,
            value: supplier.total,
            color: chartColor(index),
            detail: `${fmtMoneyCompact(supplier.total)} · ${supplier.count} compra${supplier.count === 1 ? '' : 's'}`,
          }))}
        />
      </SectionCard>
    </div>
  )
}
