import { SectionCard } from '@/components/molecules/section-card'
import { EmptyState } from '@/components/molecules/empty-state'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { TableSkeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { useAnimalProfitability, useCropProfitability } from '@/hooks/useFinance'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { AnimalTypeIcon } from '@/components/ui/animal-type-icon'
import { TYPE_MAP as ANIMAL_TYPE_LABEL } from '@/features/animales/animalesService'
import { useMemo } from 'react'
import { ColumnHeads, DataHead, DataRow, DataTable, TD } from '@/components/shared/DataTable'
import { col, useTableControls } from '@/components/shared/useTableControls'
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
import { LoteCostsTab } from './LoteCostsTab'
import { ProfitabilityChart } from './ProfitabilityChart'
import { hasLevel } from './tabs'
import { fmtDate, fmtMoney, fmtPct } from './format'
import { CardNote, StateMessage } from './ui'
import type { AnimalProfitabilityRow, CropProfitabilityRow, FinancePlanLevel } from './types'

const n = (v: number | string | null | undefined): number => Number(v ?? 0)

const MONEY = 'text-right tabular-nums'
const signTone = (v: number) => (v < 0 ? 'text-destructive-900' : 'text-success-foreground')
const pctTone = (v: number | null) =>
  v !== null && v < 0 ? 'text-destructive-900' : 'text-foreground'
const pct = (v: number | string | null) => (v === null ? null : n(v))

function NoResults({ span }: { span: number }) {
  return (
    <tr>
      <td colSpan={span}>
        <EmptyState icon="search-x" title="Sin resultados" filtered />
      </td>
    </tr>
  )
}

const cropName = (r: CropProfitabilityRow) =>
  r.name || CROP_TYPE_LABEL[r.type as CropType] || r.type

/** The text of the Ciclo cell, which its filter lists. */
function cycleLabel(r: CropProfitabilityRow): string {
  const reason = r.close_reason as CloseReason | null | undefined
  if (reason) return CLOSE_REASON_LABEL[reason] ?? reason
  const legacy = r.status && r.status !== 'activo'
  return legacy ? (CROP_STATUS_LABEL[r.status as CropStatus] ?? r.status) : 'En curso'
}

const animalType = (r: AnimalProfitabilityRow): string =>
  ANIMAL_TYPE_LABEL[r.type as keyof typeof ANIMAL_TYPE_LABEL] ?? r.type

const cropMoney = (key: string, label: string, v: (r: CropProfitabilityRow) => unknown) =>
  col<CropProfitabilityRow>({
    key,
    label,
    filter: 'number',
    format: 'money',
    value: (r) => n(v(r) as number),
  })

const CROP_COLUMNS = [
  col<CropProfitabilityRow>({
    key: 'cultivo',
    label: 'Nombre / ID',
    filter: 'list',
    value: (r) => `${r.code} ${cropName(r)}${r.variety ? ` · ${r.variety}` : ''}`,
    tabs: [
      { key: 'nombre', label: 'Nombre', value: (r) => cropName(r) },
      { key: 'id', label: 'ID', value: (r) => r.code },
    ],
  }),
  col<CropProfitabilityRow>({ key: 'ciclo', label: 'Ciclo', filter: 'list', value: cycleLabel }),
  cropMoney('ingresos', 'Ingresos', (r) => r.ingresos),
  cropMoney('siembra', 'Siembra', (r) => r.costo_siembra),
  cropMoney('mantenimiento', 'Ciclo', (r) => r.costo_mantenimiento),
  cropMoney('insumos', 'Insumos', (r) => r.costo_insumos),
  cropMoney('total', 'Costos totales', (r) => r.costos_total),
  cropMoney('utilidad', 'Utilidad', (r) => r.utilidad),
  col<CropProfitabilityRow>({
    key: 'margen',
    label: 'Margen %',
    filter: 'number',
    rangeDecimals: 1,
    value: (r) => pct(r.margen_pct),
  }),
]

const animalMoney = (key: string, label: string, v: (r: AnimalProfitabilityRow) => unknown) =>
  col<AnimalProfitabilityRow>({
    key,
    label,
    filter: 'number',
    format: 'money',
    value: (r) => n(v(r) as number),
  })

const ANIMAL_COLUMNS = [
  col<AnimalProfitabilityRow>({
    key: 'animal',
    label: 'Nombre / ID',
    filter: 'list',
    value: (r) =>
      `${r.code} ${r.name && r.name !== r.code ? `${r.name} · ` : ''}${animalType(r)}${r.breed ? ` · ${r.breed}` : ''}`,
    tabs: [
      { key: 'nombre', label: 'Nombre', value: (r) => r.name || '' },
      { key: 'id', label: 'ID', value: (r) => r.code },
    ],
  }),
  col<AnimalProfitabilityRow>({
    key: 'vendido',
    label: 'Vendido',
    filter: 'date',
    value: (r) => r.exited_at,
  }),
  animalMoney('venta', 'Venta', (r) => r.ingresos),
  animalMoney('compra', 'Compra', (r) => r.costo_compra),
  animalMoney('salud', 'Salud', (r) => r.costo_salud),
  animalMoney('total', 'Costos totales', (r) => r.costos_total),
  animalMoney('utilidad', 'Utilidad', (r) => r.utilidad),
  col<AnimalProfitabilityRow>({
    key: 'margen',
    label: 'Margen %',
    filter: 'number',
    rangeDecimals: 1,
    value: (r) => pct(r.margen_pct),
  }),
]

/**
 * Rentabilidad por cultivo (every plan): what the batches linked to the crop
 * sold, against its planting and cycle costs and the supplies those batches
 * used. The batch's own extra cost is not part of it.
 */
function CropProfitabilitySection() {
  const { profitability, loading, error } = useCropProfitability()
  const rows: CropProfitabilityRow[] = useMemo(() => profitability?.results ?? [], [profitability])
  const table = useTableControls(rows, CROP_COLUMNS)

  if (loading) return <TableSkeleton rows={5} label="Cargando rentabilidad por cultivo…" />
  if (error)
    return <StateMessage tone="error">No se pudo cargar la rentabilidad: {error}</StateMessage>

  const calculo = profitability?.calculo ?? {}

  return (
    <div className="space-y-4">
      {rows.length > 0 && (
        <ProfitabilityChart
          title="Comparativo de rentabilidad por cultivo"
          subtitle="Elige la métrica para comparar cada cultivo."
          rows={rows.map((row) => ({
            label: row.code,
            revenue: n(row.ingresos),
            costs: n(row.costos_total),
            profit: n(row.utilidad),
          }))}
        />
      )}
      <SectionCard
        className="overflow-hidden"
        title="Rentabilidad por cultivo"
        subtitle="Ordenado por margen. Los cultivos sin ingresos van al final."
        action={table.isDirty && <ClearFiltersButton onClick={() => table.reset()} />}
      >
        <CardNote>
          {calculo.costo_insumos ??
            'Los insumos de los lotes ligados al cultivo se reparten al cultivo al costo unitario actual: no son un gasto adicional.'}
        </CardNote>
        {rows.length === 0 ? (
          <EmptyState
            icon="sprout"
            title="Sin cultivos para calcular"
            description="Registra cultivos para ver su rentabilidad."
          />
        ) : (
          <DataTable>
            <DataHead>
              <ColumnHeads columns={CROP_COLUMNS} controls={table} />
            </DataHead>
            <tbody>
              {table.rows.length === 0 ? (
                <NoResults span={CROP_COLUMNS.length} />
              ) : (
                table.rows.map((r) => {
                  const utilidad = n(r.utilidad)
                  const margen = r.margen_pct === null ? null : n(r.margen_pct)
                  return (
                    <DataRow key={r.crop}>
                      <td className={TD}>
                        <span className="font-mono text-xs">{r.code}</span>
                        <span className="block text-xs text-muted-foreground">
                          {cropName(r)}
                          {r.variety ? ` · ${r.variety}` : ''}
                        </span>
                      </td>
                      <td className={TD}>
                        <CycleCell row={r} />
                      </td>
                      <td className={cn(TD, MONEY)}>{fmtMoney(n(r.ingresos))}</td>
                      <td className={cn(TD, MONEY)}>{fmtMoney(n(r.costo_siembra))}</td>
                      <td className={cn(TD, MONEY)}>{fmtMoney(n(r.costo_mantenimiento))}</td>
                      <td className={cn(TD, MONEY)}>{fmtMoney(n(r.costo_insumos))}</td>
                      <td className={cn(TD, MONEY)}>{fmtMoney(n(r.costos_total))}</td>
                      <td className={cn(TD, MONEY, 'font-semibold', signTone(utilidad))}>
                        {fmtMoney(utilidad)}
                      </td>
                      <td className={cn(TD, MONEY, 'font-semibold', pctTone(margen))}>
                        {fmtPct(margen)}
                      </td>
                    </DataRow>
                  )
                })
              )}
            </tbody>
          </DataTable>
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
  const { profitability, loading, error } = useAnimalProfitability()
  const rows: AnimalProfitabilityRow[] = useMemo(
    () => profitability?.results ?? [],
    [profitability],
  )
  const table = useTableControls(rows, ANIMAL_COLUMNS)

  if (loading) return <TableSkeleton rows={5} label="Cargando rentabilidad por animal…" />
  if (error)
    return <StateMessage tone="error">No se pudo cargar la rentabilidad: {error}</StateMessage>

  return (
    <div className="space-y-4">
      {rows.length > 0 && (
        <ProfitabilityChart
          title="Comparativo de rentabilidad por animal"
          subtitle="Elige la métrica para comparar cada animal vendido."
          rows={rows.map((row) => ({
            label: row.code,
            revenue: n(row.ingresos),
            costs: n(row.costos_total),
            profit: n(row.utilidad),
          }))}
        />
      )}
      <SectionCard
        className="overflow-hidden"
        title="Rentabilidad por animal"
        subtitle="Animales vendidos, del más reciente al más antiguo."
        action={table.isDirty && <ClearFiltersButton onClick={() => table.reset()} />}
      >
        <CardNote>
          {typeof profitability?.calculo === 'string'
            ? profitability.calculo
            : ANIMAL_NOTE_FALLBACK}
        </CardNote>
        {rows.length === 0 ? (
          <EmptyState
            icon="beef"
            title="Sin animales vendidos"
            description="Cuando des de baja un animal por venta, aparecerá aquí."
          />
        ) : (
          <DataTable>
            <DataHead>
              <ColumnHeads columns={ANIMAL_COLUMNS} controls={table} />
            </DataHead>
            <tbody>
              {table.rows.length === 0 ? (
                <NoResults span={ANIMAL_COLUMNS.length} />
              ) : (
                table.rows.map((r) => {
                  const utilidad = n(r.utilidad)
                  const margen = r.margen_pct === null ? null : n(r.margen_pct)
                  const tipo = animalType(r)
                  return (
                    <DataRow key={r.animal}>
                      <td className={TD}>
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
                      <td className={cn(TD, 'tabular-nums')}>
                        {r.exited_at ? fmtDate(r.exited_at) : '-'}
                      </td>
                      <td className={cn(TD, MONEY)}>{fmtMoney(n(r.ingresos))}</td>
                      <td className={cn(TD, MONEY)}>{fmtMoney(n(r.costo_compra))}</td>
                      <td className={cn(TD, MONEY)}>{fmtMoney(n(r.costo_salud))}</td>
                      <td className={cn(TD, MONEY)}>{fmtMoney(n(r.costos_total))}</td>
                      <td className={cn(TD, MONEY, 'font-semibold', signTone(utilidad))}>
                        {fmtMoney(utilidad)}
                      </td>
                      <td className={cn(TD, MONEY, 'font-semibold', pctTone(margen))}>
                        {fmtPct(margen)}
                      </td>
                    </DataRow>
                  )
                })
              )}
            </tbody>
          </DataTable>
        )}
      </SectionCard>
    </div>
  )
}

/**
 * The Rentabilidad tab: per crop and per sold animal in every plan, each only
 * where the operation type has that module, and per batch (`batch-costs/`) from
 * Profesional, the plan the backend opens that endpoint to.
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
