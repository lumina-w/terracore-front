import { SectionCard } from '@/components/molecules/section-card'
import { EmptyState } from '@/components/molecules/empty-state'
import { TableSkeleton } from '@/components/ui/skeleton'
import { colMinWidth } from '@/lib/tableWidths'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Icon } from '@/components/ui/icon'
import { useLoteCosts } from '@/hooks/useFinance'
import { CalcExplainer } from './CalcExplainer'
import { LocalFigureNotice } from './LocalFigureNotice'
import { explainAll } from './calculationGuide'
import { fmtMoney, fmtPct, productLabel } from './format'
import { CardNote, StateMessage, tdCls, thCls } from './ui'

export function LoteCostsTab() {
  const { loteCosts, loading, error, source, hasPending } = useLoteCosts()

  if (loading) return <TableSkeleton rows={5} label="Cargando rentabilidad por lote…" />
  if (error)
    return <StateMessage tone="error">No se pudo cargar la rentabilidad: {error}</StateMessage>

  return (
    <div className="space-y-4">
      <LocalFigureNotice source={source} hasPending={hasPending} />
      <SectionCard
        className="overflow-hidden"
        title="Rentabilidad por lote"
        subtitle="Ordenado por margen. El costo se recalcula cuando cambia el lote de producción."
      >
        <CardNote>
          El costo total suma los insumos que consumió el lote, la mano de obra y los demás gastos
          ligados a él en Gastos, y su costo extra. El ingreso son sus ventas registradas; mientras
          no tenga ventas, se usa el precio estimado del lote.
        </CardNote>
        <CalcExplainer
          items={explainAll(
            ['lote-ingreso', 'lote-costo', 'lote-margen', 'lote-sobrecosto'],
            'semilla',
          )}
          className="border-b border-border px-5 py-2"
        />
        {loteCosts.length === 0 ? (
          <EmptyState
            icon="percent"
            title="Sin lotes con costo calculado"
            description="Cuando registres lotes de producción, su costo aparecerá aquí."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={cn(thCls, colMinWidth('Lote'))}>Lote</th>
                  <th className={cn(thCls, colMinWidth('Producto'))}>Producto</th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Ingreso'))}>Ingreso</th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Costo insumos'))}>
                    Costo insumos
                  </th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Mano de obra'))}>
                    Mano de obra
                  </th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Otros costos'))}>
                    Otros costos
                  </th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Costo total'))}>
                    Costo total
                  </th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Costo unit.'))}>
                    Costo unit.
                  </th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Margen'))}>Margen</th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Margen %'))}>Margen %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-muted">
                {loteCosts.map((c) => (
                  <tr key={c.id} className="hover:bg-background transition-colors duration-[120ms]">
                    <td className={cn(tdCls, 'font-mono text-xs')}>
                      <div className="flex items-center gap-2">
                        {c.batchCode}
                        {c.isOverBudget && (
                          <span title="El costo total del lote supera su ingreso.">
                            <Badge tone="error" dot={false}>
                              <Icon name="alert-triangle" size={11} />
                              Sobrecosto
                            </Badge>
                          </span>
                        )}
                      </div>
                    </td>
                    <td className={tdCls}>{productLabel(c.productType)}</td>
                    <td className={cn(tdCls, 'text-right tabular-nums')}>{fmtMoney(c.revenue)}</td>
                    <td className={cn(tdCls, 'text-right tabular-nums')}>
                      {fmtMoney(c.suppliesCost)}
                    </td>
                    <td className={cn(tdCls, 'text-right tabular-nums')}>
                      {fmtMoney(c.laborCost)}
                    </td>
                    <td className={cn(tdCls, 'text-right tabular-nums')}>
                      {fmtMoney(c.otherCost)}
                    </td>
                    <td className={cn(tdCls, 'text-right tabular-nums')}>
                      {fmtMoney(c.totalCost)}
                    </td>
                    <td className={cn(tdCls, 'text-right tabular-nums')}>
                      {c.unitCost === null ? '-' : fmtMoney(c.unitCost)}
                    </td>
                    <td
                      className={cn(
                        tdCls,
                        'text-right tabular-nums font-semibold',
                        c.margin < 0 ? 'text-destructive-900' : 'text-success-foreground',
                      )}
                    >
                      {fmtMoney(c.margin)}
                    </td>
                    <td
                      className={cn(
                        tdCls,
                        'text-right tabular-nums font-semibold',
                        c.marginPct !== null && c.marginPct < 0
                          ? 'text-destructive-900'
                          : 'text-foreground',
                      )}
                    >
                      {fmtPct(c.marginPct)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  )
}
