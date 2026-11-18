import { DataHead, DataRow, DataTable, StaticTh, TD } from '@/components/shared/DataTable'
import { Badge } from '@/components/ui/badge'
import { Swatch } from '@/components/ui/swatch'
import { productionTypeColor } from '@/components/ui/production-icons'
import { productTypeFromLabel } from '@/features/produccion/produccionService'
import { fmtQty } from '@/lib/quantity'
import { cn } from '@/lib/utils'

export interface MonthComparisonRow {
  producto: string
  unidad: string
  actual: number
  anterior: number
  /** Percentage change from `anterior` to `actual`. */
  delta: number
}

/** "Comparación con el mes anterior": what each product yielded this month and the last. */
export function MonthComparisonTable({
  rows,
  current,
  previous,
}: {
  rows: MonthComparisonRow[]
  /** Month names, "noviembre" and "octubre". */
  current: string
  previous: string
}) {
  return (
    <DataTable isEmpty={rows.length === 0}>
      <DataHead>
        <StaticTh label="Producto" />
        <StaticTh label={previous} align="right" />
        <StaticTh label={current} align="right" />
        <StaticTh label="Variación vs. mes anterior" align="right" />
      </DataHead>
      <tbody>
        {rows.map((r) => {
          const none = r.anterior === 0 && r.actual === 0
          const rounded = none ? 0 : Math.round(r.delta)
          return (
            <DataRow key={`${r.producto}-${r.unidad}`}>
              <td className={cn(TD, 'font-medium')}>
                <span className="inline-flex items-center gap-2">
                  <Swatch color={productionTypeColor(productTypeFromLabel(r.producto))} />
                  {r.producto}
                </span>
              </td>
              <td className={cn(TD, 'text-right tabular-nums text-muted-foreground')}>
                {fmtQty(r.anterior)} {r.unidad}
              </td>
              <td className={cn(TD, 'text-right tabular-nums')}>
                {fmtQty(r.actual)} {r.unidad}
              </td>
              <td className={cn(TD, 'text-right tabular-nums')}>
                <Badge
                  dot={false}
                  tone={rounded === 0 ? 'neutral' : rounded > 0 ? 'success' : 'error'}
                >
                  {`${rounded > 0 ? '+' : ''}${rounded}%`}
                </Badge>
              </td>
            </DataRow>
          )
        })}
      </tbody>
    </DataTable>
  )
}
