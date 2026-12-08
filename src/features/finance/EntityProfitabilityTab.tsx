import { useMemo, useState } from 'react'
import { SearchField } from '@/components/molecules/search-field'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { EmptyState } from '@/components/molecules/empty-state'
import { ListPanel, ListPanelHeader, ListPanelTitle } from '@/components/shared/ListPanel'
import { Pagination } from '@/components/shared/Pagination'
import {
  ColumnHeads,
  DataHead,
  DataRow,
  DataTable,
  MoneyCell,
  NameCell,
  type MoneyTone,
} from '@/components/shared/DataTable'
import {
  col,
  columnSearchText,
  searchRows,
  useTableControls,
  type ColumnDef,
} from '@/components/shared/useTableControls'
import { TableSkeleton } from '@/components/ui/skeleton'
import { usePagination } from '@/hooks/usePagination'
import { useAnimalProfitability, useCropProfitability } from '@/hooks/useFinance'
import { fmtMoney, fmtPct } from '@/features/finance/format'
import { StateMessage } from '@/features/finance/ui'
import type { AnimalProfitabilityRow, CropProfitabilityRow } from '@/features/finance/types'

const num = (value: number | string | null) => (value === null ? null : Number(value))
function money<T>(key: string, label: string, value: (row: T) => number | string): ColumnDef<T> {
  return { key, label, filter: 'number', format: 'money', value: (row) => Number(value(row)) }
}
const moneyCell = (value: number | string, tone: MoneyTone) => (
  <MoneyCell value={fmtMoney(Number(value))} tone={tone} />
)
const profitCell = (value: number | string) => (
  <MoneyCell value={fmtMoney(Number(value))} signed={Number(value)} />
)
const marginCell = (value: number | string | null) => (
  <MoneyCell value={fmtPct(num(value))} signed={num(value)} />
)

/** One profitability list: the same ListPanel, column heads, search and pages as every table. */
function ProfitabilityList<T>({
  title,
  subtitle,
  noun,
  rows,
  columns,
  rowKey,
  cells,
  empty,
  defaultSort,
}: {
  title: string
  subtitle?: string
  noun: string
  rows: T[]
  columns: ColumnDef<T>[]
  rowKey: (row: T) => string
  cells: (row: T) => React.ReactNode
  empty: { title: string; description: string }
  defaultSort: string
}) {
  const [query, setQuery] = useState('')
  const searched = useMemo(
    () => searchRows(rows, query, columnSearchText(columns)),
    [rows, query, columns],
  )
  const table = useTableControls(searched, columns, {}, { key: defaultSort, dir: 'desc' })
  const pager = usePagination(table.rows, [query, table.filters])

  return (
    <div className="space-y-3">
      <ListPanelTitle title={title} subtitle={subtitle} />
      <ListPanel
        toolbar={
          <ListPanelHeader>
            <SearchField
              variant="toolbar"
              placeholder={`Buscar ${noun}…`}
              aria-label={`Buscar ${noun}`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {(query || table.isDirty) && (
              <div className="flex flex-wrap items-center gap-2">
                <ClearFiltersButton
                  onClick={() => {
                    setQuery('')
                    table.reset()
                  }}
                />
              </div>
            )}
          </ListPanelHeader>
        }
        footer={table.rows.length > 0 && <Pagination {...pager.props} />}
      >
        {rows.length === 0 ? (
          <EmptyState icon="percent" title={empty.title} description={empty.description} />
        ) : (
          <DataTable isEmpty={table.rows.length === 0}>
            <DataHead>
              <ColumnHeads columns={columns} controls={table} />
            </DataHead>
            <tbody>
              {pager.rows.map((row) => (
                <DataRow key={rowKey(row)}>{cells(row)}</DataRow>
              ))}
            </tbody>
          </DataTable>
        )}
      </ListPanel>
    </div>
  )
}

const animalType = (type: string) => (type === 'bovino' ? 'Bovino' : type)

function AnimalProfitabilityTab() {
  const { profitability, loading, error } = useAnimalProfitability()
  const columns = useMemo<ColumnDef<AnimalProfitabilityRow>[]>(
    () => [
      col<AnimalProfitabilityRow>({
        key: 'animal',
        label: 'Animal (nombre e identificador)',
        filter: 'list',
        value: (r) => r.name,
        tabs: [
          { key: 'nombre', label: 'Nombre', value: (r) => r.name },
          { key: 'id', label: 'ID', value: (r) => r.code },
        ],
      }),
      money<AnimalProfitabilityRow>('ingresos', 'Ingresos', (r) => r.ingresos),
      money<AnimalProfitabilityRow>('compra', 'Compra', (r) => r.costo_compra),
      money<AnimalProfitabilityRow>('salud', 'Salud', (r) => r.costo_salud),
      money<AnimalProfitabilityRow>('costos', 'Costos', (r) => r.costos_total),
      money<AnimalProfitabilityRow>('utilidad', 'Utilidad', (r) => r.utilidad),
      col<AnimalProfitabilityRow>({
        key: 'margen',
        label: 'Margen de utilidad',
        filter: 'number',
        format: 'percent',
        rangeDecimals: 1,
        value: (r) => num(r.margen_pct) ?? 0,
      }),
    ],
    [],
  )
  if (loading) return <TableSkeleton rows={4} label="Cargando rentabilidad por animal…" />
  if (error)
    return <StateMessage tone="error">No se pudo cargar la rentabilidad: {error}</StateMessage>
  return (
    <ProfitabilityList
      title="Rentabilidad por animal"
      subtitle={profitability?.calculo}
      noun="animales"
      rows={profitability?.results ?? []}
      columns={columns}
      rowKey={(r) => r.animal}
      defaultSort="utilidad"
      empty={{
        title: 'Sin animales vendidos',
        description: 'Los animales vendidos aparecerán aquí.',
      }}
      cells={(row) => (
        <>
          <NameCell
            name={row.name}
            code={row.code}
            detail={`${animalType(row.type)}${row.breed ? ` · ${row.breed}` : ''}`}
          />
          {moneyCell(row.ingresos, 'income')}
          {moneyCell(row.costo_compra, 'expense')}
          {moneyCell(row.costo_salud, 'expense')}
          {moneyCell(row.costos_total, 'expense')}
          {profitCell(row.utilidad)}
          {marginCell(row.margen_pct)}
        </>
      )}
    />
  )
}

function formatCalculo(calculo?: string | Record<string, string>): string | undefined {
  if (!calculo) return undefined
  return typeof calculo === 'string' ? calculo : Object.values(calculo).join(' ')
}

function CropProfitabilityTab() {
  const { profitability, loading, error } = useCropProfitability()
  const columns = useMemo<ColumnDef<CropProfitabilityRow>[]>(
    () => [
      col<CropProfitabilityRow>({
        key: 'cultivo',
        label: 'Cultivo (nombre e identificador)',
        filter: 'list',
        value: (r) => r.name || r.code,
        tabs: [
          { key: 'nombre', label: 'Nombre', value: (r) => r.name ?? '' },
          { key: 'id', label: 'ID', value: (r) => r.code },
        ],
      }),
      money<CropProfitabilityRow>('ingresos', 'Ingresos', (r) => r.ingresos),
      money<CropProfitabilityRow>('costos', 'Costos', (r) => r.costos_total),
      money<CropProfitabilityRow>('utilidad', 'Utilidad', (r) => r.utilidad),
      col<CropProfitabilityRow>({
        key: 'margen',
        label: 'Margen de utilidad',
        filter: 'number',
        format: 'percent',
        rangeDecimals: 1,
        value: (r) => num(r.margen_pct) ?? 0,
      }),
    ],
    [],
  )
  if (loading) return <TableSkeleton rows={4} label="Cargando rentabilidad por cultivo…" />
  if (error)
    return <StateMessage tone="error">No se pudo cargar la rentabilidad: {error}</StateMessage>
  return (
    <ProfitabilityList
      title="Rentabilidad por cultivo"
      subtitle={formatCalculo(profitability?.calculo)}
      noun="cultivos"
      rows={profitability?.results ?? []}
      columns={columns}
      rowKey={(r) => r.crop}
      defaultSort="utilidad"
      empty={{ title: 'Sin cultivos', description: 'Los cultivos aparecerán aquí.' }}
      cells={(row) => (
        <>
          <NameCell name={row.name || row.code} code={row.name ? row.code : undefined} />
          {moneyCell(row.ingresos, 'income')}
          {moneyCell(row.costos_total, 'expense')}
          {profitCell(row.utilidad)}
          {marginCell(row.margen_pct)}
        </>
      )}
    />
  )
}

export function EntityProfitabilityTab({ animals, crops }: { animals: boolean; crops: boolean }) {
  return (
    <>
      {animals && <AnimalProfitabilityTab />}
      {crops && <CropProfitabilityTab />}
    </>
  )
}
