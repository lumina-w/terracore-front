import React from 'react'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { ThSortable } from '@/components/shared/SortableTh'
import type { ColumnDef, HeadControls } from '@/components/shared/useTableControls'
import { colMinWidth } from '@/lib/tableWidths'
import { lockedRowProps, LOCKED_ROW_CLASS } from '@/lib/facilityLock'
import { cn } from '@/lib/utils'

/**
 * The desktop table of every module list (Animales, Cultivos, Insumos...): same
 * font size, header, row height, borders, hover and selection colours everywhere.
 * Each module only decides its columns and what goes in each cell.
 */

/** Header cell without sort or filter; same box as `ThSortable`. */
export const TH_STATIC =
  'bg-background border-b border-border px-4 py-2.5 text-left text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground whitespace-nowrap'

/** Body cell padding shared by every column. */
export const TD = 'px-4 py-3'

export function DataTable({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  )
}

/**
 * The row a table shows when it has none: the headers (and their filters) stay
 * in place and the message spans every column. `filtered` swaps the "nothing
 * registered yet" wording for "no results".
 */
export function EmptyTableRow({
  colSpan,
  ...props
}: { colSpan: number } & React.ComponentProps<typeof TableEmpty>) {
  return (
    <tr>
      <td colSpan={colSpan}>
        <TableEmpty {...props} />
      </td>
    </tr>
  )
}

/** Body of `EmptyTableRow`, also shown alone above a mobile card list. */
export function TableEmpty({
  icon = 'inbox',
  title,
  hint,
  filtered = false,
  filteredHint,
}: {
  icon?: React.ComponentProps<typeof Icon>['name']
  title: string
  hint?: React.ReactNode
  filtered?: boolean
  /** What is filtering, shown under "Sin resultados". */
  filteredHint?: React.ReactNode
}) {
  const sub = filtered ? (filteredHint ?? 'No hay registros que coincidan con los filtros.') : hint
  return (
    <div className="flex flex-col items-center gap-2 px-5 py-12 text-center text-sm text-muted-foreground">
      <Icon name={filtered ? 'search-x' : icon} size={36} className="text-muted-foreground/40" />
      <span className="text-base font-semibold text-foreground">
        {filtered ? 'Sin resultados' : title}
      </span>
      {sub && <span className="max-w-sm text-xs leading-relaxed">{sub}</span>}
    </div>
  )
}

/** The sticky header row. */
export function DataHead({ children }: { children: React.ReactNode }) {
  return (
    <thead className="sticky top-0 z-[35]">
      <tr>{children}</tr>
    </thead>
  )
}

export function StaticTh({
  label,
  align = 'left',
  className,
}: {
  label: string
  align?: 'left' | 'right' | 'center'
  className?: string
}) {
  return (
    <th
      className={cn(
        TH_STATIC,
        align === 'right' && 'text-right',
        align === 'center' && 'text-center',
        colMinWidth(label),
        className,
      )}
    >
      {label}
    </th>
  )
}

/**
 * The header cells of a table built on `useTableControls`: every column sorts and
 * filters by its kind, except the `none` ones (Notas, Acciones). `skip` hides a
 * column without changing the definitions (Acciones for a read-only role).
 */
export function ColumnHeads<T>({
  columns,
  controls,
  skip = [],
}: {
  columns: ColumnDef<T>[]
  /** `useTableControls`, or the sort and filter state of a list filtered by the server. */
  controls: HeadControls
  skip?: string[]
}) {
  return (
    <>
      {columns
        .filter((c) => !skip.includes(c.key))
        .map((c) =>
          c.filter === 'none' ? (
            <StaticTh key={c.key} label={c.label} align={c.align} className={c.className} />
          ) : (
            <ThSortable
              key={c.key}
              col={c.key}
              label={c.label}
              sortKey={controls.sortKey}
              sortDir={controls.sortDir}
              onSort={controls.onSort}
              filterKind={c.filter}
              filterOpts={c.options ?? controls.options?.[c.key]}
              filterOptionLabels={c.optionLabels}
              filterValue={controls.filters[c.key] ?? null}
              onFilterChange={controls.setFilter}
              openFilter={controls.openFilter}
              setOpenFilter={controls.setOpenFilter}
              numeric={c.numeric ?? (c.filter === 'range' && c.align !== 'left')}
              rangeDecimals={c.rangeDecimals}
              maxDate={c.maxDate}
              className={c.className}
            />
          ),
        )}
    </>
  )
}

/** Closes an open column filter when the user clicks anywhere else. */
export function FilterBackdrop({
  controls,
}: {
  controls: Pick<HeadControls, 'openFilter' | 'setOpenFilter'>
}) {
  if (!controls.openFilter) return null
  return <div className="fixed inset-0 z-30" onClick={() => controls.setOpenFilter(null)} />
}

const CHECKBOX = 'size-[18px] cursor-pointer accent-primary align-middle'

export function SelectAllTh({
  checkRef,
  checked,
  onChange,
}: {
  checkRef?: React.Ref<HTMLInputElement>
  checked: boolean
  onChange: () => void
}) {
  return (
    <th className="bg-background border-b border-border px-4 py-2.5 w-11">
      <input
        ref={checkRef}
        type="checkbox"
        aria-label="Seleccionar todos"
        className={CHECKBOX}
        checked={checked}
        onChange={onChange}
      />
    </th>
  )
}

export function SelectCell({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: () => void
}) {
  return (
    <td className={TD}>
      <input
        type="checkbox"
        aria-label={`Seleccionar ${label}`}
        className={CHECKBOX}
        checked={checked}
        onChange={onChange}
      />
    </td>
  )
}

/** A body row: hover, selected and facility-locked states. */
export function DataRow({
  selected = false,
  lock = null,
  className,
  children,
}: {
  selected?: boolean
  /** Reason the row's facility locks it (`useFacilityLock`), or null. */
  lock?: Parameters<typeof lockedRowProps>[0]
  className?: string
  children: React.ReactNode
}) {
  return (
    <tr
      {...lockedRowProps(lock)}
      className={cn(
        'border-b border-muted last:border-0 hover:bg-background transition-colors duration-[120ms]',
        selected && 'bg-primary-50 hover:bg-primary-50',
        lock && LOCKED_ROW_CLASS,
        className,
      )}
    >
      {children}
    </tr>
  )
}

export function IdCell({ children }: { children: React.ReactNode }) {
  return (
    <td className={cn(TD, 'font-mono text-xs text-muted-foreground whitespace-nowrap')}>
      {children}
    </td>
  )
}

/** The name column: the type chip, then the name that opens the detail modal. */
export function NameCell({
  icon,
  name,
  dirty,
  onOpen,
}: {
  icon: React.ReactNode
  name: string
  dirty?: boolean
  /** Opens the record's detail; without it the name is plain text. */
  onOpen?: () => void
}) {
  return (
    <td className={TD}>
      <span className="flex items-center gap-3">
        {icon}
        <span className="flex items-center">
          {onOpen ? (
            <button
              type="button"
              onClick={onOpen}
              className="font-semibold text-foreground hover:text-primary hover:underline underline-offset-2 cursor-pointer transition-colors duration-[120ms] text-left"
            >
              {name}
            </button>
          ) : (
            <span className="font-semibold text-foreground">{name}</span>
          )}
          <DirtyIndicator isDirty={dirty} />
        </span>
      </span>
    </td>
  )
}

export function ActionsCell({ children }: { children: React.ReactNode }) {
  return <td className={cn(TD, 'text-right whitespace-nowrap')}>{children}</td>
}

/** One icon action of the Acciones column. `danger` is the delete one. */
export function RowAction({
  icon,
  label,
  title,
  danger = false,
  onClick,
}: {
  icon: string
  /** Accessible name ("Editar Lola"). */
  label: string
  title?: string
  danger?: boolean
  onClick: () => void
}) {
  return (
    <IconButton
      variant="ghost"
      size="sm"
      aria-label={label}
      title={title}
      className={cn(
        danger &&
          'text-destructive-900 enabled:hover:bg-destructive-100 enabled:hover:text-destructive-900',
      )}
      onClick={onClick}
    >
      <Icon name={icon} size={16} />
    </IconButton>
  )
}
