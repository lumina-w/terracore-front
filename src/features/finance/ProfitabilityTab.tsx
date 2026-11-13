import { SectionCard } from '@/components/molecules/section-card'
import { TableSkeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { useCropProfitability } from '@/hooks/useFinance'
import { colMinWidth } from '@/lib/tableWidths'
import { cn } from '@/lib/utils'
import {
  CROP_STATUS_LABEL,
  CROP_TYPE_LABEL,
  type CropStatus,
  type CropType,
} from '@/features/cultivos/types'
import { LocalFigureNotice } from './LocalFigureNotice'
import { LoteCostsTab } from './LoteCostsTab'
import { fmtMoney, fmtPct } from './format'
import { hasLevel } from './tabs'
import { CardNote, EmptyState, StateMessage, tdCls, thCls } from './ui'
import type { CropProfitabilityRow, FinancePlanLevel } from './types'

const n = (v: number | string | null | undefined): number => Number(v ?? 0)

/**
 * Rentabilidad por cultivo (every plan): what the batches linked to the crop
 * sold, against its planting and cycle costs and the supplies those batches
 * used. The batch's own extra cost is not part of it.
 */
function CropProfitabilitySection() {
  const { profitability, loading, error, source, hasPending } = useCropProfitability()

  if (loading) return <TableSkeleton rows={5} label="Cargando rentabilidad por cultivo…" />
  if (error)
    return <StateMessage tone="error">No se pudo cargar la rentabilidad: {error}</StateMessage>

  const rows: CropProfitabilityRow[] = profitability?.results ?? []
  const calculo = profitability?.calculo ?? {}

  return (
    <div className="space-y-4">
      <LocalFigureNotice source={source} hasPending={hasPending} />
      <SectionCard
        className="overflow-hidden"
        title="Rentabilidad por cultivo"
        subtitle="Ordenado por margen. Los cultivos sin ingresos van al final."
      >
        <CardNote>
          {calculo.costo_insumos ??
            'Los insumos de los lotes ligados al cultivo se reparten al cultivo al costo unitario actual: no son un gasto adicional.'}
        </CardNote>
        {rows.length === 0 ? (
          <EmptyState icon="sprout" message="Todavía no hay cultivos para calcular." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={cn(thCls, colMinWidth('Cultivo'))}>Cultivo</th>
                  <th className={cn(thCls, colMinWidth('Estado'))}>Estado</th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Ingresos'))}>Ingresos</th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Costo de siembra'))}>
                    Siembra
                  </th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Costo ciclo'))}>Ciclo</th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Costo insumos'))}>Insumos</th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Costo total'))}>
                    Costos totales
                  </th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Utilidad total'))}>
                    Utilidad
                  </th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Margen %'))}>Margen %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-muted">
                {rows.map((r) => {
                  const utilidad = n(r.utilidad)
                  const margen = r.margen_pct === null ? null : n(r.margen_pct)
                  return (
                    <tr
                      key={r.crop}
                      className="hover:bg-background transition-colors duration-[120ms]"
                    >
                      <td className={tdCls}>
                        <span className="font-mono text-xs">{r.code}</span>
                        <span className="block text-xs text-muted-foreground">
                          {CROP_TYPE_LABEL[r.type as CropType] ?? r.type}
                          {r.variety ? ` · ${r.variety}` : ''}
                        </span>
                      </td>
                      <td className={tdCls}>
                        <Badge tone="neutral" dot={false}>
                          {CROP_STATUS_LABEL[r.status as CropStatus] ?? r.status}
                        </Badge>
                      </td>
                      <td className={cn(tdCls, 'text-right tabular-nums')}>
                        {fmtMoney(n(r.ingresos))}
                      </td>
                      <td className={cn(tdCls, 'text-right tabular-nums')}>
                        {fmtMoney(n(r.costo_siembra))}
                      </td>
                      <td className={cn(tdCls, 'text-right tabular-nums')}>
                        {fmtMoney(n(r.costo_mantenimiento))}
                      </td>
                      <td className={cn(tdCls, 'text-right tabular-nums')}>
                        {fmtMoney(n(r.costo_insumos))}
                      </td>
                      <td className={cn(tdCls, 'text-right tabular-nums')}>
                        {fmtMoney(n(r.costos_total))}
                      </td>
                      <td
                        className={cn(
                          tdCls,
                          'text-right tabular-nums font-semibold',
                          utilidad < 0 ? 'text-destructive-900' : 'text-success-foreground',
                        )}
                      >
                        {fmtMoney(utilidad)}
                      </td>
                      <td
                        className={cn(
                          tdCls,
                          'text-right tabular-nums font-semibold',
                          margen !== null && margen < 0
                            ? 'text-destructive-900'
                            : 'text-foreground',
                        )}
                      >
                        {fmtPct(margen)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  )
}

/**
 * The Rentabilidad tab: per crop in every plan, per batch from Profesional
 * (`batch-costs/` answers only that plan, so Semilla never asks for it).
 */
export function ProfitabilityTab({ planLevel }: { planLevel: FinancePlanLevel }) {
  return (
    <div className="space-y-6">
      <CropProfitabilitySection />
      {hasLevel(planLevel, 'profesional') && <LoteCostsTab />}
    </div>
  )
}
