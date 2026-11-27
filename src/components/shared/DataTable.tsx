import React from 'react'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { Tooltip } from '@/components/ui/info-tip'
import { Popover } from '@/components/ui/popover'
import { EmptyState } from '@/components/molecules/empty-state'
import { ActionsBar } from '@/components/molecules/more-actions-menu'
import { formatCreatedAt } from '@/components/molecules/created-at-field'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { ExpandableNote } from '@/components/shared/ExpandableNote'
import { ThSortable } from '@/components/shared/SortableTh'
import { TwoLines } from '@/components/shared/two-lines'
import type { ColumnDef, HeadControls } from '@/components/shared/useTableControls'
import { colMinWidth } from '@/lib/tableWidths'
import { lockedRowProps, LOCKED_ROW_CLASS } from '@/lib/facilityLock'
import { cn } from '@/lib/utils'
import { TableSkeleton, useInitialSkeleton } from '@/components/ui/skeleton'

/**
 * The desktop table of every module list (Animales, Cultivos, Insumos...): same
 * font size, header, row height, borders, hover and selection colours everywhere.
 * Each module only decides its columns and what goes in each cell.
 */

/** Header cell without sort or filter; same box as `ThSortable`. */
export const TH_STATIC =
  'bg-background border-b border-border px-3 py-2.5 text-left text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground text-balance leading-tight'

/** Body cell padding shared by every column. */
export const TD = 'px-3 py-3 text-left'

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
  const initialSkeleton = useInitialSkeleton()
  if (initialSkeleton || loading)
    return <>{loadingState ?? <TableSkeleton className={className} />}</>
  if (isEmpty) {
    if (emptyState === null) return null
    return <>{emptyState ?? <EmptyState icon="search-x" title="Sin resultados" filtered />}</>
  }
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-auto border-collapse text-sm text-left [&_th]:text-left! [&_td]:text-left! [&_th]:border-r [&_th]:border-border/50 [&_th:last-child]:border-r-0 [&_td]:border-r [&_td]:border-border/40 [&_td:last-child]:border-r-0">
        {children}
      </table>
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
  className,
}: {
  label: string
  align?: 'left' | 'right' | 'center'
  className?: string
}) {
  return (
    <th className={cn(TH_STATIC, 'text-left', colMinWidth(label), className)}>
      <TwoLines text={label} />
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
  filtersVisible = true,
}: {
  columns: ColumnDef<T>[]
  /** `useTableControls`, or the sort and filter state of a list filtered by the server. */
  controls: HeadControls
  skip?: string[]
  /** Hides column filter triggers until the list explicitly exposes them. */
  filtersVisible?: boolean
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
              filterKind={filtersVisible ? c.filter : undefined}
              filterOpts={c.options ?? controls.options?.[c.key]}
              filterOptionLabels={c.optionLabels}
              filterTabs={controls.tabOptions?.[c.key]}
              filterSearch={c.search}
              filterFuture={c.future}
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

function extractCellText(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(extractCellText).join('')
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractCellText(node.props.children)
  }
  return ''
}

/**
 * Computes a CSS `min-width` (in `ch`) so `raw` wraps into at most 2 lines
 * without truncating or adding ellipsis. Returns `undefined` when the text
 * already fits in 1–2 lines naturally (1–2 short words).
 */
// eslint-disable-next-line react-refresh/only-export-components
export function twoLineMinWidth(raw: string): string | undefined {
  const text = raw.trim().replace(/\s+/g, ' ')
  if (!text) return undefined
  let spaces = 0
  let best = text.length
  for (let i = 0; i < text.length; i++) {
    if (text[i] === ' ') {
      spaces++
      const half = Math.max(i, text.length - i - 1)
      if (half < best) best = half
    }
  }
  if (spaces <= 1 && text.length <= 14) return undefined
  return `${Math.ceil(best * 0.95) + 1}ch`
}

/**
 * Wraps raw `<td>` cells so column width adapts to fit their content in at most
 * 2 balanced lines without truncating or adding ellipsis. Leaves `whitespace-nowrap`,
 * `colSpan`, `data-no-wrap-adapt`, and custom cell components untouched.
 */
function adaptRowCells(nodes: React.ReactNode): React.ReactNode {
  return React.Children.map(nodes, (node) => {
    if (!React.isValidElement(node)) return node
    if (node.type === React.Fragment) {
      const frag = node as React.ReactElement<{ children?: React.ReactNode }>
      return React.cloneElement(frag, undefined, adaptRowCells(frag.props.children))
    }
    if (node.type !== 'td') return node
    const td = node as React.ReactElement<
      React.TdHTMLAttributes<HTMLTableCellElement> & { 'data-no-wrap-adapt'?: boolean }
    >
    const { className, children, colSpan, 'data-no-wrap-adapt': noAdapt } = td.props
    if (colSpan || noAdapt || className?.includes('whitespace-nowrap')) return node
    if (typeof children === 'string')
      return React.cloneElement(td, undefined, <TwoLines text={children} />)
    const minWidth = twoLineMinWidth(extractCellText(children))
    return React.cloneElement(
      td,
      undefined,
      <span className="block text-balance" style={minWidth ? { minWidth } : undefined}>
        {children}
      </span>,
    )
  })
}

/**
 * Renders the body cells of a row in the exact order of `columns` (minus `skip`),
 * matching `ColumnHeads` by column key so headers and cells can never drift out of sync.
 */
export function ColumnCells<T, K extends string = string>({
  columns,
  skip = [],
  cells,
}: {
  columns: readonly ColumnDef<T>[]
  skip?: readonly string[]
  cells: Record<K, React.ReactNode>
}) {
  const cellMap = cells as Record<string, React.ReactNode>
  return (
    <>
      {columns
        .filter((c) => !skip.includes(c.key))
        .map((c) => (
          <React.Fragment key={c.key}>
            {adaptRowCells(cellMap[c.key] ?? <td className={TD}>-</td>)}
          </React.Fragment>
        ))}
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
    <th className="bg-background border-b border-border px-3 py-2.5 w-11">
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
      {adaptRowCells(children)}
    </tr>
  )
}

export {
  TypeChip,
  AnimalTypeChip,
  CropTypeChip,
  SupplyTypeChip,
  ProductionTypeChip,
} from '@/components/shared/type-chips'

/** Standard text cell: adapts column width to organize content in at most 2 lines without truncation. */
export function TextCell({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  if (typeof children === 'string')
    return (
      <td className={cn(TD, className)} data-no-wrap-adapt>
        <TwoLines text={children} />
      </td>
    )
  const minWidth = twoLineMinWidth(extractCellText(children))
  return (
    <td className={cn(TD, className)} data-no-wrap-adapt>
      <span className="block text-balance" style={minWidth ? { minWidth } : undefined}>
        {children}
      </span>
    </td>
  )
}

export function IdCell({
  children,
  dirty,
  className,
}: {
  children: React.ReactNode
  dirty?: boolean
  className?: string
}) {
  return (
    <td
      className={cn(
        TD,
        'w-px font-mono text-xs text-muted-foreground whitespace-nowrap',
        className,
      )}
    >
      <span className="inline-flex items-center">
        {children}
        <DirtyIndicator isDirty={dirty} />
      </span>
    </td>
  )
}

/** The name column: the type chip, then the name that opens the detail modal. */
export function NameCell({
  icon,
  name,
  code,
  detail,
  dirty,
  onOpen,
}: {
  icon?: React.ReactNode
  name: string
  /** Optional secondary code shown below the name (`font-mono text-xs`). */
  code?: string | null
  /** Optional extra line under the code (type, breed). */
  detail?: React.ReactNode
  dirty?: boolean
  /** Opens the record's detail; without it the name is plain text. */
  onOpen?: () => void
}) {
  return (
    <td className={cn(TD, 'w-px')}>
      <span className="flex items-center gap-3">
        {icon}
        <span className="flex flex-col">
          <span className="flex items-center">
            {onOpen ? (
              <button
                type="button"
                onClick={onOpen}
                className="font-semibold text-foreground hover:text-primary hover:underline underline-offset-2 cursor-pointer transition-colors duration-[120ms] text-left"
              >
                <TwoLines text={name} />
              </button>
            ) : (
              <TwoLines text={name} className="font-semibold text-foreground" />
            )}
            <DirtyIndicator isDirty={dirty} />
          </span>
          {code && (
            <span className="font-mono text-xs text-muted-foreground mt-0.5 whitespace-nowrap">
              {code}
            </span>
          )}
          {detail && <span className="mt-0.5 text-xs text-muted-foreground">{detail}</span>}
        </span>
      </span>
    </td>
  )
}

/** Formatted date cell: plain text, tabular numerals. A date's state (due, overdue) goes in its Estado column. */
export function DateCell({
  value,
  subtext,
  className,
}: {
  value: React.ReactNode
  subtext?: React.ReactNode
  className?: string
}) {
  return (
    <td className={cn(TD, 'whitespace-nowrap tabular-nums text-foreground', className)}>
      {value}
      {subtext && <span className="block text-[10px] opacity-75">{subtext}</span>}
    </td>
  )
}

/** Left-aligned quantity cell: plain text, tabular numerals, optional muted unit. */
export function QtyCell({
  value,
  unit,
  className,
}: {
  value: React.ReactNode
  unit?: React.ReactNode
  className?: string
}) {
  return (
    <td className={cn(TD, 'text-left tabular-nums whitespace-nowrap text-foreground', className)}>
      {value}
      {unit != null && unit !== '' && (
        <span className="ml-1 text-xs font-normal text-muted-foreground">{unit}</span>
      )}
    </td>
  )
}

/**
 * What a money figure means, each with its own bold colour: `income` (a sale, a
 * revenue), `expense` (a cost, a purchase, a loss), `positive` and `negative` (a
 * result that can go either way: profit, margin, balance).
 */
export type MoneyTone = 'income' | 'expense' | 'positive' | 'negative'

const MONEY_TONE: Record<MoneyTone, string> = {
  income: 'text-money-income',
  expense: 'text-money-expense',
  positive: 'text-money-positive',
  negative: 'text-money-negative',
}

/** `positive` above 0, `negative` below, none at 0 or without a value. */
// eslint-disable-next-line react-refresh/only-export-components
export function signedTone(n: number | null | undefined): MoneyTone | undefined {
  if (n == null || Number.isNaN(n) || n === 0) return undefined
  return n > 0 ? 'positive' : 'negative'
}

/**
 * A money (or margin) cell: bold, tabular, coloured by what the figure means.
 * Pass `tone` for a figure whose meaning is fixed, or `signed` with the raw
 * number for a result that can be positive or negative. An empty value ("-")
 * stays plain.
 */
export function MoneyCell({
  value,
  tone,
  signed,
  className,
}: {
  value: React.ReactNode
  tone?: MoneyTone
  signed?: number | null
  className?: string
}) {
  const empty = value == null || value === '' || value === '-'
  const resolved = tone ?? signedTone(signed)
  return (
    <td
      className={cn(
        TD,
        'text-left tabular-nums whitespace-nowrap',
        empty ? 'text-muted-foreground' : 'font-bold',
        !empty && (resolved ? MONEY_TONE[resolved] : 'text-foreground'),
        className,
      )}
    >
      {empty ? '-' : value}
    </td>
  )
}

/** Expandable notes cell shared across every module. */
export function NoteCell({
  note,
  onEdit,
  canWrite,
  maxWidthClass = 'max-w-[26rem]',
}: {
  note: string | null | undefined
  onEdit?: () => void
  canWrite?: boolean
  maxWidthClass?: string
}) {
  const raw = note?.trim() ?? ''
  const computed = raw ? twoLineMinWidth(raw) : canWrite && onEdit ? '14ch' : undefined
  const minWidth =
    computed && computed.endsWith('ch') && parseInt(computed, 10) > 42 ? '42ch' : computed
  return (
    <td className={cn(TD, maxWidthClass)} data-no-wrap-adapt>
      <div className="text-balance" style={minWidth ? { minWidth } : undefined}>
        <ExpandableNote note={note ?? null} onEdit={onEdit} canWrite={canWrite} />
      </div>
    </td>
  )
}

/** The Fecha creación column: the system timestamp as a date, `-` when the record has none yet. */
export function CreatedAtCell({ value }: { value?: string | null }) {
  return (
    <td className={cn(TD, 'whitespace-nowrap tabular-nums')}>
      {(value && formatCreatedAt(value)) || '-'}
    </td>
  )
}

export function ActionsCell({ children }: { children: React.ReactNode }) {
  return (
    <td className={cn(TD, 'text-left whitespace-nowrap')}>
      <div className="inline-flex items-center gap-1">{children}</div>
    </td>
  )
}

export type RowActionTone = 'default' | 'primary' | 'secondary' | 'danger'
export type RowActionModalVariant = 'primary' | 'secondary' | 'tertiary'

/**
 * One icon action of the Acciones column:
 * - `secondary` (amber): module-specific actions
 * - `primary` (green): edit action
 * - `danger` (red): delete action
 * Uses the design-system hover `Tooltip` at component level.
 */
export function RowAction({
  icon,
  label,
  title,
  danger = false,
  tone,
  disabled = false,
  disabledTip,
  loading = false,
  onClick,
}: {
  icon: string
  /** Accessible name ("Editar Lola"). */
  label: string
  /** Hover tooltip text (defaults to `label`). */
  title?: string
  danger?: boolean
  tone?: RowActionTone
  disabled?: boolean
  /** Hover tooltip shown when disabled. */
  disabledTip?: React.ReactNode
  loading?: boolean
  onClick: () => void
}) {
  const resolvedTone: RowActionTone = tone ?? (danger ? 'danger' : 'default')
  const tip = disabled ? (disabledTip ?? null) : (title ?? label)
  return (
    <Tooltip tip={tip} hoverOnly>
      <IconButton
        variant="ghost"
        size="sm"
        aria-label={label}
        disabled={disabled || loading}
        className={cn(
          resolvedTone === 'default' && 'text-foreground',
          resolvedTone === 'primary' &&
            'text-primary enabled:hover:bg-primary-50 enabled:hover:text-primary-700',
          resolvedTone === 'secondary' &&
            'text-accent enabled:hover:bg-accent-50 enabled:hover:text-accent-700',
          resolvedTone === 'danger' &&
            'text-destructive-900 enabled:hover:bg-destructive-100 enabled:hover:text-destructive-900',
        )}
        onClick={onClick}
      >
        <Icon
          name={loading ? 'loader-circle' : icon}
          size={16}
          className={loading ? 'animate-spin' : undefined}
        />
      </IconButton>
    </Tooltip>
  )
}

export interface RowActionItem {
  key: string
  icon: string
  /** Accessible name ("Editar Lola") and fallback modal button text. */
  label: string
  /** Hover tooltip in inline mode (defaults to `label`). */
  title?: string
  /** Explicit text in the overflow modal (defaults to `title ?? label`). */
  menuLabel?: string
  /** Button hierarchy inside the single-row overflow modal (right-to-left: primary, secondary, tertiary). */
  variant?: RowActionModalVariant
  danger?: boolean
  tone?: RowActionTone
  disabled?: boolean
  disabledTip?: React.ReactNode
  loading?: boolean
  onClick: () => void
}

export type StandardRowAction =
  | (() => void)
  | {
      label?: string
      title?: string
      menuLabel?: string
      disabled?: boolean
      disabledTip?: React.ReactNode
      loading?: boolean
      onClick: () => void
    }

function normalizeStandardAction(
  action: StandardRowAction | undefined,
  defaults: { key: string; icon: string; label: string; tone: RowActionTone; danger?: boolean },
): RowActionItem | null {
  if (!action) return null
  if (typeof action === 'function') {
    return {
      key: defaults.key,
      icon: defaults.icon,
      label: defaults.label,
      title: defaults.label,
      menuLabel: defaults.label,
      tone: defaults.tone,
      danger: defaults.danger,
      onClick: action,
    }
  }
  return {
    key: defaults.key,
    icon: defaults.icon,
    label: action.label ?? defaults.label,
    title: action.title ?? defaults.label,
    menuLabel: action.menuLabel ?? action.title ?? action.label ?? defaults.label,
    tone: defaults.tone,
    danger: defaults.danger,
    disabled: action.disabled,
    disabledTip: action.disabledTip,
    loading: action.loading,
    onClick: action.onClick,
  }
}

/**
 * Unified row actions for every module table and card:
 * - Fixed order: `[extra (module-specific)] → [edit] → [remove]`.
 * - Fixed colors: module-specific actions are amber (`secondary`), edit is green (`primary`), delete is red (`danger`).
 * - When there is more than 1 module-specific action, they collapse into an amber `⋮` menu
 *   (Popover on desktop, bottom sheet on mobile) showing each action's icon and label, while
 *   Edit and Delete remain inline.
 */
export function RowActions({
  extra = [],
  edit,
  remove,
  menuHeader,
  menuAriaLabel = 'Más acciones',
}: {
  /** Module-specific actions (rendered in amber before Edit and Delete; grouped in `⋮` when > 1). */
  extra?: RowActionItem[]
  /** Standard Edit action (`pencil`, green). */
  edit?: StandardRowAction
  /** Standard Delete action (`trash-2`, red). */
  remove?: StandardRowAction
  /** Optional header displayed at the top of the mobile bottom sheet menu. */
  menuHeader?: React.ReactNode
  /** Accessible label for the module-specific overflow menu trigger and menu role. */
  menuAriaLabel?: string
}) {
  const extraItems: RowActionItem[] = extra.map((it) => ({
    ...it,
    tone: it.tone ?? 'secondary',
  }))
  const editItem = normalizeStandardAction(edit, {
    key: 'edit',
    icon: 'pencil',
    label: 'Editar',
    tone: 'primary',
  })
  const removeItem = normalizeStandardAction(remove, {
    key: 'remove',
    icon: 'trash-2',
    label: 'Eliminar',
    tone: 'danger',
    danger: true,
  })

  if (extraItems.length === 0 && !editItem && !removeItem) return null

  return (
    <span className="inline-flex items-center gap-1">
      {extraItems.length === 1 && (
        <RowAction
          icon={extraItems[0].icon}
          label={extraItems[0].label}
          title={extraItems[0].title}
          tone={extraItems[0].tone}
          disabled={extraItems[0].disabled}
          disabledTip={extraItems[0].disabledTip}
          loading={extraItems[0].loading}
          onClick={extraItems[0].onClick}
        />
      )}
      {extraItems.length > 1 && (
        <RowActionsOverflowMenu
          items={extraItems}
          menuHeader={menuHeader}
          ariaLabel={menuAriaLabel}
        />
      )}
      {editItem && (
        <RowAction
          icon={editItem.icon}
          label={editItem.label}
          title={editItem.title}
          tone={editItem.tone}
          disabled={editItem.disabled}
          disabledTip={editItem.disabledTip}
          loading={editItem.loading}
          onClick={editItem.onClick}
        />
      )}
      {removeItem && (
        <RowAction
          icon={removeItem.icon}
          label={removeItem.label}
          title={removeItem.title}
          tone={removeItem.tone}
          danger
          disabled={removeItem.disabled}
          disabledTip={removeItem.disabledTip}
          loading={removeItem.loading}
          onClick={removeItem.onClick}
        />
      )}
    </span>
  )
}

function variantRank(v: RowActionModalVariant | undefined): number {
  if (v === 'primary') return 2
  if (v === 'secondary') return 1
  return 0
}

function resolveModalActions(
  items: RowActionItem[],
): (RowActionItem & { resolvedVariant: RowActionModalVariant })[] {
  const hasExplicit = items.some((it) => it.variant !== undefined)
  // Sort left-to-right from lowest priority to highest priority (rightmost = primary)
  const sorted = hasExplicit
    ? [...items].sort((a, b) => variantRank(a.variant) - variantRank(b.variant))
    : [...items]
  // Assign button styles right-to-left: rightmost = primary (green), 2nd = secondary (amber + white text), 3rd+ = tertiary
  return sorted.map((it, idx) => {
    const distFromRight = sorted.length - 1 - idx
    const resolvedVariant: RowActionModalVariant =
      distFromRight === 0 ? 'primary' : distFromRight === 1 ? 'secondary' : 'tertiary'
    return { ...it, resolvedVariant }
  })
}

function RowActionsOverflowMenu({
  items,
  menuHeader,
  ariaLabel,
}: {
  items: RowActionItem[]
  menuHeader?: React.ReactNode
  ariaLabel: string
}) {
  const [open, setOpen] = React.useState(false)
  const btnRef = React.useRef<HTMLSpanElement>(null)
  const close = React.useCallback(() => setOpen(false), [])
  const ordered = resolveModalActions(items)

  return (
    <>
      <span ref={btnRef} className="inline-flex">
        <Tooltip tip={open ? null : ariaLabel} hoverOnly>
          <IconButton
            variant="ghost"
            size="sm"
            aria-label={ariaLabel}
            aria-haspopup="dialog"
            aria-expanded={open}
            className="text-accent enabled:hover:bg-accent-50 enabled:hover:text-accent-700"
            onClick={() => setOpen((o) => !o)}
          >
            <Icon name="ellipsis-vertical" size={16} />
          </IconButton>
        </Tooltip>
      </span>

      <Popover
        open={open}
        anchor={btnRef}
        onClose={close}
        side="left"
        align="center"
        role="dialog"
        ariaLabel={ariaLabel}
        className="w-fit max-w-[calc(100vw-2rem)] rounded-xl p-2"
      >
        {menuHeader && <div className="mb-2 border-b border-border px-1 pb-2">{menuHeader}</div>}
        <ActionsBar
          onPick={close}
          actions={ordered.map((it) => ({
            key: it.key,
            label: it.menuLabel ?? it.title ?? it.label,
            icon: it.icon,
            variant: it.resolvedVariant,
            disabled: it.disabled,
            loading: it.loading,
            onClick: it.onClick,
          }))}
        />
      </Popover>
    </>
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
