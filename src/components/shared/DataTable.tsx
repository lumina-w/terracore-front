import React from 'react'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { EmptyState } from '@/components/molecules/empty-state'
import { formatCreatedAt } from '@/components/molecules/created-at-field'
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
  loading = false,
  loadingState,
  isEmpty = false,
  emptyState,
  children,
}: {
  className?: string
  /** When true, hides the table and column headers and renders `loadingState`. */
  loading?: boolean
  loadingState?: React.ReactNode
  /** When true, hides the table and column headers and renders `emptyState` (or a default `EmptyState`). */
  isEmpty?: boolean
  emptyState?: React.ReactNode
  children: React.ReactNode
}) {
  if (loading) return <>{loadingState ?? null}</>
  if (isEmpty) {
    if (emptyState === null) return null
    return <>{emptyState ?? <EmptyState icon="search-x" title="Sin resultados" filtered />}</>
  }
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-full border-collapse text-sm">{children}</table>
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
              filterTabs={controls.tabOptions?.[c.key]}
              filterValue={controls.filters[c.key] ?? null}
              onFilterChange={controls.setFilter}
              openFilter={controls.openFilter}
              setOpenFilter={controls.setOpenFilter}
              numeric={c.numeric ?? (c.filter === 'number' && c.align !== 'left')}
              rangeDecimals={c.rangeDecimals}
              numberFormat={c.format}
              maxDate={c.maxDate}
              className={c.className}
            />
          ),
        )}
    </>
  )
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
  icon?: React.ReactNode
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

/** The Fecha creación column: the system timestamp as a date, `-` when the record has none yet. */
export function CreatedAtCell({ value }: { value?: string | null }) {
  return (
    <td className={cn(TD, 'text-muted-foreground whitespace-nowrap')}>
      {(value && formatCreatedAt(value)) || '-'}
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

/** The one row a table shows when its search or filters leave nothing. */
export function NoResultsRow({ span }: { span: number }) {
  return (
    <tr>
      <td colSpan={span}>
        <EmptyState icon="search-x" title="Sin resultados" filtered />
      </td>
    </tr>
  )
}
