import { useCallback, useMemo, useState } from 'react'
import type {
  ColFilterVal,
  FilterKind,
  FilterTab,
  NumberFormat,
  RangeFilter,
} from '@/components/shared/SortableTh'
import { todayInBogota } from '@/lib/dates'

/** What a column can be sorted and filtered by; `none` is a plain header (Notas, Acciones). */
export type ColumnFilter = FilterKind | 'none'

type CellValue = string | number | null | undefined

export interface ColumnFilterTabDef<T> {
  key: string
  label: string
  options?: string[]
  optionLabels?: Record<string, string>
  value: (row: T) => CellValue
}

/**
 * One column of a shared table. The value drives both the sort and the filter, so a
 * column filters what it shows: a number for `number`, a YYYY-MM-DD (or ISO) date for
 * `date`, the option for `list` and the text for `text`/`digits`. The kind also sets
 * the first sort direction (newest first for `date`, ascending for the rest) and the
 * alignment (`number` right).
 */
export interface ColumnDef<T> {
  key: string
  label: string
  filter: ColumnFilter
  value?: (row: T) => CellValue
  /** Options of a `list` filter; by default the distinct values of the rows. */
  options?: string[]
  /** Text of each `list` option, keyed by its value. */
  optionLabels?: Record<string, string>
  /** Optional internal tabs for a `list` filter (e.g. Tipo / ID). */
  tabs?: ColumnFilterTabDef<T>[]
  /** `false` drops the search box of a `list` filter (short fixed lists: Sexo, Rama). */
  search?: boolean
  /** Right-aligned header (figures). `number` columns are numeric by default. */
  numeric?: boolean
  rangeDecimals?: number
  /** `money` makes a `number` filter take COP amounts (2 decimals, `$`). */
  format?: NumberFormat
  maxDate?: string
  /** A `date` column of days still to come (Próxima dosis): its filter is not capped at today. */
  future?: boolean
  /** Direction of the first click on the header; by default `desc` for `date`, else `asc`. */
  sortFirst?: 'asc' | 'desc'
  align?: 'left' | 'right' | 'center'
  className?: string
}

/** A column header and how it is sorted and filtered. */
export const col = <T>(def: ColumnDef<T>): ColumnDef<T> => def

/**
 * A free-text column (Notas, a note of exit or closure, a void reason): a "Contiene" search
 * over the text, never a list of options, since no two notes repeat.
 */
export const notesCol = <T>(
  key: string,
  value: (row: T) => CellValue,
  label = 'Notas',
): ColumnDef<T> => ({ key, label, filter: 'text', value })

/** Acciones, the only column with no sort or filter. */
export const plainCol = <T>(
  key: string,
  label: string,
  align?: 'left' | 'right',
  className?: string,
): ColumnDef<T> => ({ key, label, filter: 'none', align, className })

export function isFilterActive(v: ColFilterVal | undefined): boolean {
  if (v == null) return false
  if (Array.isArray(v)) return v.length > 0
  if (typeof v === 'object') return !!((v as RangeFilter).min || (v as RangeFilter).max)
  return String(v).trim() !== ''
}

const norm = (v: CellValue) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()

function matches(kind: FilterKind, cell: CellValue, f: ColFilterVal): boolean {
  if (kind === 'text') return norm(cell).includes(norm(f as string).trim())
  if (kind === 'digits')
    return String(cell ?? '')
      .replace(/\D/g, '')
      .includes(String(f))
  if (kind === 'list') return (f as string[]).includes(String(cell ?? ''))
  const { min, max } = f as RangeFilter
  if (kind === 'number') {
    if (cell == null || cell === '') return false
    const n = Number(cell)
    if (min !== '' && n < Number(min)) return false
    if (max !== '' && n > Number(max)) return false
    return true
  }
  const raw = String(cell ?? '')
  // A timestamp (Fecha creación) falls on its Bogotá day, the one the cell shows.
  const day =
    raw.length > 10 && !Number.isNaN(Date.parse(raw))
      ? todayInBogota(new Date(raw))
      : raw.slice(0, 10)
  if (!day) return false
  if (min && day < min) return false
  if (max && day > max) return false
  return true
}

/**
 * The rows whose text holds every word of the search box, ignoring case and
 * accents: the one search of every module list. `text` gives the searchable text
 * of a row (its name, code, notes...).
 */
export function searchRows<T>(rows: T[], query: string, text: (row: T) => CellValue[]): T[] {
  const words = norm(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return rows
  return rows.filter((r) => {
    const hay = text(r).map(norm).join(' ')
    return words.every((w) => hay.includes(w))
  })
}

/** The searchable text of a row: what its text, digits and list columns show. */
export function columnSearchText<T>(columns: ColumnDef<T>[]): (row: T) => CellValue[] {
  const searchable = columns.filter(
    (c) =>
      (c.value || c.tabs?.length) &&
      (c.filter === 'text' || c.filter === 'digits' || c.filter === 'list'),
  )
  return (row) =>
    searchable.flatMap((c) => [
      ...(c.value ? [c.value(row)] : []),
      ...(c.tabs ? c.tabs.map((t) => t.value(row)) : []),
    ])
}

const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' })

function compare(a: CellValue, b: CellValue): number {
  const emptyA = a == null || a === ''
  const emptyB = b == null || b === ''
  if (emptyA || emptyB) return emptyA === emptyB ? 0 : emptyA ? 1 : -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return collator.compare(String(a), String(b))
}

/**
 * The rows a table shows under some filters and sort: the pure core of
 * `useTableControls`, for a figure that must agree with the table (summary cards
 * over a wider list).
 */
export function applyTableControls<T>(
  rows: T[],
  columns: ColumnDef<T>[],
  filters: Record<string, ColFilterVal>,
  sortKey: string | null,
  sortDir: 'asc' | 'desc',
): T[] {
  let out = rows
  for (const c of columns) {
    const f = filters[c.key]
    if (c.filter === 'none' || (!c.value && !c.tabs?.length) || !isFilterActive(f)) continue
    if (c.filter === 'list' && c.tabs && c.tabs.length > 0) {
      const sel = f as string[]
      out = out.filter((r) => c.tabs!.some((t) => sel.includes(String(t.value(r) ?? ''))))
      continue
    }
    const get = c.value!
    out = out.filter((r) => matches(c.filter as FilterKind, get(r), f))
  }
  const sortCol = columns.find((c) => c.key === sortKey && c.value)
  if (!sortCol) return out
  const get = sortCol.value!
  const dir = sortDir === 'asc' ? 1 : -1
  const empty = (v: CellValue) => v == null || v === ''
  return [...out].sort((a, b) => {
    const va = get(a)
    const vb = get(b)
    if (empty(va) || empty(vb)) return compare(va, vb)
    return compare(va, vb) * dir
  })
}

/**
 * Sort and per-column filters of a shared table. Give it the rows (already cut by any
 * search or chip of the page) and the columns; it returns the rows to show and the
 * props the header needs. Empty cells always sort last.
 */
export function useTableControls<T>(
  rows: T[],
  columns: ColumnDef<T>[],
  initialFilters: Record<string, ColFilterVal> = {},
  /** Order the table starts in and returns to when the sort is cleared. */
  defaultSort: { key: string; dir: 'asc' | 'desc' } | null = null,
) {
  const [filters, setFilters] = useState<Record<string, ColFilterVal>>(initialFilters)
  const [openFilter, setOpenFilter] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<string | null>(defaultSort?.key ?? null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(defaultSort?.dir ?? 'asc')
  const defaultKey = defaultSort?.key ?? null
  const defaultDir = defaultSort?.dir ?? 'asc'

  const onSort = useCallback(
    (key: string) => {
      if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
      else {
        setSortKey(key)
        const c = columns.find((c) => c.key === key)
        setSortDir(c?.sortFirst ?? (c?.filter === 'date' ? 'desc' : 'asc'))
      }
    },
    [sortKey, columns],
  )

  const setFilter = useCallback(
    (key: string, v: ColFilterVal) => setFilters((f) => ({ ...f, [key]: v })),
    [],
  )

  const clearSort = useCallback(() => {
    setSortKey(defaultKey)
    setSortDir(defaultDir)
  }, [defaultKey, defaultDir])

  const reset = useCallback(() => {
    setFilters({})
    setSortKey(defaultKey)
    setSortDir(defaultDir)
  }, [defaultKey, defaultDir])

  const options = useMemo(() => {
    const out: Record<string, string[]> = {}
    for (const c of columns) {
      if (c.filter !== 'list') continue
      out[c.key] =
        c.options ??
        [...new Set(rows.map((r) => String(c.value?.(r) ?? '')).filter(Boolean))].sort(
          collator.compare,
        )
    }
    return out
  }, [columns, rows])

  const tabOptions = useMemo(() => {
    const out: Record<string, FilterTab[]> = {}
    for (const c of columns) {
      if (c.filter !== 'list' || !c.tabs?.length) continue
      out[c.key] = c.tabs.map((t) => ({
        key: t.key,
        label: t.label,
        optionLabels: t.optionLabels,
        options:
          t.options ??
          [...new Set(rows.map((r) => String(t.value(r) ?? '')).filter(Boolean))].sort(
            collator.compare,
          ),
      }))
    }
    return out
  }, [columns, rows])

  const shown = useMemo(
    () => applyTableControls(rows, columns, filters, sortKey, sortDir),
    [rows, columns, filters, sortKey, sortDir],
  )

  const hasFilter = Object.values(filters).some(isFilterActive)

  return {
    rows: shown,
    filters,
    setFilter,
    setFilters,
    sortKey,
    sortDir,
    onSort,
    clearSort,
    openFilter,
    setOpenFilter,
    options,
    tabOptions,
    hasFilter,
    /** A filter or a sort is on: the page shows "Limpiar filtros". */
    isDirty: hasFilter || sortKey !== defaultKey || (sortKey !== null && sortDir !== defaultDir),
    reset,
  }
}

export type TableControls<T> = ReturnType<typeof useTableControls<T>>

/** What a header needs: the sort, the filters and which filter popover is open. */
export interface HeadControls {
  sortKey: string | null
  sortDir: 'asc' | 'desc'
  onSort: (key: string) => void
  filters: Record<string, ColFilterVal>
  setFilter: (key: string, v: ColFilterVal) => void
  openFilter: string | null
  setOpenFilter: (key: string | null) => void
  /** Options of the `list` columns that do not list their own. */
  options?: Record<string, string[]>
  /** Tab options for `list` columns with internal tabs. */
  tabOptions?: Record<string, FilterTab[]>
}
