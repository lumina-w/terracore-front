import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { SectionCard } from '@/components/molecules/section-card'
import { EmptyState } from '@/components/molecules/empty-state'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { TableSkeleton } from '@/components/ui/skeleton'
import { ColumnHeads, DataHead, DataRow, DataTable, TD } from '@/components/shared/DataTable'
import { col, useTableControls } from '@/components/shared/useTableControls'
import { db } from '@/lib/db'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Icon } from '@/components/ui/icon'
import { useLoteCosts } from '@/hooks/useFinance'
import {
  filterByDateRange,
  inPeriodPhrase,
  periodTitleSuffix,
  type ListPeriodKey,
} from './summaryPeriod'
import { CalcExplainer } from './CalcExplainer'
import { explainAll } from './calculationGuide'
import { fmtMoney, fmtPct, productLabel } from './format'
import { CardNote, StateMessage } from './ui'
import { ProfitabilityChart } from './ProfitabilityChart'

type LoteCost = ReturnType<typeof useLoteCosts>['loteCosts'][number]

const MONEY = 'text-right tabular-nums'

const money = (key: string, label: string, value: (c: LoteCost) => number | null) =>
  col<LoteCost>({ key, label, filter: 'number', format: 'money', value })

const columns = [
  col<LoteCost>({ key: 'lote', label: 'Lote', filter: 'list', value: (c) => c.batchCode }),
  col<LoteCost>({
    key: 'producto',
    label: 'Producto',
    filter: 'list',
    value: (c) => productLabel(c.productType),
  }),
  money('ingreso', 'Ingreso', (c) => c.revenue),
  money('insumos', 'Costo insumos', (c) => c.suppliesCost),
  money('mano', 'Mano de obra', (c) => c.laborCost),
  money('otros', 'Otros costos', (c) => c.otherCost),
  money('total', 'Costo total', (c) => c.totalCost),
  money('unitario', 'Costo unit.', (c) => c.unitCost),
  money('margen', 'Margen', (c) => c.margin),
  col<LoteCost>({
    key: 'margenPct',
    label: 'Margen %',
    filter: 'number',
    rangeDecimals: 1,
    value: (c) => c.marginPct,
  }),
]

export function LoteCostsTab({
  periodRange = null,
  period = 'month',
  custom,
}: {
  periodRange?: { start: string; end: string } | null
  period?: ListPeriodKey
  custom?: { from: string; to: string }
} = {}) {
  const suffix = periodTitleSuffix(period, custom)
  const inPeriod = inPeriodPhrase(period, custom)
  const { loteCosts, loading, error } = useLoteCosts()
  const batches = useLiveQuery(() => db.production_batches.toArray(), [])
  const batchDate = useMemo(
    () => new Map<string, string>((batches ?? []).map((b) => [b.id, String(b.date ?? '')])),
    [batches],
  )
  const filteredCosts = useMemo(
    () =>
      filterByDateRange(
        loteCosts,
        (c) => batchDate.get(c.batch) || c.computedAt || '',
        periodRange,
      ),
    [loteCosts, batchDate, periodRange],
  )
  const table = useTableControls(filteredCosts, columns)

  if (loading) return <TableSkeleton rows={5} label="Cargando rentabilidad por lote…" />
  if (error)
    return <StateMessage tone="error">No se pudo cargar la rentabilidad: {error}</StateMessage>

  return (
    <div className="space-y-4">
      <ProfitabilityChart
        title={`Comparativo de rentabilidad por lote ${suffix}`}
        subtitle={`Elige la métrica para comparar cada lote ${inPeriod}.`}
        inPeriod={inPeriod}
        rows={filteredCosts.map((cost) => ({
          label: cost.batchCode,
          revenue: cost.revenue,
          costs: cost.totalCost,
          profit: cost.margin,
        }))}
      />
      <SectionCard
        className="overflow-hidden"
        title={`Rentabilidad por lote ${suffix}`}
        subtitle="Ordenado por margen. El costo se recalcula cuando cambia el lote de producción."
        action={table.isDirty && <ClearFiltersButton onClick={() => table.reset()} />}
      >
        <CardNote>
          El costo total suma los insumos que consumió el lote, la mano de obra y los demás gastos
          ligados a él en Gastos, y su costo extra. El ingreso son sus ventas registradas; mientras
          no tenga ventas, se usa el precio estimado del lote.
        </CardNote>
        <CalcExplainer
          items={explainAll(
            ['lote-ingreso', 'lote-costo', 'lote-margen', 'lote-sobrecosto'],
            'profesional',
          )}
          className="border-b border-border px-5 py-2"
        />
        {filteredCosts.length === 0 ? (
          <EmptyState
            icon="percent"
            title={`Sin lotes ${inPeriod}`}
            description={
              loteCosts.length === 0
                ? 'Cuando registres lotes de producción, su costo aparecerá aquí.'
                : 'No hay lotes con costo calculado para el período seleccionado.'
            }
          />
        ) : (
          <DataTable isEmpty={table.rows.length === 0}>
            <DataHead>
              <ColumnHeads columns={columns} controls={table} />
            </DataHead>
            <tbody>
              {table.rows.map((c) => (
                <DataRow key={c.id}>
                  <td className={cn(TD, 'font-mono text-xs')}>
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
                  <td className={TD}>{productLabel(c.productType)}</td>
                  <td className={cn(TD, MONEY)}>{fmtMoney(c.revenue)}</td>
                  <td className={cn(TD, MONEY)}>{fmtMoney(c.suppliesCost)}</td>
                  <td className={cn(TD, MONEY)}>{fmtMoney(c.laborCost)}</td>
                  <td className={cn(TD, MONEY)}>{fmtMoney(c.otherCost)}</td>
                  <td className={cn(TD, MONEY)}>{fmtMoney(c.totalCost)}</td>
                  <td className={cn(TD, MONEY)}>
                    {c.unitCost === null ? '-' : fmtMoney(c.unitCost)}
                  </td>
                  <td
                    className={cn(
                      TD,
                      MONEY,
                      'font-semibold',
                      c.margin < 0 ? 'text-destructive-900' : 'text-success-foreground',
                    )}
                  >
                    {fmtMoney(c.margin)}
                  </td>
                  <td
                    className={cn(
                      TD,
                      MONEY,
                      'font-semibold',
                      c.marginPct !== null && c.marginPct < 0
                        ? 'text-destructive-900'
                        : 'text-foreground',
                    )}
                  >
                    {fmtPct(c.marginPct)}
                  </td>
                </DataRow>
              ))}
            </tbody>
          </DataTable>
        )}
      </SectionCard>
    </div>
  )
}
