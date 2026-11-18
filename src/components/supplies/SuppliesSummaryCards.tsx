import { fmtQty } from '@/lib/quantity'
import { supplyTypeItem } from '@/components/molecules/type-items'
import { Icon } from '@/components/ui/icon'
import {
  KpiCard,
  KpiCardSkeleton,
  KpiDistribution,
  KpiEmpty,
  KpiRowList,
} from '@/components/molecules/kpi-card'
import { SummaryCards } from '@/components/molecules/summary-cards'
import type { Insumo } from '@/features/insumos/types'
import { getStockLevel } from '@/features/insumos/stock'

const compactCOP = new Intl.NumberFormat('es-CO', { notation: 'compact', maximumFractionDigits: 1 })
const money = (n: number) => `$ ${compactCOP.format(n)}`

/** One supply type as a part of a distribution, with its own icon and colours. */
/** Totals per type, largest first. */
function perType(insumos: Insumo[], of: (r: Insumo) => number): [string, number][] {
  const acc: Record<string, number> = {}
  for (const r of insumos) acc[r.categoria] = (acc[r.categoria] ?? 0) + of(r)
  return Object.entries(acc).sort((a, b) => b[1] - a[1])
}

export interface SuppliesSummaryCardsProps {
  insumos: Insumo[]
  loading: boolean
}

/** The summary strip of Insumos, on the shared summary cards. */
export function SuppliesSummaryCards({ insumos, loading }: SuppliesSummaryCardsProps) {
  const rows = insumos.map((r) => ({ ...r, _stock: getStockLevel(r.cantidad, r.minimo) }))
  const okItems = rows.filter((r) => r._stock === 'Suficiente')
  const bajoItems = rows.filter((r) => r._stock === 'Bajo')
  const critItems = rows.filter((r) => r._stock === 'Crítico')
  const valueOf = (r: Insumo) => r.cantidad * (r.unit_cost ?? 0)
  const inventoryValue = insumos.reduce((sum, r) => sum + valueOf(r), 0)
  const withoutCost = insumos.filter((r) => !r.unit_cost).length

  return (
    <SummaryCards
      tiles={[
        { value: loading ? '…' : insumos.length, label: 'Ítems' },
        { value: loading ? '…' : critItems.length, label: 'Stock crítico', tone: 'error' },
        { value: loading ? '…' : bajoItems.length, label: 'Stock bajo', tone: 'accent' },
      ]}
    >
      {(open) =>
        loading ? (
          <>
            <KpiCardSkeleton />
            <KpiCardSkeleton />
            <KpiCardSkeleton />
            <KpiCardSkeleton />
          </>
        ) : (
          <>
            <KpiCard
              label="Ítems en inventario"
              icon={<Icon name="package" size={20} />}
              value={insumos.length}
              sub={`ítems · ${okItems.length} con stock suficiente`}
            >
              <KpiDistribution
                label="Ítems por tipo"
                open={open}
                empty={<KpiEmpty>Sin insumos</KpiEmpty>}
                note="Todos los insumos de la lista, por tipo."
                items={perType(insumos, () => 1).map(([t, n]) => supplyTypeItem(t, n, n))}
              />
            </KpiCard>

            <KpiCard
              status={{ kind: 'alert', count: critItems.length }}
              label="Stock crítico"
              icon={<Icon name="triangle-alert" size={20} />}
              value={critItems.length}
              sub="por debajo del mínimo"
            >
              <KpiRowList
                open={open}
                empty={<KpiEmpty>Sin insumos críticos</KpiEmpty>}
                note="Cantidad menor que el mínimo definido en el insumo."
                rows={critItems.map((r) => ({
                  key: r._uuid,
                  label: r.nombre,
                  detail: `${fmtQty(r.cantidad)} / ${fmtQty(r.minimo)} ${r.unidad}`,
                }))}
              />
            </KpiCard>

            <KpiCard
              status={{ kind: 'warn', count: bajoItems.length }}
              label="Stock bajo"
              icon={<Icon name="package-minus" size={20} />}
              value={bajoItems.length}
              sub="cerca del mínimo"
            >
              <KpiRowList
                open={open}
                empty={<KpiEmpty>Sin insumos en stock bajo</KpiEmpty>}
                note="En el mínimo o hasta 1,5 veces por encima de él."
                rows={bajoItems.map((r) => ({
                  key: r._uuid,
                  label: r.nombre,
                  detail: `${fmtQty(r.cantidad)} / ${fmtQty(r.minimo)} ${r.unidad}`,
                }))}
              />
            </KpiCard>

            <KpiCard
              tone="success"
              label="Valor del inventario"
              icon={<Icon name="circle-dollar-sign" size={20} />}
              value={money(inventoryValue)}
              sub={`en bodega · ${withoutCost} sin costo unitario`}
            >
              <KpiDistribution
                label="Valor por tipo"
                open={open}
                empty={<KpiEmpty>Sin insumos con costo unitario</KpiEmpty>}
                note="Cantidad en stock por costo unitario; un insumo sin costo no suma."
                items={perType(insumos, valueOf).map(([t, v]) => supplyTypeItem(t, money(v), v))}
              />
            </KpiCard>
          </>
        )
      }
    </SummaryCards>
  )
}
