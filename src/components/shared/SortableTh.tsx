import React, { useRef, useState } from 'react'
import { colMinWidth } from '@/lib/tableWidths'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { NumberInput } from '@/components/ui/number-input'
import { cn } from '@/lib/utils'
import { DatePickerInput } from './form-fields'

export interface RangeFilter {
  min: string
  max: string
}
export type ColFilterVal = string | string[] | RangeFilter | null
/** `digits` is a text filter that only takes numbers (phones, documents). */
export type FilterKind = 'text' | 'digits' | 'range' | 'multi' | 'daterange'

// ── FilterPopover ──────────────────────────────────────────────────────────
interface FilterPopoverProps {
  colLabel: string
  kind: FilterKind
  options?: string[]
  /** Text shown for each option of a `multi` filter, keyed by the value it filters on. */
  optionLabels?: Record<string, string>
  value: ColFilterVal
  onChange: (v: ColFilterVal) => void
  onClose: () => void
  rect: DOMRect | null
  /** Decimals the `range` inputs accept (0 = whole numbers). */
  rangeDecimals?: number
  /** Latest day a `daterange` accepts (YYYY-MM-DD), e.g. today for past events. */
  maxDate?: string
}

export function FilterPopover({
  colLabel,
  kind,
  options = [],
  optionLabels,
  value,
  onChange,
  onClose,
  rect,
  rangeDecimals = 0,
  maxDate,
}: FilterPopoverProps) {
  const emptyVal = (): ColFilterVal =>
    kind === 'text' || kind === 'digits' ? '' : kind === 'multi' ? [] : { min: '', max: '' }

  const [pending, setPending] = React.useState<ColFilterVal>(() => value ?? emptyVal())

  const commit = () => {
    onChange(pending)
    onClose()
  }
  const clear = () => {
    const e = emptyVal()
    setPending(e)
    onChange(e)
    onClose()
  }

  const titleCls = 'tc-eyebrow px-1.5 pt-1 pb-0.5'

  const foot = (
    <div className="flex justify-between border-t border-border pt-2 mt-1">
      <Button variant="ghost" size="sm" iconLeft={<Icon name="eraser" size={14} />} onClick={clear}>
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
  )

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
  } else if (kind === 'range') {
    const v = (pending as RangeFilter) || { min: '', max: '' }
    content = (
      <>
        <p className={titleCls}>{colLabel}</p>
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground px-0.5">Mínimo</span>
            <NumberInput
              className="h-8 py-1 text-sm"
              decimals={rangeDecimals}
              placeholder="Mín"
              value={v.min}
              onValueChange={(min) => setPending({ ...v, min })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground px-0.5">Máximo</span>
            <NumberInput
              className="h-8 py-1 text-sm"
              decimals={rangeDecimals}
              placeholder="Máx"
              value={v.max}
              onValueChange={(max) => setPending({ ...v, max })}
            />
          </div>
        </div>
      </>
    )
  } else if (kind === 'daterange') {
    const v = (pending as RangeFilter) || { min: '', max: '' }
    content = (
      <>
        <p className={titleCls}>Rango de fechas</p>
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground px-0.5">Desde</span>
            <DatePickerInput
              ariaLabel={`${colLabel} desde`}
              value={v.min}
              max={v.max || maxDate}
              onChange={(val) => setPending({ ...v, min: val })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground px-0.5">Hasta</span>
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
    content = (
      <>
        <p className={titleCls}>{colLabel}</p>
        <div className="max-h-52 overflow-y-auto flex flex-col">
          {options.map((opt) => (
            <Checkbox
              key={opt}
              checked={sel.includes(opt)}
              onCheckedChange={() => toggle(opt)}
              label={optionLabels?.[opt] ?? opt}
              className="px-2 py-1.5 rounded-md hover:bg-muted"
            />
          ))}
        </div>
      </>
    )
  }

  const box = (
    <div className="min-w-[220px] bg-white border border-border rounded-xl shadow-lg p-2.5 flex flex-col gap-1.5 animate-tc-fade-up">
      {content}
      {foot}
    </div>
  )

  if (!rect)
    return (
      <div style={{ position: 'absolute', top: '100%', left: 0, marginTop: 6, zIndex: 40 }}>
        {box}
      </div>
    )
  return createPortal(
    <div style={{ position: 'fixed', top: rect.bottom + 4, left: rect.left, zIndex: 9999 }}>
      {box}
    </div>,
    document.body,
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
  filterValue: ColFilterVal
  onFilterChange: (col: string, v: ColFilterVal) => void
  openFilter: string | null
  setOpenFilter: (k: string | null) => void
  numeric?: boolean
  /** Decimals the `range` filter inputs accept (0 = whole numbers). */
  rangeDecimals?: number
  /** Latest day the `daterange` filter accepts (YYYY-MM-DD). */
  maxDate?: string
  className?: string
}

/** Sortable table header with an optional per-column filter popover. */
export function ThSortable({
  col,
  label,
  sortKey,
  sortDir,
  onSort,
  filterKind,
  filterOpts,
  filterOptionLabels,
  filterValue,
  onFilterChange,
  openFilter,
  setOpenFilter,
  numeric,
  rangeDecimals,
  maxDate,
  className,
}: ThSortableProps) {
  const isActive = sortKey === col
  const open = openFilter === col
  const btnRef = useRef<HTMLButtonElement>(null)
  const [filterRect, setFilterRect] = useState<DOMRect | null>(null)
  const hasFilter =
    filterKind &&
    (((filterKind === 'text' || filterKind === 'digits') && !!filterValue) ||
      (filterKind === 'multi' && Array.isArray(filterValue) && filterValue.length > 0) ||
      ((filterKind === 'range' || filterKind === 'daterange') &&
        filterValue != null &&
        ((filterValue as RangeFilter).min || (filterValue as RangeFilter).max)))

  return (
    <th
      className={cn(
        colMinWidth(label, { numeric, kind: filterKind }),
        'bg-background border-b border-border',
        numeric ? 'text-right' : 'text-left',
        className,
      )}
    >
      <div className="relative inline-flex items-center gap-1 px-4 py-2.5">
        <button
          type="button"
          onClick={() => onSort(col)}
          className={cn(
            'inline-flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-[0.06em] cursor-pointer whitespace-nowrap',
            'transition-colors duration-[120ms]',
            isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {label}
          <span className="inline-flex flex-col text-[9px] leading-[1]">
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
                if (!open) setFilterRect(btnRef.current?.getBoundingClientRect() ?? null)
                setOpenFilter(open ? null : col)
              }}
              aria-label={`Filtrar ${label}`}
              className={cn(
                'w-5 h-5 rounded inline-flex items-center justify-center cursor-pointer',
                'transition-colors duration-[120ms]',
                hasFilter
                  ? 'text-accent-700 bg-accent-100'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <Icon name="filter" size={13} strokeWidth={1.8} />
            </button>
            {open && (
              <FilterPopover
                colLabel={label}
                kind={filterKind}
                options={filterOpts}
                optionLabels={filterOptionLabels}
                value={filterValue}
                rect={filterRect}
                rangeDecimals={rangeDecimals}
                maxDate={maxDate}
                onChange={(v) => onFilterChange(col, v)}
                onClose={() => setOpenFilter(null)}
              />
            )}
          </>
        )}
      </div>
    </th>
  )
}

function hasFilterValue(kind: FilterPopoverProps['kind'], v: ColFilterVal): boolean {
  if (v == null) return false
  if (kind === 'multi') return Array.isArray(v) && v.length > 0
  if (kind === 'range' || kind === 'daterange')
    return !!((v as RangeFilter).min || (v as RangeFilter).max)
  return String(v) !== ''
}

/**
 * A filter outside a table header: a pill with the filter icon and its label that
 * opens the same popover as the table columns (text, range, checkboxes or the
 * date range calendar).
 */
export function FilterButton({
  label,
  kind,
  options,
  value,
  onChange,
  maxDate,
  rangeDecimals,
  className,
}: {
  label: string
  kind: FilterPopoverProps['kind']
  options?: string[]
  value: ColFilterVal
  onChange: (v: ColFilterVal) => void
  maxDate?: string
  rangeDecimals?: number
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const btnRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const active = hasFilterValue(kind, value)
  return (
    <div className={cn('relative shrink-0', className)}>
      {open && <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />}
      <button
        type="button"
        ref={btnRef}
        aria-label={`Filtrar ${label}`}
        aria-expanded={open}
        onClick={() => {
          if (!open) setRect(btnRef.current?.getBoundingClientRect() ?? null)
          setOpen((o) => !o)
        }}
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
          colLabel={label}
          kind={kind}
          options={options}
          value={value}
          rect={rect}
          maxDate={maxDate}
          rangeDecimals={rangeDecimals}
          onChange={onChange}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  )
}
