import { SectionCard } from '@/components/molecules/section-card'
import { TableSkeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { useAnimalProfitability, useCropProfitability } from '@/hooks/useFinance'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { AnimalTypeIcon } from '@/components/ui/animal-type-icon'
import { TYPE_MAP as ANIMAL_TYPE_LABEL } from '@/features/animales/animalesService'
import { colMinWidth } from '@/lib/tableWidths'
import { cn } from '@/lib/utils'
import {
  CLOSE_REASON_LABEL,
  CROP_STATUS_LABEL,
  CROP_TYPE_LABEL,
  LOSS_CAUSE_LABEL,
  type CloseReason,
  type CropStatus,
  type CropType,
  type LossCause,
} from '@/features/cultivos/types'
import { LocalFigureNotice } from './LocalFigureNotice'
import { LoteCostsTab } from './LoteCostsTab'
import { fmtDate, fmtMoney, fmtPct } from './format'
import { hasLevel } from './tabs'
import { CardNote, EmptyState, StateMessage, tdCls, thCls } from './ui'
import type { AnimalProfitabilityRow, CropProfitabilityRow, FinancePlanLevel } from './types'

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
                  <th className={cn(thCls, colMinWidth('Ciclo'))}>Ciclo</th>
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
                          {r.name || CROP_TYPE_LABEL[r.type as CropType] || r.type}
                          {r.variety ? ` · ${r.variety}` : ''}
                        </span>
                      </td>
                      <td className={tdCls}>
                        <CycleCell row={r} />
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

const ANIMAL_NOTE_FALLBACK =
  'Solo animales vendidos: valor de venta menos precio de compra y costos de salud. No incluye lo que el animal produjo ni lo que comió.'

/**
 * Rentabilidad por animal (every plan): each sold animal's sale value against
 * its purchase price and the treatment cost of its health records. Production
 * and feed are not linked to an animal, so they are not part of it.
 */
function AnimalProfitabilitySection() {
  const { profitability, loading, error, source, hasPending } = useAnimalProfitability()

  if (loading) return <TableSkeleton rows={5} label="Cargando rentabilidad por animal…" />
  if (error)
    return <StateMessage tone="error">No se pudo cargar la rentabilidad: {error}</StateMessage>

  const rows: AnimalProfitabilityRow[] = profitability?.results ?? []

  return (
    <div className="space-y-4">
      <LocalFigureNotice source={source} hasPending={hasPending} />
      <SectionCard
        className="overflow-hidden"
        title="Rentabilidad por animal"
        subtitle="Animales vendidos, del más reciente al más antiguo."
      >
        <CardNote>
          {typeof profitability?.calculo === 'string'
            ? profitability.calculo
            : ANIMAL_NOTE_FALLBACK}
        </CardNote>
        {rows.length === 0 ? (
          <EmptyState
            icon="beef"
            message="Todavía no has vendido animales. Cuando des de baja uno por venta, aparece aquí."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={cn(thCls, colMinWidth('Animal'))}>Animal</th>
                  <th className={cn(thCls, colMinWidth('Vendido'))}>Vendido</th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Ingresos'))}>Venta</th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Costo compra'))}>Compra</th>
                  <th className={cn(thCls, 'text-right', colMinWidth('Costo salud'))}>Salud</th>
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
                  const tipo = ANIMAL_TYPE_LABEL[r.type as keyof typeof ANIMAL_TYPE_LABEL] ?? r.type
                  return (
                    <tr
                      key={r.animal}
                      className="hover:bg-background transition-colors duration-[120ms]"
                    >
                      <td className={tdCls}>
                        <span className="flex items-center gap-2.5">
                          <AnimalTypeIcon tipo={tipo} size={32} />
                          <span className="min-w-0">
                            <span className="font-mono text-xs">{r.code}</span>
                            <span className="block text-xs text-muted-foreground">
                              {r.name && r.name !== r.code ? `${r.name} · ` : ''}
                              {tipo}
                              {r.breed ? ` · ${r.breed}` : ''}
                            </span>
                          </span>
                        </span>
                      </td>
                      <td className={cn(tdCls, 'tabular-nums')}>
                        {r.exited_at ? fmtDate(r.exited_at) : '-'}
                      </td>
                      <td className={cn(tdCls, 'text-right tabular-nums')}>
                        {fmtMoney(n(r.ingresos))}
                      </td>
                      <td className={cn(tdCls, 'text-right tabular-nums')}>
                        {fmtMoney(n(r.costo_compra))}
                      </td>
                      <td className={cn(tdCls, 'text-right tabular-nums')}>
                        {fmtMoney(n(r.costo_salud))}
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
 * The Rentabilidad tab: per crop and per sold animal in every plan, each only
 * where the operation type has that module, and per batch from Profesional
 * (`batch-costs/` answers only that plan, so Semilla never asks for it).
 */
export function ProfitabilityTab({ planLevel }: { planLevel: FinancePlanLevel }) {
  const { crops, animals } = useModuleAccess()
  return (
    <div className="space-y-6">
      {crops && <CropProfitabilitySection />}
      {animals && <AnimalProfitabilitySection />}
      {hasLevel(planLevel, 'profesional') && <LoteCostsTab />}
    </div>
  )
}

/**
 * How the cycle stands. A lost crop shows next to what it cost, so the table reads as
 * the investment that never came back.
 */
function CycleCell({ row }: { row: CropProfitabilityRow }) {
  const reason = row.close_reason as CloseReason | null | undefined
  if (!reason) {
    // An older backend sends only the status.
    const legacy = row.status && row.status !== 'activo'
    return (
      <Badge tone={legacy ? 'neutral' : 'success'} dot={false}>
        {legacy ? (CROP_STATUS_LABEL[row.status as CropStatus] ?? row.status) : 'En curso'}
      </Badge>
    )
  }
  return (
    <span className="flex flex-col gap-0.5">
      <Badge tone={reason === 'perdida_total' ? 'error' : 'neutral'} dot={false}>
        {CLOSE_REASON_LABEL[reason] ?? reason}
      </Badge>
      <span className="text-2xs text-muted-foreground">
        {row.closed_at ? fmtDate(row.closed_at) : ''}
        {row.loss_cause
          ? ` · ${LOSS_CAUSE_LABEL[row.loss_cause as LossCause] ?? row.loss_cause}`
          : ''}
      </span>
    </span>
  )
}
