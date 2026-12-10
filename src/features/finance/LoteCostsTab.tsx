import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  KpiCard,
  KpiDistribution,
  KpiEmpty,
  type KpiDistributionItem,
} from '@/components/molecules/kpi-card'
import { SearchField } from '@/components/molecules/search-field'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { ListPanel, ListPanelHeader, ListPanelTitle } from '@/components/shared/ListPanel'
import { Pagination } from '@/components/shared/Pagination'
import { usePagination } from '@/hooks/usePagination'
import { EmptyState } from '@/components/molecules/empty-state'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { TableSkeleton } from '@/components/ui/skeleton'
import {
  ColumnHeads,
  DataHead,
  DataRow,
  DataTable,
  MoneyCell,
  TD,
} from '@/components/shared/DataTable'
import {
  col,
  columnSearchText,
  searchRows,
  useTableControls,
} from '@/components/shared/useTableControls'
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
} from '@/features/finance/summaryPeriod'
import { CalcExplainer } from '@/features/finance/CalcExplainer'
import { explainAll } from '@/features/finance/calculationGuide'
import { fmtMoney, fmtMoneyCompact, fmtPct, productLabel } from '@/features/finance/format'
import { CardNote, StateMessage } from '@/features/finance/ui'
import { ProfitabilityChart } from '@/features/finance/ProfitabilityChart'

type LoteCost = ReturnType<typeof useLoteCosts>['loteCosts'][number]

const money = (key: string, label: string, value: (c: LoteCost) => number | null) =>
  col<LoteCost>({ key, label, filter: 'number', format: 'money', value })

const columns = [
  col<LoteCost>({
    key: 'lote',
    label: 'Lote de producción',
    filter: 'list',
    value: (c) => c.batchCode,
  }),
  col<LoteCost>({
    key: 'producto',
    label: 'Producto',
    filter: 'list',
    value: (c) => productLabel(c.productType),
  }),
  money('ingreso', 'Ingreso', (c) => c.revenue),
  money('insumos', 'Costo de insumos', (c) => c.suppliesCost),
  money('mano', 'Mano de obra', (c) => c.laborCost),
  money('otros', 'Otros costos', (c) => c.otherCost),
  money('total', 'Costo total', (c) => c.totalCost),
  money('unitario', 'Costo unitario', (c) => c.unitCost),
  money('margen', 'Margen de utilidad', (c) => c.margin),
  col<LoteCost>({
    key: 'margenPct',
    label: 'Margen de utilidad %',
    filter: 'number',
    format: 'percent',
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
  const [query, setQuery] = useState('')
  const searched = useMemo(
    () => searchRows(filteredCosts, query, columnSearchText(columns)),
    [filteredCosts, query],
  )
  const table = useTableControls(searched, columns, {}, { key: 'margen', dir: 'desc' })
  const pager = usePagination(table.rows, [query, table.filters, periodRange])
  const totals = useMemo(() => {
    const sum = (pick: (c: LoteCost) => number) =>
      filteredCosts.reduce((t, c) => t + (pick(c) || 0), 0)
    const revenue = sum((c) => c.revenue)
    const cost = sum((c) => c.totalCost)
    return {
      revenue,
      cost,
      margin: revenue - cost,
      supplies: sum((c) => c.suppliesCost),
      labor: sum((c) => c.laborCost),
      other: sum((c) => c.otherCost),
      gaining: filteredCosts.filter((c) => c.margin > 0).length,
      losing: filteredCosts.filter((c) => c.margin < 0).length,
      over: filteredCosts.filter((c) => c.isOverBudget),
    }
  }, [filteredCosts])
  const costItems: KpiDistributionItem[] = [
    {
      key: 'insumos',
      label: 'Insumos',
      count: fmtMoney(totals.supplies),
      value: totals.supplies,
      icon: <Icon name="package" size={15} />,
    },
    {
      key: 'mano',
      label: 'Mano de obra',
      count: fmtMoney(totals.labor),
      value: totals.labor,
      icon: <Icon name="hard-hat" size={15} />,
    },
    {
      key: 'otros',
      label: 'Otros costos',
      count: fmtMoney(totals.other),
      value: totals.other,
      icon: <Icon name="receipt" size={15} />,
    },
  ]

  if (loading) return <TableSkeleton rows={5} label="Cargando rentabilidad por lote…" />
  if (error)
    return <StateMessage tone="error">No se pudo cargar la rentabilidad: {error}</StateMessage>

  return (
    <div className="space-y-6">
      <SummaryCards columns={4}>
        {(open) => (
          <>
            <KpiCard
              label={`Ingresos de lotes ${suffix}`}
              value={fmtMoney(totals.revenue)}
              sub={`${filteredCosts.length} lote(s) ${inPeriod}`}
              icon={<Icon name="hand-coins" size={20} />}
              status={{ kind: 'good', count: totals.revenue }}
            >
              <KpiDistribution
                open={open}
                label="Ingresos por lote"
                max={4}
                empty={<KpiEmpty>Ningún lote con ventas {inPeriod}</KpiEmpty>}
                items={[...filteredCosts]
                  .filter((c) => c.revenue > 0)
                  .sort((a, b) => b.revenue - a.revenue)
                  .map((c) => ({
                    key: c.id,
                    label: c.batchCode,
                    count: fmtMoneyCompact(c.revenue),
                    value: c.revenue,
                  }))}
              />
            </KpiCard>
            <KpiCard
              label={`Costo de los lotes ${suffix}`}
              value={fmtMoney(totals.cost)}
              sub="Insumos, mano de obra y otros costos"
              icon={<Icon name="receipt" size={20} />}
              status={{ kind: 'alert', count: totals.cost }}
            >
              <KpiDistribution
                open={open}
                label="En qué se fue el costo"
                empty={<KpiEmpty>Ningún costo de lote {inPeriod}</KpiEmpty>}
                items={costItems}
              />
            </KpiCard>
            <KpiCard
              label={`Margen ${suffix}`}
              value={fmtMoney(totals.margin)}
              sub={
                totals.revenue > 0
                  ? `${fmtPct((totals.margin / totals.revenue) * 100)} sobre los ingresos`
                  : 'Sin ingresos para calcular el margen'
              }
              icon={<Icon name="percent" size={20} />}
              status={{ kind: 'sign', value: totals.margin }}
            >
              <KpiDistribution
                open={open}
                label="Lotes que ganan y que pierden"
                empty={<KpiEmpty>Ningún lote {inPeriod}</KpiEmpty>}
                items={[
                  {
                    key: 'gana',
                    label: 'Ganan',
                    count: totals.gaining,
                    value: totals.gaining,
                    barClass: 'bg-success',
                    icon: <Icon name="trending-up" size={15} />,
                  },
                  {
                    key: 'pierde',
                    label: 'Pierden',
                    count: totals.losing,
                    value: totals.losing,
                    barClass: 'bg-destructive',
                    icon: <Icon name="trending-down" size={15} />,
                  },
                ]}
              />
            </KpiCard>
            <KpiCard
              label="Lotes con sobrecosto"
              value={totals.over.length}
              sub="Su costo supera lo que generan"
              icon={<Icon name="alert-triangle" size={20} />}
              status={{ kind: 'alert', count: totals.over.length }}
            >
              <KpiDistribution
                open={open}
                label="Lotes con sobrecosto"
                max={4}
                empty={<KpiEmpty>Ningún lote con sobrecosto {inPeriod}</KpiEmpty>}
                items={totals.over.map((c) => ({
                  key: c.id,
                  label: c.batchCode,
                  count: fmtMoneyCompact(c.margin),
                  value: Math.abs(c.margin),
                  barClass: 'bg-destructive',
                }))}
              />
            </KpiCard>
          </>
        )}
      </SummaryCards>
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
      <div className="space-y-3">
        <ListPanelTitle
          title={`Rentabilidad por lote ${suffix}`}
          subtitle="Ordenado por margen. El costo se recalcula cuando cambia el lote de producción."
        />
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
          className="px-5 pb-3"
        />
        <ListPanel
          toolbar={
            <ListPanelHeader>
              <SearchField
                variant="toolbar"
                placeholder="Buscar lotes…"
                aria-label="Buscar lotes"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {(query || table.isDirty) && (
                <ClearFiltersButton
                  onClick={() => {
                    setQuery('')
                    table.reset()
                  }}
                />
              )}
            </ListPanelHeader>
          }
          footer={table.rows.length > 0 && <Pagination {...pager.props} />}
        >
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
                {pager.rows.map((c) => (
                  <DataRow key={c.id}>
                    <td className={cn(TD, 'font-mono text-xs')}>
                      <div className="flex items-center gap-2">
                        {c.batchCode}
                        {c.isOverBudget && (
                          <span title="El costo total del lote supera su ingreso.">
                            <Badge tone="error">Sobrecosto</Badge>
                          </span>
                        )}
                      </div>
                    </td>
                    <td className={TD}>{productLabel(c.productType)}</td>
                    <MoneyCell value={fmtMoney(c.revenue)} tone="income" />
                    <MoneyCell value={fmtMoney(c.suppliesCost)} tone="expense" />
                    <MoneyCell value={fmtMoney(c.laborCost)} tone="expense" />
                    <MoneyCell value={fmtMoney(c.otherCost)} tone="expense" />
                    <MoneyCell value={fmtMoney(c.totalCost)} tone="expense" />
                    <MoneyCell
                      value={c.unitCost === null ? '-' : fmtMoney(c.unitCost)}
                      tone="expense"
                    />
                    <MoneyCell value={fmtMoney(c.margin)} signed={c.margin} />
                    <MoneyCell value={fmtPct(c.marginPct)} signed={c.marginPct} />
                  </DataRow>
                ))}
              </tbody>
            </DataTable>
          )}
        </ListPanel>
      </div>
    </div>
  )
}
