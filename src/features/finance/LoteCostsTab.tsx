import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { useLoteCosts } from '@/hooks/useFinance'
import { fmtMoney, fmtPct, productLabel } from './format'
import { CardNote, EmptyState, SectionCard, StateMessage, tdCls, thCls } from './ui'

export function LoteCostsTab() {
  const { loteCosts, loading, error } = useLoteCosts()

  if (loading) return <StateMessage>Cargando rentabilidad por lote…</StateMessage>
  if (error)
    return <StateMessage tone="error">No se pudo cargar la rentabilidad: {error}</StateMessage>

  return (
    <SectionCard
      title="Rentabilidad por lote"
      subtitle="Ordenado por margen. El costo se recalcula cuando cambia el lote de producción."
    >
      {/* The backend leaves labor_cost and health_cost at 0: there is no hourly
          rate and no link between a vaccine and a batch yet. Every cost figure
          on this table is therefore supplies only, and it has to say so. */}
      <CardNote>
        El costo total, el margen y el sobrecosto se calculan solo con los insumos del lote. La mano
        de obra y la salud animal están en desarrollo y todavía no se suman.
      </CardNote>
      {loteCosts.length === 0 ? (
        <EmptyState icon="percent" message="Todavía no hay lotes con costo calculado." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={thCls}>Lote</th>
                <th className={thCls}>Producto</th>
                <th className={cn(thCls, 'text-right')}>Ingreso</th>
                <th className={cn(thCls, 'text-right')}>Costo insumos</th>
                <th className={cn(thCls, 'text-right')}>Costo total (solo insumos)</th>
                <th className={cn(thCls, 'text-right')}>Margen</th>
                <th className={cn(thCls, 'text-right')}>Margen %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loteCosts.map((c) => (
                <tr key={c.id} className="hover:bg-muted/60 transition-colors duration-[120ms]">
                  <td className={cn(tdCls, 'font-mono text-xs')}>
                    <div className="flex items-center gap-2">
                      {c.batchCode}
                      {c.isOverBudget && (
                        <span
                          className="inline-flex items-center gap-1 rounded-full bg-destructive-100 text-destructive-900 px-2 py-0.5 text-[10px] font-semibold"
                          title="El costo de insumos del lote supera su ingreso."
                        >
                          <Icon name="alert-triangle" size={11} />
                          Sobrecosto
                        </span>
                      )}
                    </div>
                  </td>
                  <td className={tdCls}>{productLabel(c.productType)}</td>
                  <td className={cn(tdCls, 'text-right tabular-nums')}>{fmtMoney(c.revenue)}</td>
                  <td className={cn(tdCls, 'text-right tabular-nums')}>
                    {fmtMoney(c.suppliesCost)}
                  </td>
                  <td className={cn(tdCls, 'text-right tabular-nums')}>{fmtMoney(c.totalCost)}</td>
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
  )
}
