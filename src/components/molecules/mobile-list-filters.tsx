import React from 'react'
import { Chip } from '@/components/ui/chip'
import { Icon } from '@/components/ui/icon'
import { FilterButton } from '@/components/shared/SortableTh'
import type { ColumnDef, HeadControls } from '@/components/shared/useTableControls'

/** The words of each sort direction, by the column's filter kind. */
function sortWords(c: ColumnDef<unknown>): { asc: string; desc: string } {
  if (c.filter === 'date') return { asc: 'Más antigua', desc: 'Más reciente' }
  if (c.filter === 'number') return { asc: 'Menor → Mayor', desc: 'Mayor → Menor' }
  return { asc: 'A → Z', desc: 'Z → A' }
}

const firstDir = (c: ColumnDef<unknown>) => c.sortFirst ?? (c.filter === 'date' ? 'desc' : 'asc')

/**
 * The filters of every module list below `lg`, where the table headers are
 * hidden. They are built from the same columns as the table, so a phone filters
 * by the same kinds (`text`, `digits`, `number`, `date`, `list`) and sorts by
 * the same values: one `FilterButton` per column in `filters`, optional toggle
 * chips, then one chip per column in `sorts` that cycles its first direction,
 * the other one and no order.
 */
export function MobileListFilters<T>({
  columns,
  controls,
  filters,
  sorts,
  toggles,
}: {
  columns: ColumnDef<T>[]
  controls: HeadControls & { clearSort?: () => void }
  /** Keys of the columns offered as filters, in this order. */
  filters: string[]
  /** Keys of the columns offered as sort chips, in this order. */
  sorts: string[]
  toggles?: React.ReactNode
}) {
  const byKey = new Map(columns.map((c) => [c.key, c as ColumnDef<unknown>]))
  const pick = (keys: string[]) =>
    keys.map((k) => byKey.get(k)).filter((c): c is ColumnDef<unknown> => !!c && c.filter !== 'none')
  const filterCols = pick(filters)
  const sortCols = pick(sorts)

  const cycle = (c: ColumnDef<unknown>) => {
    const first = firstDir(c)
    if (controls.sortKey === c.key && controls.sortDir !== first && controls.clearSort)
      controls.clearSort()
    else controls.onSort(c.key)
  }

  return (
    <div className="lg:hidden flex flex-col gap-2">
      {filterCols.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {filterCols.map((c) =>
            c.filter === 'none' ? null : (
              <FilterButton
                key={c.key}
                label={c.label}
                kind={c.filter}
                options={c.options ?? controls.options?.[c.key]}
                optionLabels={c.optionLabels}
                search={c.search}
                value={controls.filters[c.key] ?? null}
                onChange={(v) => controls.setFilter(c.key, v)}
                maxDate={c.maxDate}
                future={c.future}
                rangeDecimals={c.rangeDecimals}
                numberFormat={c.format}
              />
            ),
          )}
        </div>
      )}
      {toggles && <div className="flex flex-wrap gap-1.5">{toggles}</div>}
      {sortCols.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-2 items-center">
          {sortCols.map((c, i) => {
            const active = controls.sortKey === c.key
            const words = sortWords(c)
            return (
              <div key={c.key} className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-muted-foreground">
                  {i === 0 ? `Ordenar por ${c.label.toLowerCase()}:` : `${c.label}:`}
                </span>
                <Chip active={active} className="max-md:h-9" onClick={() => cycle(c)}>
                  <Icon name={c.filter === 'date' ? 'calendar' : 'arrow-up-down'} size={12} />
                  {active ? words[controls.sortDir] : 'Sin orden'}
                </Chip>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
