import { useMemo } from 'react'
import { DonutChart } from '@/components/molecules/donut-chart'
import { SectionCard } from '@/components/molecules/section-card'
import { SeriesChart, type SeriesChartPoint } from '@/components/molecules/series-chart'
import { chartColor } from '@/lib/chartColors'
import { fmtMoney } from '@/features/finance/format'
import type { Payment } from '@/features/finance/moneyTypes'
import type { Purchase, Supplier } from '@/features/finance/types'

const SUPPLIER_SERIES = [
  { key: 'comprado', label: 'Comprado', color: chartColor(1) },
  { key: 'pagado', label: 'Pagado', color: chartColor(0) },
]

/** Supplier figures, composed from the shared chart cards and chart primitives. */
export function SuppliersCharts({
  suppliers,
  purchases,
  payments,
}: {
  suppliers: Supplier[]
  purchases: Purchase[]
  payments: Payment[]
}) {
  const activeCount = useMemo(() => suppliers.filter((s) => s.isActive).length, [suppliers])
  const inactiveCount = suppliers.length - activeCount

  const statusSlices = useMemo(() => {
    const slices = []
    if (activeCount > 0) {
      slices.push({
        name: 'Activos',
        value: activeCount,
        color: chartColor(0),
        detail: `${activeCount} proveedor(es)`,
      })
    }
    if (inactiveCount > 0) {
      slices.push({
        name: 'Inactivos',
        value: inactiveCount,
        color: chartColor(3),
        detail: `${inactiveCount} proveedor(es)`,
      })
    }
    return slices
  }, [activeCount, inactiveCount])

  const purchaseVolume = useMemo<SeriesChartPoint[]>(() => {
    const paidByPurchase = new Map<string, number>()
    for (const payment of payments) {
      if (payment.target !== 'purchase') continue
      paidByPurchase.set(
        payment.targetId,
        (paidByPurchase.get(payment.targetId) ?? 0) + payment.amount,
      )
    }

    const supplierNames = new Map(suppliers.map((s) => [s.id, s.name]))
    const totals = new Map<string, { label: string; comprado: number; pagado: number }>()
    for (const p of purchases) {
      if (p.status === 'cancelada') continue
      const key = p.supplier || p.supplierName || 'Otro'
      const label = supplierNames.get(p.supplier) ?? p.supplierName ?? 'Sin proveedor'
      const cur = totals.get(key) ?? { label, comprado: 0, pagado: 0 }
      cur.comprado += p.totalAmount
      cur.pagado += paidByPurchase.get(p.id) ?? 0
      totals.set(key, cur)
    }

    return [...totals.values()].sort((a, b) => b.comprado - a.comprado).slice(0, 6)
  }, [payments, purchases, suppliers])

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <SectionCard
        title="Estado de proveedores"
        subtitle="Proveedores activos disponibles para registrar nuevas compras."
      >
        <DonutChart
          size="large"
          total={String(suppliers.length)}
          totalLabel="proveedores"
          formatValue={(n) => `${n}`}
          emptyIcon="truck"
          emptyTitle="Sin proveedores registrados"
          emptyDescription="Aquí verás el estado de tus proveedores activos e inactivos."
          slices={statusSlices}
        />
      </SectionCard>
      <SectionCard
        title="Compras por proveedor"
        subtitle="Total comprado frente a pagos realizados en los principales proveedores."
      >
        <SeriesChart
          data={purchaseVolume}
          series={SUPPLIER_SERIES}
          kind="grouped"
          formatValue={fmtMoney}
          formatAxis={(value) => fmtMoney(value).replace('$ ', '')}
          emptyIcon="truck"
          emptyTitle="Sin compras registradas"
          emptyDescription="Aquí verás el total comprado frente a lo pagado por proveedor."
        />
      </SectionCard>
    </div>
  )
}
