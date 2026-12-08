import React, { useCallback, useRef, useState } from 'react'
import { TwoLines } from '@/components/shared/two-lines'
import { colMinWidth } from '@/lib/tableWidths'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { NumberInput } from '@/components/ui/number-input'
import { Popover } from '@/components/ui/popover'
import { SearchField } from '@/components/molecules/search-field'
import { cn } from '@/lib/utils'
import { todayInBogota } from '@/lib/dates'
import { DatePickerInput } from '@/components/shared/form-fields'
import { emptyFilterValue, hasFilterValue } from '@/components/shared/filterKinds'

export interface RangeFilter {
  min: string
  max: string
}
export type ColFilterVal = string | string[] | RangeFilter | null

/**
 * The column filter kinds, the one standard of every table and `FilterButton`:
 * - `text`: "Contiene", ignoring case and accents.
 * - `digits`: "Contiene", numbers only (phones, documents).
 * - `number`: Mínimo / Máximo, with the unit of the column (`format`: `$`, `%`, kg, ha, h, años).
 * - `date`: Desde / Hasta over the calendar, capped at today (Bogotá) unless `future` (Próxima
 *   dosis); `maxDate` sets another cap.
 * - `list`: a search box over the checkboxes of the options (`search: false` drops the box,
 *   for short fixed lists).
 */
export type FilterKind = 'text' | 'digits' | 'number' | 'date' | 'list'

/**
 * The unit of a `number` filter, drawn in its Mínimo / Máximo inputs like the form field of the
 * same figure: `money` (COP, 2 decimals, `$`), `percent` (%), `weight` (kg), `area` (ha),
 * `hours` (h), `years` (años). `plain` is a count or a quantity whose unit changes per row.
 */
export type NumberFormat = 'plain' | 'money' | 'percent' | 'weight' | 'area' | 'hours' | 'years'

const NUMBER_SUFFIX: Partial<Record<NumberFormat, string>> = {
  percent: '%',
  weight: 'kg',
  area: 'ha',
  hours: 'h',
  years: 'años',
}

export interface FilterTab {
  key: string
  label: string
  options: string[]
  optionLabels?: Record<string, string>
}

// ── FilterPanel ────────────────────────────────────────────────────────────
export interface FilterPanelProps {
  colLabel: string
  kind: FilterKind
  options?: string[]
  /** Text shown for each option of a `list` filter, keyed by the value it filters on. */
  optionLabels?: Record<string, string>
  /** Optional internal tabs for a `list` filter, each with its own options. */
  tabs?: FilterTab[]
  /** Whether a `list` filter shows its search box; `false` for short fixed lists. */
  search?: boolean
  value: ColFilterVal
  onChange: (v: ColFilterVal) => void
  onClose: () => void
  /** Decimals a `number` filter accepts (0 = whole numbers); `money` forces 2. */
  rangeDecimals?: number
  format?: NumberFormat
  /** Latest day a `date` filter accepts (YYYY-MM-DD); today by default. */
  maxDate?: string
  /** A `date` filter over days still to come (Próxima dosis): no cap at today. */
  future?: boolean
}

/** The body of a column filter: its control by kind plus Limpiar / Listo. */
export function FilterPanel({
  colLabel,
  kind,
  options = [],
  optionLabels,
  tabs,
  search = true,
  value,
  onChange,
  onClose,
  rangeDecimals = 0,
  format = 'plain',
  maxDate: maxDateProp,
  future = false,
}: FilterPanelProps) {
  const maxDate = future ? undefined : (maxDateProp ?? todayInBogota())
  const [pending, setPending] = React.useState<ColFilterVal>(() => value ?? emptyFilterValue(kind))
  const [query, setQuery] = React.useState('')
  const [activeTab, setActiveTab] = React.useState<string>(() => tabs?.[0]?.key ?? '')

  const commit = () => {
    onChange(pending)
    onClose()
  }
  const clear = () => {
    const e = emptyFilterValue(kind)
    setPending(e)
    onChange(e)
    onClose()
  }

  const titleCls = 'tc-eyebrow px-1.5 pt-1 pb-0.5'
  const fieldLabel = 'text-xs text-muted-foreground px-0.5'

  let content: React.ReactNode
  if (kind === 'text' || kind === 'digits') {
    const digits = kind === 'digits'
    content = (
      <>
        <p className={titleCls}>Contiene</p>
        <Input
          className="h-8 py-1 text-sm"
          autoFocus
          aria-label={`Filtrar ${colLabel}`}
          inputMode={digits ? 'numeric' : undefined}
          placeholder={digits ? 'Solo números' : 'Filtrar…'}
          value={(pending as string) || ''}
          onChange={(e) => setPending(digits ? e.target.value.replace(/\D/g, '') : e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
        />
      </>
    )
  } else if (kind === 'number') {
    const v = (pending as RangeFilter) || { min: '', max: '' }
    const money = format === 'money'
    const decimals = money ? 2 : rangeDecimals
    const suffix = NUMBER_SUFFIX[format]
    content = (
      <>
        <p className={titleCls}>{colLabel}</p>
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className={fieldLabel}>Mínimo</span>
            <NumberInput
              className="h-8 py-1 text-sm"
              decimals={decimals}
              prefix={money ? '$' : undefined}
              suffix={suffix}
              placeholder="Mín"
              aria-label={`${colLabel} mínimo`}
              value={v.min}
              onValueChange={(min) => setPending({ ...v, min })}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={fieldLabel}>Máximo</span>
            <NumberInput
              className="h-8 py-1 text-sm"
              decimals={decimals}
              prefix={money ? '$' : undefined}
              suffix={suffix}
              placeholder="Máx"
              aria-label={`${colLabel} máximo`}
              value={v.max}
              onValueChange={(max) => setPending({ ...v, max })}
            />
          </label>
        </div>
      </>
    )
  } else if (kind === 'date') {
    const v = (pending as RangeFilter) || { min: '', max: '' }
    content = (
      <>
        <p className={titleCls}>Rango de fechas</p>
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1">
            <span className={fieldLabel}>Desde</span>
            <DatePickerInput
              ariaLabel={`${colLabel} desde`}
              value={v.min}
              max={v.max || maxDate}
              onChange={(val) => setPending({ ...v, min: val })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className={fieldLabel}>Hasta</span>
            <DatePickerInput
              ariaLabel={`${colLabel} hasta`}
              value={v.max}
              min={v.min || undefined}
              max={maxDate}
              onChange={(val) => setPending({ ...v, max: val })}
            />
          </div>
        </div>
      </>
    )
  } else {
    const sel = Array.isArray(pending) ? pending : []
    const toggle = (opt: string) =>
      setPending(sel.includes(opt) ? sel.filter((s) => s !== opt) : [...sel, opt])
    const currentTab = tabs?.find((t) => t.key === activeTab) ?? tabs?.[0]
    const rawOptions = currentTab ? currentTab.options : options
    const activeOptions = [...new Set(rawOptions)]
    const activeLabels = currentTab?.optionLabels ?? optionLabels
    const labelOf = (opt: string) => activeLabels?.[opt] ?? opt
    const q = query.trim().toLowerCase()
    const shown = q
      ? activeOptions.filter((o) => labelOf(o).toLowerCase().includes(q))
      : activeOptions
    content = (
      <>
        <p className={titleCls}>{colLabel}</p>
        {tabs && tabs.length > 0 && (
          <div
            role="tablist"
            aria-label={`Categorías de ${colLabel}`}
            className="flex gap-1 rounded-lg bg-muted p-1"
          >
            {tabs.map((t) => {
              const isCurrent = t.key === currentTab?.key
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  onClick={() => {
                    setActiveTab(t.key)
                    setQuery('')
                  }}
                  className={cn(
                    'flex-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer',
                    isCurrent
                      ? 'bg-white text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {t.label}
                </button>
              )
            })}
          </div>
        )}
        {search && (
          <SearchField
            autoFocus
            className="h-8"
            value={query}
            placeholder="Buscar…"
            aria-label={`Buscar en ${colLabel}`}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
        <div className="max-h-52 overflow-y-auto flex flex-col">
          {shown.length === 0 ? (
            <p className="px-2 py-1.5 text-xs italic text-muted-foreground">
              {q ? 'Sin resultados' : 'Sin opciones disponibles'}
            </p>
          ) : (
            shown.map((opt) => (
              <Checkbox
                key={opt}
                checked={sel.includes(opt)}
                onCheckedChange={() => toggle(opt)}
                label={labelOf(opt)}
                className="px-2 py-1.5 rounded-md hover:bg-muted"
              />
            ))
          )}
        </div>
      </>
    )
  }

  return (
    <div className="flex min-w-[220px] flex-col gap-1.5 p-2.5">
      {content}
      <div className="flex justify-between border-t border-border pt-2 mt-1">
        <Button
          variant="ghost"
          size="sm"
          iconLeft={<Icon name="eraser" size={14} />}
          onClick={clear}
        >
          Limpiar
        </Button>
        <Button
          variant="primary"
          size="sm"
          iconLeft={<Icon name="check" size={14} />}
          onClick={commit}
        >
          Listo
        </Button>
      </div>
    </div>
  )
}

// ── FilterPopover ──────────────────────────────────────────────────────────
/** A `FilterPanel` hanging from its filter button. */
export function FilterPopover({
  open,
  anchor,
  ...panel
}: FilterPanelProps & { open: boolean; anchor: React.RefObject<HTMLElement | null> }) {
  return (
    <Popover
      open={open}
      anchor={anchor}
      onClose={panel.onClose}
      role="dialog"
      ariaLabel={`Filtrar ${panel.colLabel}`}
      className="rounded-xl"
    >
      <FilterPanel {...panel} />
    </Popover>
  )
}

// ── ThSortable ─────────────────────────────────────────────────────────────
export interface ThSortableProps {
  col: string
  label: string
  sortKey: string | null
  sortDir: 'asc' | 'desc'
  onSort: (k: string) => void
  filterKind?: FilterKind
  filterOpts?: string[]
  filterOptionLabels?: Record<string, string>
  filterTabs?: FilterTab[]
  filterSearch?: boolean
  /** A `date` filter over days still to come: no cap at today. */
  filterFuture?: boolean
  filterValue: ColFilterVal
  onFilterChange: (col: string, v: ColFilterVal) => void
  openFilter: string | null
  setOpenFilter: (k: string | null) => void
  numeric?: boolean
  rangeDecimals?: number
  numberFormat?: NumberFormat
  maxDate?: string
  className?: string
}

/** Sortable table header with an optional per-column filter. */
export function ThSortable({
  col,
  label,
  sortKey,
  sortDir,
  onSort,
  filterKind,
  filterOpts,
  filterOptionLabels,
  filterTabs,
  filterSearch,
  filterFuture,
  filterValue,
  onFilterChange,
  openFilter,
  setOpenFilter,
  numeric,
  rangeDecimals,
  numberFormat,
  maxDate,
  className,
}: ThSortableProps) {
  const isActive = sortKey === col
  const open = openFilter === col
  const btnRef = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpenFilter(null), [setOpenFilter])
  const active = hasFilterValue(filterKind, filterValue)

  return (
    <th
      className={cn(
        colMinWidth(label, { numeric, kind: filterKind }),
        'bg-background border-b border-border text-left',
        className,
      )}
    >
      <div className="relative inline-flex items-center gap-1 px-3 py-2.5">
        <button
          type="button"
          onClick={() => onSort(col)}
          className={cn(
            'inline-flex items-center gap-1.5 text-left text-2xs font-semibold uppercase tracking-[0.06em] cursor-pointer',
            'transition-colors duration-[120ms]',
            isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <TwoLines text={label} className="leading-tight" />
          <span className="inline-flex shrink-0 flex-col text-[9px] leading-[1]">
            <span className={isActive && sortDir === 'asc' ? 'opacity-100' : 'opacity-40'}>▲</span>
            <span className={isActive && sortDir === 'desc' ? 'opacity-100' : 'opacity-40'}>▼</span>
          </span>
        </button>

        {filterKind && (
          <>
            <button
              type="button"
              ref={btnRef}
              onClick={(e) => {
                e.stopPropagation()
                setOpenFilter(open ? null : col)
              }}
              aria-label={`Filtrar ${label}`}
              aria-expanded={open}
              className={cn(
                'w-5 h-5 rounded inline-flex items-center justify-center cursor-pointer',
                'transition-colors duration-[120ms]',
                active
                  ? 'text-accent-700 bg-accent-100'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <Icon name="filter" size={13} strokeWidth={1.8} />
            </button>
            {open && (
              <FilterPopover
                open
                anchor={btnRef}
                colLabel={label}
                kind={filterKind}
                options={filterOpts}
                optionLabels={filterOptionLabels}
                tabs={filterTabs}
                search={filterSearch}
                value={filterValue}
                rangeDecimals={rangeDecimals}
                format={numberFormat}
                maxDate={maxDate}
                future={filterFuture}
                onChange={(v) => onFilterChange(col, v)}
                onClose={close}
              />
            )}
          </>
        )}
      </div>
    </th>
  )
}

/**
 * A filter outside a table header: a pill with the filter icon and its label that
 * opens the same panel as the table columns, by the same kinds.
 */
export function FilterButton({
  label,
  kind,
  options,
  optionLabels,
  tabs,
  search,
  value,
  onChange,
  maxDate,
  future,
  rangeDecimals,
  numberFormat,
  className,
}: {
  label: string
  kind: FilterKind
  options?: string[]
  optionLabels?: Record<string, string>
  tabs?: FilterTab[]
  search?: boolean
  value: ColFilterVal
  onChange: (v: ColFilterVal) => void
  maxDate?: string
  future?: boolean
  rangeDecimals?: number
  numberFormat?: NumberFormat
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const btnRef = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  const active = hasFilterValue(kind, value)
  return (
    <div className={cn('relative shrink-0', className)}>
      <button
        type="button"
        ref={btnRef}
        aria-label={`Filtrar ${label}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold whitespace-nowrap cursor-pointer',
          'transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
          'max-md:h-12 max-md:rounded-xl',
          active
            ? 'border-accent-200 bg-accent-100 text-accent-700'
            : 'border-border bg-white text-muted-foreground hover:bg-muted hover:text-foreground',
        )}
      >
        <Icon name="filter" size={14} strokeWidth={1.8} />
        {label}
      </button>
      {open && (
        <FilterPopover
          open
          anchor={btnRef}
          colLabel={label}
          kind={kind}
          options={options}
          optionLabels={optionLabels}
          tabs={tabs}
          search={search}
          value={value}
          maxDate={maxDate}
          future={future}
          rangeDecimals={rangeDecimals}
          format={numberFormat}
          onChange={onChange}
          onClose={close}
        />
      )}
    </div>
  )
}
