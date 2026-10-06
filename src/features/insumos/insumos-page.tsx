import React, { useState, useMemo, useEffect, useRef } from 'react'
import {
  QTY_DECIMALS,
  fmtQty,
  parseQuantityText,
  quantityFromClean,
  roundQty,
} from '@/lib/quantity'
import { colMinWidth } from '@/lib/tableWidths'
import { TextAction } from '@/components/ui/text-action'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { Pagination } from '@/components/shared/Pagination'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NumberInput } from '@/components/ui/number-input'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { Badge } from '@/components/ui/badge'
import { Chip } from '@/components/ui/chip'
import { IconButton } from '@/components/ui/icon-button'
import { InputGroup } from '@/components/molecules/input-group'
import { Notice } from '@/components/molecules/notice'
import { PageHeader } from '@/components/molecules/page-header'
import { EmptyState } from '@/components/molecules/empty-state'
import { toneChip, type Tone } from '@/components/molecules/tones'
import { Segmented, Segment } from '@/components/molecules/segmented'
import { cn } from '@/lib/utils'
import type { Insumo, StockMovement } from '@/features/insumos/types'
import {
  importInsumos,
  adjustStock,
  getInsumos,
  getStockMovements,
  getAllStockMovements,
  invertStockMovement,
  deleteMovimiento,
  StockReason,
  STOCK_REASON_LABELS,
} from '@/features/insumos/insumosService'
import { fetchWithAuth } from '@/services/auth'
import { logCsvActivity, logCsvImport } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { syncAfterImport } from '@/lib/afterImport'
import { ExportButton } from '@/components/shared/ExportButton'
import { ImportButton } from '@/components/shared/ImportButton'
import { readImportFile } from '@/lib/importFile'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import type { GlobalMovement } from '@/features/insumos/insumosService'
import { MovimientosTable, MovimientosMobileCards } from '@/components/Insumos/MovimientosTable'
import { useInsumos } from '@/hooks/useInsumos'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import { useActiveFacility } from '@/context/facility-context'
import { useStampImportFacility } from '@/hooks/useWriteFacility'
import { useRole } from '@/hooks/useRole'
import { EXPORT_ROLE_BLOCKED_MSG } from '@/lib/plan'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { SuppliesSummaryCards } from '@/components/supplies/SuppliesSummaryCards'
import { SupplyDetailModal } from '@/components/supplies/SupplyDetailModal'
import { ExpandableNote } from '@/components/shared/ExpandableNote'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { getStockLevel, type StockLevel } from '@/features/insumos/stock'
import { resolveFacilityIdCSV } from '@/features/animales/animalesService'
import type { Facility } from '@/features/facilities/types'

type InsumoRow = Insumo & { _stock: StockLevel }

interface RangeFilter {
  min: string
  max: string
}
type ColFilterVal = string | string[] | RangeFilter | null
type FilterKind = 'text' | 'range' | 'daterange' | 'multi'

type ModalState =
  | { kind: 'new' }
  | { kind: 'edit'; row: Insumo }
  | { kind: 'delete'; row: Insumo }
  | { kind: 'stock'; row: Insumo }
  | { kind: 'history'; row: Insumo }
  | { kind: 'import' }
  | { kind: 'detail'; row: Insumo }
  | { kind: 'note'; row: Insumo }
  | { kind: 'bulk-delete' }

// ── Constants ──────────────────────────────────────────────────────────────
const _todayLocal = new Date()
const TODAY = `${_todayLocal.getFullYear()}-${String(_todayLocal.getMonth() + 1).padStart(2, '0')}-${String(_todayLocal.getDate()).padStart(2, '0')}`
const CATEGORIAS = [
  'Alimento',
  'Medicamento',
  'Vacuna',
  'Fertilizante',
  'Pesticida',
  'Combustible',
  'Forraje',
  'Semillas',
  'Limpieza',
  'Suplementos',
  'Otro',
]
const UNIDADES = ['L', 'kg', 'unidad', 'saco', 'caja', 'g', 'ml']
const STOCK_LEVELS: StockLevel[] = ['OK', 'Bajo', 'Crítico']
const CSV_HEADERS = [
  'ID',
  'Nombre',
  'Categoria',
  'Cantidad',
  'Minimo',
  'Unidad',
  'Proveedor',
  'UltimaCompra',
  'CostoUnitario',
  'Nota',
]

// ── Helpers ────────────────────────────────────────────────────────────────
function fmtDate(iso: string) {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-')
  return y && m && d ? `${d}/${m}/${y}` : '—'
}

function csvEscape(v: unknown) {
  const s = v == null ? '' : String(v)
  return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function toCSV(rows: Insumo[]) {
  const head = CSV_HEADERS.join(',')
  const body = rows
    .map((r) =>
      [
        r.id,
        r.nombre,
        r.categoria,
        r.cantidad,
        r.minimo,
        r.unidad,
        r.proveedor,
        r.ultimaCompra,
        r.unit_cost ?? '',
        r.nota ?? '',
      ]
        .map(csvEscape)
        .join(','),
    )
    .join('\n')
  return head + '\n' + body
}

function triggerDownload(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function parseCSV(text: string): string[][] {
  const rows: string[][] = []
  let cur: string[] = [],
    field = '',
    inQ = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else inQ = false
      } else field += c
    } else {
      if (c === '"') inQ = true
      else if (c === ',') {
        cur.push(field)
        field = ''
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++
        cur.push(field)
        rows.push(cur)
        cur = []
        field = ''
      } else field += c
    }
  }
  if (field.length || cur.length) {
    cur.push(field)
    rows.push(cur)
  }
  return rows.filter((r) => r.some((x) => x.trim()))
}

// ── CategoryPill ───────────────────────────────────────────────────────────
function CategoryPill({ value }: { value: string }) {
  const tones: Record<string, 'success' | 'warning' | 'info' | 'neutral'> = {
    Alimento: 'success',
    Medicamento: 'info',
    Vacuna: 'info',
    Fertilizante: 'success',
    Pesticida: 'warning',
    Combustible: 'warning',
    Forraje: 'success',
    Semillas: 'warning',
  }
  return (
    <Badge tone={tones[value] ?? 'neutral'} dot={false}>
      {value}
    </Badge>
  )
}

// ── StockPill ──────────────────────────────────────────────────────────────
function StockPill({ level }: { level: StockLevel }) {
  return (
    <Badge tone={level === 'OK' ? 'success' : level === 'Bajo' ? 'warning' : 'error'}>
      {level}
    </Badge>
  )
}

const STOCK_TONE: Record<StockLevel, { text: string; bar: string }> = {
  OK: { text: 'text-success-foreground', bar: 'bg-success' },
  Bajo: { text: 'text-warning-foreground', bar: 'bg-warning-dot' },
  Crítico: { text: 'text-destructive-900', bar: 'bg-destructive' },
}

function StockBar({ row }: { row: InsumoRow }) {
  const pct = row.minimo > 0 ? Math.min(100, (row.cantidad / (row.minimo * 2)) * 100) : 100
  return (
    <div className="h-1.5 w-full min-w-[60px] overflow-hidden rounded-pill bg-muted" aria-hidden>
      <div
        className={cn('h-full rounded-pill', STOCK_TONE[row._stock].bar)}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}

// ── DatePickerInput ────────────────────────────────────────────────────────
const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]
const DAY_NAMES_ES = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa', 'Do']

function DatePickerInput({
  value,
  onChange,
  max,
}: {
  value: string
  onChange: (v: string) => void
  max?: string
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const parsed = value ? new Date(value + 'T12:00:00') : null
  const today = new Date()
  const maxDate = max ? new Date(max + 'T12:00:00') : null
  const [viewYear, setVY] = useState(parsed?.getFullYear() ?? today.getFullYear())
  const [viewMonth, setVM] = useState(parsed?.getMonth() ?? today.getMonth())

  const openPicker = () => {
    setRect(triggerRef.current?.getBoundingClientRect() ?? null)
    if (parsed) {
      setVY(parsed.getFullYear())
      setVM(parsed.getMonth())
    }
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (
        !(e.target as Element)?.closest('[data-dp-drop]') &&
        !(e.target as Element)?.closest('[data-dp-trigger]')
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const canGoNext = !maxDate || new Date(viewYear, viewMonth + 1, 1) <= maxDate
  const prevMonth = () => {
    if (viewMonth === 0) {
      setVY((y) => y - 1)
      setVM(11)
    } else setVM((m) => m - 1)
  }
  const nextMonth = () => {
    if (!canGoNext) return
    if (viewMonth === 11) {
      setVY((y) => y + 1)
      setVM(0)
    } else setVM((m) => m + 1)
  }
  const firstDow = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array(firstDow).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]

  const selectDay = (day: number) => {
    const mm = String(viewMonth + 1).padStart(2, '0')
    const dd = String(day).padStart(2, '0')
    onChange(`${viewYear}-${mm}-${dd}`)
    setOpen(false)
  }

  const isSelected = (day: number) =>
    parsed?.getFullYear() === viewYear &&
    parsed?.getMonth() === viewMonth &&
    parsed?.getDate() === day
  const isToday = (day: number) =>
    today.getFullYear() === viewYear && today.getMonth() === viewMonth && today.getDate() === day
  const isDisabled = (day: number) => !!maxDate && new Date(viewYear, viewMonth, day) > maxDate
  const display = parsed
    ? `${String(parsed.getDate()).padStart(2, '0')}/${String(parsed.getMonth() + 1).padStart(2, '0')}/${parsed.getFullYear()}`
    : ''

  return (
    <div className="relative">
      <button
        type="button"
        ref={triggerRef}
        data-dp-trigger=""
        onClick={open ? () => setOpen(false) : openPicker}
        className={cn(
          'w-full h-10 px-3 border border-border rounded-lg text-md bg-white text-left flex items-center justify-between max-md:h-12 max-md:rounded-xl',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
        )}
      >
        <span className={display ? 'text-foreground' : 'text-muted-foreground'}>
          {display || 'DD/MM/AAAA'}
        </span>
        <Icon name="calendar" size={15} className="text-muted-foreground shrink-0 ml-2" />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-dp-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: rect.left,
              width: 280,
              zIndex: 9999,
            }}
            className="bg-card border border-border rounded-lg shadow-xl overflow-hidden animate-tc-fade-up"
          >
            <div className="flex items-center justify-between px-3 py-2 border-b border-border">
              <button
                type="button"
                onClick={prevMonth}
                className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
              >
                <Icon name="chevron-left" size={16} />
              </button>
              <span className="text-sm font-semibold text-foreground select-none">
                {MONTH_NAMES_ES[viewMonth]} {viewYear}
              </span>
              <button
                type="button"
                onClick={nextMonth}
                disabled={!canGoNext}
                className={cn(
                  'p-1 rounded transition-colors',
                  canGoNext
                    ? 'hover:bg-muted text-muted-foreground hover:text-foreground'
                    : 'text-muted-foreground/20 cursor-not-allowed',
                )}
              >
                <Icon name="chevron-right" size={16} />
              </button>
            </div>
            <div className="grid grid-cols-7 px-2 pt-2 pb-0.5">
              {DAY_NAMES_ES.map((d) => (
                <div
                  key={d}
                  className="text-center text-[11px] font-semibold text-muted-foreground py-1 select-none"
                >
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 px-2 pb-2 gap-y-0.5">
              {cells.map((day, i) =>
                day === null ? (
                  <div key={`e-${i}`} />
                ) : (
                  <button
                    key={day}
                    type="button"
                    disabled={isDisabled(day)}
                    onMouseDown={() => !isDisabled(day) && selectDay(day)}
                    className={cn(
                      'w-8 h-8 mx-auto rounded-full text-xs font-medium flex items-center justify-center transition-colors duration-[100ms] select-none',
                      isSelected(day) && 'bg-primary text-primary-foreground',
                      !isSelected(day) &&
                        isToday(day) &&
                        'border border-primary text-primary font-semibold',
                      !isSelected(day) &&
                        !isToday(day) &&
                        !isDisabled(day) &&
                        'text-foreground hover:bg-muted cursor-pointer',
                      isDisabled(day) && 'text-muted-foreground/30 cursor-not-allowed',
                    )}
                  >
                    {day}
                  </button>
                ),
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

// ── FilterPopover ──────────────────────────────────────────────────────────
function FilterPopover({
  colLabel,
  kind,
  options = [],
  optionLabels,
  value,
  onChange,
  onClose,
  rect,
}: {
  colLabel: string
  kind: FilterKind
  options?: string[]
  optionLabels?: Record<string, string>
  value: ColFilterVal
  onChange: (v: ColFilterVal) => void
  onClose: () => void
  rect: DOMRect | null
}) {
  const emptyVal = (): ColFilterVal =>
    kind === 'text' ? '' : kind === 'multi' ? [] : { min: '', max: '' }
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

  const finputCls =
    'w-full h-8 px-2.5 text-xs border border-border rounded-md bg-card text-foreground focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'
  const titleCls =
    'text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground px-1.5 pt-1 pb-0.5'

  const foot = (
    <div className="flex justify-between border-t border-border pt-2 mt-1">
      <button
        onClick={clear}
        className="text-xs font-semibold text-muted-foreground px-1.5 py-1 rounded hover:bg-muted cursor-pointer"
      >
        Limpiar
      </button>
      <button
        onClick={commit}
        className="text-xs font-semibold text-accent px-1.5 py-1 rounded hover:bg-accent/10 cursor-pointer"
      >
        Listo
      </button>
    </div>
  )

  let content: React.ReactNode
  if (kind === 'text') {
    content = (
      <>
        <p className={titleCls}>Contiene</p>
        <input
          autoFocus
          placeholder="Filtrar…"
          value={(pending as string) || ''}
          onChange={(e) => setPending(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
          className={finputCls}
        />
      </>
    )
  } else if (kind === 'range') {
    const v = (pending as RangeFilter) || { min: '', max: '' }
    content = (
      <>
        <p className={titleCls}>{colLabel}</p>
        <div className="flex gap-2">
          <NumberInput
            bare
            placeholder="Mín"
            value={v.min}
            onValueChange={(nv) => setPending({ ...v, min: nv })}
            className={finputCls}
          />
          <NumberInput
            bare
            placeholder="Máx"
            value={v.max}
            onValueChange={(nv) => setPending({ ...v, max: nv })}
            className={finputCls}
          />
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
            <span className="text-[11px] text-muted-foreground px-0.5">Desde</span>
            <DatePickerInput
              value={v.min}
              onChange={(val) => setPending({ ...v, min: val })}
              max={TODAY}
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-muted-foreground px-0.5">Hasta</span>
            <DatePickerInput
              value={v.max}
              onChange={(val) => setPending({ ...v, max: val })}
              max={TODAY}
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
    <div className="min-w-[220px] bg-card border border-border rounded-lg shadow-xl p-2.5 flex flex-col gap-1.5 animate-tc-fade-up">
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
interface ThSortableProps {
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
  className?: string
}

function ThSortable({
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
  className,
}: ThSortableProps) {
  const isActive = sortKey === col
  const open = openFilter === col
  const btnRef = useRef<HTMLButtonElement>(null)
  const [filterRect, setFilterRect] = useState<DOMRect | null>(null)
  const hasFilter =
    filterKind &&
    ((filterKind === 'text' && !!filterValue) ||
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
      <div className="relative inline-flex items-center gap-1 px-4 py-3.5">
        <button
          onClick={() => onSort(col)}
          className={cn(
            'inline-flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-[0.06em] cursor-pointer whitespace-nowrap transition-colors duration-[120ms]',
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
              ref={btnRef}
              onClick={(e) => {
                e.stopPropagation()
                if (!open) setFilterRect(btnRef.current?.getBoundingClientRect() ?? null)
                setOpenFilter(open ? null : col)
              }}
              aria-label={`Filtrar ${label}`}
              className={cn(
                'w-5 h-5 rounded inline-flex items-center justify-center cursor-pointer transition-colors duration-[120ms]',
                hasFilter
                  ? 'text-accent bg-accent-100'
                  : 'text-muted-foreground hover:bg-border hover:text-foreground',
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

// ── InsumoForm ─────────────────────────────────────────────────────────────
function ModalHeader({
  icon,
  tone = 'primary',
  title,
  subtitle,
  onClose,
}: {
  icon: string
  tone?: Tone
  title: React.ReactNode
  subtitle?: React.ReactNode
  onClose: () => void
}) {
  return (
    <div className="flex shrink-0 items-start gap-3.5 border-b border-border px-6 py-5">
      <span
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-lg',
          toneChip[tone],
        )}
      >
        <Icon name={icon} size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-xl font-bold leading-tight tracking-tight text-foreground">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      <IconButton variant="ghost" aria-label="Cerrar ventana" onClick={onClose}>
        <Icon name="x" size={16} />
      </IconButton>
    </div>
  )
}

function ModalFooter({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex shrink-0 justify-end gap-2.5 border-t border-border bg-background px-6 py-4 max-md:pb-6">
      {children}
    </div>
  )
}

const MODAL_SHELL =
  'bg-white rounded-2xl shadow-xl w-full max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden animate-tc-fade-up'
const MODAL_FULLSCREEN = 'max-md:h-dvh max-md:max-h-none max-md:rounded-none'
const FULLSCREEN_KINDS: ModalState['kind'][] = ['new', 'edit', 'import']

const MOBILE_FIELD = 'max-md:h-12 max-md:rounded-xl'

function Field({
  label,
  required,
  optional,
  className,
  children,
}: {
  label: React.ReactNode
  required?: boolean
  optional?: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <span className="text-sm font-semibold text-foreground">
        {label}
        {required && (
          <span aria-hidden="true" className="ml-0.5 text-accent">
            *
          </span>
        )}
        {optional && <span className="ml-1 font-normal text-muted-foreground">(opcional)</span>}
      </span>
      {children}
    </div>
  )
}

const TEXTAREA_CLS =
  'w-full min-h-10 resize-none rounded-lg border border-border bg-white px-3 py-2 text-md text-foreground placeholder:text-placeholder field-sizing-content transition-[border-color,box-shadow] duration-[120ms] focus:border-primary focus:outline-none focus:ring-[3px] focus:ring-ring max-md:rounded-xl'

function RequiredNote() {
  return (
    <p className="mt-3 flex items-center gap-1 text-xs text-muted-foreground">
      <span className="font-medium text-accent">*</span> Los campos marcados con asterisco son
      obligatorios.
    </p>
  )
}

type InsumoDraft = {
  _uuid: string
  id: string
  nombre: string
  categoria: string
  cantidad: string
  minimo: string
  unidad: string
  proveedor: string
  ultimaCompra: string
  unit_cost: string
  nota: string
}

function CustomSelect({
  value,
  options,
  onChange,
  triggerCls,
  placeholder,
  labelMap,
}: {
  value: string
  options: string[]
  onChange: (v: string) => void
  triggerCls?: string
  placeholder?: string
  labelMap?: Record<string, string>
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)

  const openMenu = () => {
    setRect(triggerRef.current?.getBoundingClientRect() ?? null)
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (
        !(e.target as Element)?.closest('[data-cs-drop]') &&
        !(e.target as Element)?.closest('[data-cs-trigger]')
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  return (
    <div className="relative">
      <button
        type="button"
        ref={triggerRef}
        data-cs-trigger=""
        onClick={open ? () => setOpen(false) : openMenu}
        className={cn(
          'w-full h-10 px-3 border border-border rounded-lg text-md text-foreground bg-white text-left flex items-center justify-between max-md:h-12 max-md:rounded-xl',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
          triggerCls,
        )}
      >
        <span className={!value && placeholder ? 'text-muted-foreground' : undefined}>
          {(value && labelMap?.[value]) || value || placeholder || ''}
        </span>
        <Icon
          name={open ? 'chevron-up' : 'chevron-down'}
          size={14}
          className="text-muted-foreground shrink-0 ml-2"
        />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-cs-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: rect.left,
              width: rect.width,
              zIndex: 9999,
            }}
            className="bg-white border border-border rounded-xl shadow-lg overflow-hidden animate-tc-fade-up"
          >
            <div className="overflow-y-auto max-h-[220px] py-1">
              {options.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onMouseDown={() => {
                    onChange(opt)
                    setOpen(false)
                  }}
                  className={cn(
                    'w-full text-left px-3 py-2 text-md flex items-center gap-2 transition-colors duration-[100ms]',
                    opt === value
                      ? 'bg-primary-50 text-primary font-semibold'
                      : 'text-foreground hover:bg-muted',
                  )}
                >
                  <span className="w-[14px] shrink-0">
                    {opt === value && <Icon name="check" size={13} className="text-primary" />}
                  </span>
                  {labelMap?.[opt] ?? opt}
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

function normalizeInsumoName(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ').normalize('NFD').replace(/[̀-ͯ]/g, '')
}

function nextInsumoId(existing: Insumo[]): string {
  const re = /^INS-(\d+)$/
  const max = existing.reduce((m, s) => {
    const match = s.id.match(re)
    return match ? Math.max(m, parseInt(match[1], 10)) : m
  }, 0)
  return `INS-${String(max + 1).padStart(3, '0')}`
}

function InsumoForm({
  title,
  sub,
  initial,
  existingInsumos = [],
  onCancel,
  onSave,
}: {
  title: string
  sub: string
  initial?: Insumo
  existingInsumos?: Insumo[]
  onCancel: () => void
  onSave: (a: Insumo) => void
}) {
  const [d, setD] = useState<InsumoDraft>(() =>
    initial
      ? {
          ...initial,
          cantidad: String(initial.cantidad),
          minimo: String(initial.minimo),
          unit_cost: String(initial.unit_cost ?? ''),
          nota: initial.nota ?? '',
        }
      : {
          _uuid: '',
          id: nextInsumoId(existingInsumos),
          nombre: '',
          categoria: 'Forraje',
          cantidad: '',
          minimo: '',
          unidad: 'kg',
          proveedor: '',
          ultimaCompra: '',
          unit_cost: '',
          nota: '',
        },
  )
  const initialRef = useRef(d)
  const set = (k: keyof InsumoDraft, v: string) => setD((p) => ({ ...p, [k]: v }))
  const isDuplicateName =
    d.nombre.trim().length > 0 &&
    existingInsumos.some(
      (s) =>
        s._uuid !== initial?._uuid &&
        normalizeInsumoName(s.nombre) === normalizeInsumoName(d.nombre),
    )
  const ultimaCompraFutura = !!d.ultimaCompra && d.ultimaCompra > TODAY
  const valid =
    d.id.trim() &&
    d.nombre.trim() &&
    d.categoria &&
    d.unidad &&
    d.cantidad !== '' &&
    d.minimo !== '' &&
    d.proveedor.trim() &&
    d.unit_cost !== '' &&
    d.ultimaCompra &&
    !isDuplicateName &&
    !ultimaCompraFutura
  const isDirty = JSON.stringify(d) !== JSON.stringify(initialRef.current)

  const sel = (key: keyof InsumoDraft, opts: string[]) => (
    <CustomSelect value={d[key] as string} options={opts} onChange={(v) => set(key, v)} />
  )

  return (
    <>
      <ModalHeader
        icon={initial ? 'pencil' : 'package-plus'}
        tone="info"
        title={title}
        subtitle={sub}
        onClose={onCancel}
      />
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-2">
          <InputGroup label="ID" required>
            <Input className={cn('font-mono', MOBILE_FIELD)} value={d.id} readOnly />
          </InputGroup>
          <InputGroup
            label="Nombre"
            required
            error={isDuplicateName ? 'Ya existe un insumo con ese nombre.' : undefined}
          >
            <Input
              className={MOBILE_FIELD}
              placeholder="Ej. Concentrado 18%"
              value={d.nombre}
              onChange={(e) => set('nombre', e.target.value)}
            />
          </InputGroup>
          <InputGroup label="Cantidad" required>
            <NumberInput
              className={MOBILE_FIELD}
              placeholder="100"
              decimals={QTY_DECIMALS}
              value={d.cantidad}
              onValueChange={(nv) => !initial && set('cantidad', nv)}
              readOnly={!!initial}
            />
          </InputGroup>
          {initial ? (
            <InputGroup label="Unidad" required>
              <Input className={MOBILE_FIELD} value={d.unidad} readOnly />
            </InputGroup>
          ) : (
            <Field label="Unidad" required>
              {sel('unidad', UNIDADES)}
            </Field>
          )}
          <Field label="Categoría" required>
            {sel('categoria', CATEGORIAS)}
          </Field>
          <InputGroup label="Mínimo (alerta)" required>
            <NumberInput
              className={MOBILE_FIELD}
              placeholder="20"
              decimals={QTY_DECIMALS}
              value={d.minimo}
              onValueChange={(nv) => set('minimo', nv)}
            />
          </InputGroup>
          <InputGroup label="Proveedor" required>
            <Input
              className={MOBILE_FIELD}
              placeholder="Ej. Solla"
              value={d.proveedor}
              onChange={(e) => set('proveedor', e.target.value)}
            />
          </InputGroup>
          <InputGroup label="Costo unitario (COP)" required>
            <NumberInput
              className={MOBILE_FIELD}
              placeholder="Ej. 15000 o 15000,50"
              value={d.unit_cost}
              onValueChange={(nv) => set('unit_cost', nv)}
            />
          </InputGroup>
          <Field label="Última compra" required>
            <DatePickerInput
              value={d.ultimaCompra}
              onChange={(v) => set('ultimaCompra', v)}
              max={TODAY}
            />
            {ultimaCompraFutura && (
              <p className="text-xs text-destructive">La fecha no puede ser futura.</p>
            )}
          </Field>
          <Field label="Notas" optional>
            <textarea
              className={TEXTAREA_CLS}
              rows={1}
              maxLength={500}
              placeholder="Observaciones sobre este insumo…"
              value={d.nota}
              onChange={(e) => set('nota', e.target.value)}
            />
            <span className="text-right text-xs text-muted-foreground">{d.nota.length}/500</span>
          </Field>
        </div>
        <RequiredNote />
      </div>
      <ModalFooter>
        <Button variant="secondary" iconLeft={<Icon name="x" size={15} />} onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          iconLeft={<Icon name="check" size={15} />}
          disabled={!valid || (!!initial && !isDirty)}
          onClick={() =>
            valid &&
            onSave({
              ...d,
              categoria: d.categoria as Insumo['categoria'],
              cantidad: quantityFromClean(d.cantidad) ?? 0,
              minimo: quantityFromClean(d.minimo) ?? 0,
              unit_cost: d.unit_cost === '' ? null : Number(d.unit_cost),
              nota: d.nota || null,
            })
          }
        >
          Guardar
        </Button>
      </ModalFooter>
    </>
  )
}

// ── StockAdjustForm ────────────────────────────────────────────────────────
function StockAdjustForm({
  row,
  onCancel,
  onSave,
}: {
  row: Insumo
  onCancel: () => void
  onSave: (payload: {
    tipo: 'entrada' | 'salida'
    cantidad: number
    nota: string
    reason: StockReason
  }) => void
}) {
  const [tipo, setTipo] = useState<'entrada' | 'salida'>('entrada')
  const [cant, setCant] = useState('')
  const [nota, setNota] = useState('')
  const reason = StockReason.AJUSTE_MANUAL
  const n = quantityFromClean(cant) ?? 0
  const newCantidad = roundQty(tipo === 'entrada' ? row.cantidad + n : row.cantidad - n)
  const valid = n > 0 && newCantidad >= 0

  return (
    <>
      <ModalHeader
        icon="arrow-left-right"
        tone="info"
        title={`Ajustar stock — ${row.nombre}`}
        subtitle={
          <>
            Stock actual:{' '}
            <strong>
              {fmtQty(row.cantidad)} {row.unidad}
            </strong>{' '}
            · Mínimo: {row.minimo} {row.unidad}
          </>
        }
        onClose={onCancel}
      />
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-2">
          <Field label="Tipo de movimiento" className="md:col-span-2">
            <Segmented
              value={tipo}
              onValueChange={(nv) => setTipo(nv as 'entrada' | 'salida')}
              fullWidth
            >
              <Segment value="entrada">
                <Icon name="plus" size={13} /> Entrada
              </Segment>
              <Segment value="salida">
                <Icon name="minus" size={13} /> Salida
              </Segment>
            </Segmented>
          </Field>
          <InputGroup label={`Cantidad (${row.unidad})`} required>
            <NumberInput
              className={MOBILE_FIELD}
              placeholder="0"
              decimals={QTY_DECIMALS}
              value={cant}
              onValueChange={(nv) => setCant(nv)}
            />
          </InputGroup>
          <InputGroup label="Resultado">
            <Input
              className={MOBILE_FIELD}
              disabled
              value={newCantidad < 0 ? '—' : `${fmtQty(newCantidad)} ${row.unidad}`}
            />
          </InputGroup>
          <InputGroup label="Motivo">
            <Input className={MOBILE_FIELD} disabled value={STOCK_REASON_LABELS[reason]} />
          </InputGroup>
          <InputGroup label="Nota" optional>
            <Input
              className={MOBILE_FIELD}
              placeholder="Ej. Compra a Solla, factura #1234"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
            />
          </InputGroup>
        </div>
        {n > 0 && newCantidad < 0 && (
          <Notice tone="warning" icon={<Icon name="triangle-alert" size={14} />} className="mt-3">
            La salida supera el stock disponible.
          </Notice>
        )}
        <RequiredNote />
      </div>
      <ModalFooter>
        <Button variant="secondary" iconLeft={<Icon name="x" size={15} />} onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          iconLeft={<Icon name={tipo === 'entrada' ? 'plus' : 'minus'} size={15} />}
          disabled={!valid}
          onClick={() => valid && onSave({ tipo, cantidad: n, nota, reason })}
        >
          Confirmar {tipo}
        </Button>
      </ModalFooter>
    </>
  )
}

// ── StockHistoryModal ──────────────────────────────────────────────────────
function StockHistoryModal({ row, onClose }: { row: Insumo; onClose: () => void }) {
  const [movements, setMovements] = useState<StockMovement[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getStockMovements(row._uuid)
      .then(setMovements)
      .catch((e) => setError(e instanceof Error ? e.message : 'Error al cargar historial'))
      .finally(() => setLoading(false))
  }, [row._uuid])

  function fmtDateTime(iso: string) {
    if (!iso) return '—'
    const d = new Date(iso)
    return d.toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })
  }

  const motivo = (m: StockMovement) =>
    m.reason ? (STOCK_REASON_LABELS[m.reason.trim()] ?? null) : null
  const userLabel = (m: StockMovement) => m.userFullName ?? m.userName ?? null

  return (
    <>
      <ModalHeader
        icon="history"
        tone="info"
        title="Historial de stock"
        subtitle={
          <>
            {row.nombre} · Stock actual:{' '}
            <strong>
              {fmtQty(row.cantidad)} {row.unidad}
            </strong>
          </>
        }
        onClose={onClose}
      />
      <div className="px-5 py-4 overflow-y-auto max-h-[520px]">
        {loading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-6 justify-center">
            <Icon name="loader-circle" size={15} className="animate-spin" /> Cargando historial...
          </div>
        )}
        {error && <p className="text-sm text-destructive py-4">{error}</p>}
        {!loading && !error && movements.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-10 text-muted-foreground">
            <Icon name="history" size={28} className="opacity-30" />
            <p className="text-sm">Sin movimientos registrados.</p>
          </div>
        )}
        {!loading && !error && movements.length > 0 && (
          <div className="flex flex-col divide-y divide-muted">
            {movements.map((m) => {
              const mv = motivo(m)
              const user = userLabel(m)
              const nota = m.nota || null
              const isEntrada = m.tipo === 'entrada'
              return (
                <div key={m.id} className="py-3 flex items-start gap-3">
                  {/* Icon dot */}
                  <div
                    className={cn(
                      'mt-0.5 shrink-0 w-7 h-7 rounded-full flex items-center justify-center',
                      isEntrada
                        ? 'bg-success-100 text-success-foreground'
                        : 'bg-destructive-100 text-destructive-900',
                    )}
                  >
                    <Icon
                      name={isEntrada ? 'arrow-down-to-line' : 'arrow-up-from-line'}
                      size={13}
                    />
                  </div>
                  {/* Main content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5">
                      <span
                        className={cn(
                          'text-sm font-semibold',
                          isEntrada ? 'text-success-foreground' : 'text-destructive-900',
                        )}
                      >
                        {isEntrada ? '+' : '-'}
                        {fmtQty(m.cantidad)} {row.unidad}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {m.cantidadAnterior} → {m.cantidadNueva} {row.unidad}
                      </span>
                    </div>
                    {mv && (
                      <div className="mt-0.5">
                        <Badge tone="neutral" dot={false}>
                          {mv}
                        </Badge>
                      </div>
                    )}
                    {nota && (
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        <span className="text-xs text-foreground/70 italic">"{nota}"</span>
                      </div>
                    )}
                  </div>
                  {/* Date + User */}
                  <div className="shrink-0 flex flex-col items-end gap-0.5">
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {fmtDateTime(m.createdAt)}
                    </span>
                    {user && (
                      <span className="text-xs text-muted-foreground whitespace-nowrap">
                        {user}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
      <ModalFooter>
        <Button variant="secondary" iconLeft={<Icon name="x" size={15} />} onClick={onClose}>
          Cerrar
        </Button>
      </ModalFooter>
    </>
  )
}

// ── ImportCSVModal ─────────────────────────────────────────────────────────
function ImportCSVModal({
  existingIds,
  facilities,
  onCancel,
  onImport,
}: {
  existingIds: string[]
  facilities: Pick<Facility, 'id' | 'name'>[]
  onCancel: () => void
  onImport: (rows: Insumo[]) => Promise<void>
}) {
  const [stage, setStage] = useState<'drop' | 'preview'>('drop')
  const [parsed, setParsed] = useState<{
    filename: string
    valid: Insumo[]
    invalid: Array<Insumo & { _error: string; _line: number }>
    errors: string[]
  } | null>(null)
  const [drag, setDrag] = useState(false)
  const [importing, setImporting] = useState(false)
  const [specsOpen, setSpecsOpen] = useState(false)
  const fileRef = React.useRef<HTMLInputElement>(null)

  const handleImport = async () => {
    if (!parsed || parsed.valid.length === 0) return
    setImporting(true)
    try {
      await onImport(parsed.valid)
    } finally {
      setImporting(false)
    }
  }

  const handleFile = (file: File) => {
    void readImportFile(file).then((res) => {
      if (!res.ok) {
        setParsed({ filename: file.name, valid: [], invalid: [], errors: [res.error] })
        setStage('preview')
        return
      }
      const text = res.text
      const rows = parseCSV(text)
      if (rows.length < 2) {
        setParsed({
          filename: file.name,
          valid: [],
          invalid: [],
          errors: ['El archivo está vacío o sin datos.'],
        })
        setStage('preview')
        return
      }
      const norm = (s: string) =>
        s
          .trim()
          .toLowerCase()
          .replace(
            /[áéíóú]/g,
            (m: string) =>
              (({ á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u' }) as Record<string, string>)[m] || m,
          )
      const hdr = rows[0].map(norm)
      const idx = (n: string) => hdr.indexOf(norm(n))
      const cId = idx('id'),
        cNom = idx('nombre'),
        cCat = idx('categoria')
      const cCant = idx('cantidad'),
        cMin = idx('minimo'),
        cUni = idx('unidad')
      const cProv = idx('proveedor'),
        cFecha = idx('ultimacompra'),
        cCosto = idx('costounitario'),
        cNota = idx('nota'),
        cSede = idx('sede')
      const errors: string[] = []
      if (cId < 0) errors.push("Falta columna 'ID'.")
      if (cNom < 0) errors.push("Falta columna 'Nombre'.")
      if (cCat < 0) errors.push("Falta columna 'Categoria'.")
      if (cCant < 0) errors.push("Falta columna 'Cantidad'.")
      if (cMin < 0) errors.push("Falta columna 'Minimo'.")
      if (cUni < 0) errors.push("Falta columna 'Unidad'.")
      if (cProv < 0) errors.push("Falta columna 'Proveedor'.")
      if (cFecha < 0) errors.push("Falta columna 'UltimaCompra'.")
      if (cCosto < 0) errors.push("Falta columna 'CostoUnitario'.")
      const seen = new Set(existingIds)
      const valid: Insumo[] = []
      const invalid: Array<Insumo & { _error: string; _line: number }> = []
      rows.slice(1).forEach((r, i) => {
        const id = (r[cId] || '').trim()
        const nombre = (r[cNom] || '').trim()
        const categoria = cCat >= 0 ? (r[cCat] || '').trim() : ''
        const sedeRaw = cSede >= 0 ? (r[cSede] || '').trim() : ''
        const facilityId = resolveFacilityIdCSV(sedeRaw, facilities)
        const insumo: Insumo = {
          _uuid: '',
          id,
          nombre,
          categoria: categoria as Insumo['categoria'],
          cantidad: cCant >= 0 ? (parseQuantityText(r[cCant]) ?? 0) : 0,
          minimo: cMin >= 0 ? (parseQuantityText(r[cMin]) ?? 0) : 0,
          unidad: cUni >= 0 ? (r[cUni] || 'unidad').trim() : 'unidad',
          proveedor: cProv >= 0 ? (r[cProv] || '').trim() : '',
          ultimaCompra: cFecha >= 0 ? (r[cFecha] || '').trim() : '',
          unit_cost:
            cCosto >= 0 ? Number(String(r[cCosto] || '').replace(/[^\d.-]/g, '')) || null : null,
          nota: cNota >= 0 ? (r[cNota] || '').trim() || null : null,
          // Left undefined when the CSV has no "Sede" column or the cell is
          // blank: the caller fills it with the active facility, same as a
          // manual create (see importInsumos in insumosService.ts).
          facility: sedeRaw ? (facilityId ?? undefined) : undefined,
        }
        const rawCant = cCant >= 0 ? String(r[cCant] || '').trim() : ''
        const rawMin = cMin >= 0 ? String(r[cMin] || '').trim() : ''
        const rawUni = cUni >= 0 ? String(r[cUni] || '').trim() : ''
        const rowErrors: string[] = []
        if (!nombre) rowErrors.push('Columna Nombre: vacío — requerido')
        if (!categoria) rowErrors.push('Columna Categoria: vacío — requerido')
        if (!rawCant) rowErrors.push('Columna Cantidad: vacío — requerido')
        if (!rawMin) rowErrors.push('Columna Minimo: vacío — requerido')
        if (rawCant && parseQuantityText(rawCant) === null)
          rowErrors.push(`Columna Cantidad: "${rawCant}" debe ser un número con máximo 3 decimales`)
        if (rawMin && parseQuantityText(rawMin) === null)
          rowErrors.push(`Columna Minimo: "${rawMin}" debe ser un número con máximo 3 decimales`)
        if (!rawUni) rowErrors.push('Columna Unidad: vacío — requerido')
        if (!insumo.proveedor) rowErrors.push('Columna Proveedor: vacío — requerido')
        if (!insumo.ultimaCompra) rowErrors.push('Columna UltimaCompra: vacío — requerido')
        if (insumo.unit_cost === null) rowErrors.push('Columna CostoUnitario: vacío — requerido')
        if (id && !/^INS-\d{3}$/.test(id))
          rowErrors.push(`ID "${id}" inválido — debe ser INS-NNN (ej: INS-001) o dejarse en blanco`)
        if (id && seen.has(id)) rowErrors.push(`ID "${id}" ya existe o está duplicado`)
        if (categoria && !CATEGORIAS.includes(categoria))
          rowErrors.push(
            `Categoría "${categoria}" no reconocida — esperado: ${CATEGORIAS.join(', ')}`,
          )
        if (insumo.ultimaCompra && insumo.ultimaCompra > TODAY)
          rowErrors.push(
            `UltimaCompra "${insumo.ultimaCompra}" es fecha futura — debe ser hoy o anterior`,
          )
        if (sedeRaw && facilityId === null)
          rowErrors.push(`Columna Sede: "${sedeRaw}" no coincide con ninguna sede`)
        if (rowErrors.length > 0) {
          invalid.push({ ...insumo, _error: rowErrors.join('; '), _line: i + 2 })
        } else {
          if (id) seen.add(id)
          valid.push(insumo)
        }
      })
      setParsed({ filename: file.name, valid, invalid, errors })
      setStage('preview')
    })
  }

  const template =
    CSV_HEADERS.join(',') +
    ',Sede' +
    '\nINS-001,Concentrado lechero 18%,Forraje,1500,500,kg,Solla,2025-01-15,15000,Proveedor de confianza,'

  return (
    <div
      className={cn(MODAL_SHELL, MODAL_FULLSCREEN, 'max-w-4xl')}
      onClick={(e) => e.stopPropagation()}
    >
      <ModalHeader
        icon="arrow-down"
        tone="primary"
        title="Importar insumos desde CSV o Excel"
        subtitle={
          <>
            Columnas requeridas: todas excepto Nota y Sede · opcional: Nota, Sede (nombre exacto de
            una sede existente; si se deja vacía se usa la sede activa).{' '}
            <TextAction
              onClick={() => triggerDownload('plantilla_insumos.csv', template)}
              icon={<Icon name="download" size={13} />}
            >
              Descargar plantilla
            </TextAction>
          </>
        }
        onClose={onCancel}
      />
      <div className="px-6 pt-4 pb-0 shrink-0">
        <button
          type="button"
          onClick={() => setSpecsOpen((v) => !v)}
          className="flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-accent transition-colors duration-[120ms] hover:text-accent-hover"
        >
          <span
            className={cn(
              'transition-transform duration-200 inline-block',
              specsOpen && 'rotate-90',
            )}
          >
            ▶
          </span>
          Ver especificaciones de columnas
        </button>
        <div
          className={cn(
            'grid transition-[grid-template-rows] duration-200 ease-in-out',
            specsOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
          )}
        >
          <div className="overflow-hidden">
            <div className="mb-1 mt-2 overflow-hidden overflow-x-auto rounded-xl border border-border text-xs">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b border-border bg-background text-muted-foreground">
                    <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">
                      Columna <span className="font-bold text-accent">*</span> oblig.
                    </th>
                    <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">Tipo</th>
                    <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">
                      Descripción · Ejemplo
                    </th>
                    <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">
                      Regla / Restricción
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    {
                      col: 'ID',
                      kind: 'exact' as const,
                      desc: 'Identificador único del insumo',
                      ex: 'INS-001',
                      note: 'Formato exacto: INS-NNN (3 dígitos) · Dejar en blanco = sistema genera · Único e irrepetible en el sistema',
                    },
                    {
                      col: 'Nombre',
                      kind: 'free' as const,
                      desc: 'Nombre del insumo',
                      ex: 'Concentrado 18%',
                      note: null,
                    },
                    {
                      col: 'Categoria',
                      kind: 'exact' as const,
                      desc: 'Categoría del insumo',
                      ex: 'Forraje',
                      note: `Exactamente uno de: ${CATEGORIAS.join(', ')}`,
                    },
                    {
                      col: 'Cantidad',
                      kind: 'exact' as const,
                      desc: 'Cantidad disponible en inventario',
                      ex: '1500',
                      note: 'Solo números — punto para decimales',
                    },
                    {
                      col: 'Minimo',
                      kind: 'exact' as const,
                      desc: 'Cantidad mínima de alerta',
                      ex: '500',
                      note: 'Solo números — punto para decimales',
                    },
                    {
                      col: 'Unidad',
                      kind: 'free' as const,
                      desc: 'Unidad de medida',
                      ex: 'kg',
                      note: null,
                    },
                    {
                      col: 'Proveedor',
                      kind: 'free' as const,
                      desc: 'Nombre del proveedor',
                      ex: 'Solla',
                      note: null,
                    },
                    {
                      col: 'UltimaCompra',
                      kind: 'exact' as const,
                      desc: 'Fecha de última compra',
                      ex: '2025-01-15',
                      note: 'Solo YYYY-MM-DD — no DD/MM/YYYY ni otro formato. No fechas futuras.',
                    },
                    {
                      col: 'CostoUnitario',
                      kind: 'exact' as const,
                      desc: 'Costo unitario del insumo (COP)',
                      ex: '15000',
                      note: 'Solo números — punto para decimales, sin símbolos',
                    },
                    {
                      col: 'Nota',
                      kind: 'free' as const,
                      desc: 'Observaciones sobre el insumo',
                      ex: 'Proveedor confiable',
                      note: null,
                    },
                    {
                      col: 'Sede',
                      kind: 'free' as const,
                      desc: 'Sede a la que pertenece el insumo',
                      ex: 'Bodega principal',
                      note: 'Opcional — nombre exacto de una sede existente; vacía usa la sede activa',
                    },
                  ].map(({ col, kind, desc, ex, note }, i) => (
                    <tr
                      key={col}
                      className={cn(
                        'border-b border-border last:border-0',
                        i % 2 === 0 ? 'bg-white' : 'bg-background',
                      )}
                    >
                      <td className="px-3 py-2 font-semibold text-foreground whitespace-nowrap">
                        {col}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <Badge tone={kind === 'free' ? 'info' : 'warning'} dot={false}>
                          {kind === 'free' ? 'texto libre' : 'formato específico'}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {desc} · ej: <span className="font-mono text-foreground">{ex}</span>
                      </td>
                      <td className="px-3 py-2">
                        {note ? (
                          <span className="font-medium text-warning-foreground">{note}</span>
                        ) : (
                          <span className="italic text-muted-foreground">Sin restricciones</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1">
        {stage === 'drop' && (
          <div
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault()
              setDrag(true)
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDrag(false)
              const f = e.dataTransfer.files?.[0]
              if (f) handleFile(f)
            }}
            className={cn(
              'cursor-pointer rounded-xl border-[1.5px] border-dashed px-5 py-10 text-center',
              'transition-[border-color,background-color] duration-[120ms]',
              drag
                ? 'border-primary bg-primary-50'
                : 'border-border-strong bg-background hover:border-primary hover:bg-primary-50',
            )}
          >
            <Icon name="arrow-down" size={28} className="mx-auto mb-2 text-muted-foreground" />
            <p className="mb-0.5 text-md font-semibold text-foreground">
              Arrastra tu CSV o Excel aquí
            </p>
            <p className="text-xs text-muted-foreground">
              o <span className="text-accent font-semibold">selecciona un archivo</span> desde tu
              equipo
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) handleFile(f)
              }}
            />
          </div>
        )}
        {stage === 'preview' && parsed && (
          <>
            <div className="mb-3.5 rounded-xl border border-accent-100 bg-accent-50 px-3.5 py-3 text-xs text-accent-700">
              Archivo: <strong className="text-accent-700">{parsed.filename}</strong> ·{' '}
              <strong className="text-accent-700">{parsed.valid.length}</strong> filas listas ·{' '}
              <strong className="text-accent-700">{parsed.invalid.length}</strong> con errores
              {parsed.errors.map((e, i) => (
                <div key={i} className="mt-1 text-destructive-900 flex items-center gap-1">
                  <Icon name="alert-triangle" size={12} />
                  {e}
                </div>
              ))}
            </div>
            <div className="max-h-72 overflow-auto rounded-xl border border-border">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-border bg-background">
                    <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold">#</th>
                    <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold">
                      Estado
                    </th>
                    {CSV_HEADERS.map((h) => (
                      <th
                        key={h}
                        className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[
                    ...parsed.valid.map((r) => ({ ...r, _ok: true, _error: '', _line: 0 })),
                    ...parsed.invalid.map((r) => ({ ...r, _ok: false })),
                  ].map((r, i) => (
                    <tr
                      key={i}
                      className={cn(
                        'border-b border-border last:border-0',
                        !r._ok && 'bg-destructive-100 text-destructive-900',
                      )}
                    >
                      <td className="px-2.5 py-1.5">{r._line || i + 2}</td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap max-w-xs">
                        {r._ok ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-success-foreground">
                            <Icon name="check" size={12} />
                            OK
                          </span>
                        ) : (
                          <div>
                            <span className="inline-flex items-center gap-1 font-semibold text-destructive-900">
                              <Icon name="x" size={12} />
                              Error
                            </span>
                            <p className="mt-0.5 break-words text-2xs leading-snug text-destructive-900">
                              {r._error}
                            </p>
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-1.5 font-mono">{r.id}</td>
                      <td className="px-2.5 py-1.5">{r.nombre}</td>
                      <td className="px-2.5 py-1.5">{r.categoria}</td>
                      <td className="px-2.5 py-1.5">{fmtQty(r.cantidad)}</td>
                      <td className="px-2.5 py-1.5">{r.minimo}</td>
                      <td className="px-2.5 py-1.5">{r.unidad}</td>
                      <td className="px-2.5 py-1.5">{r.proveedor}</td>
                      <td className="px-2.5 py-1.5">{r.ultimaCompra}</td>
                      <td className="px-2.5 py-1.5">{r.unit_cost != null ? r.unit_cost : '—'}</td>
                      <td className="px-2.5 py-1.5 break-words">{r.nota || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      <ModalFooter>
        <Button variant="secondary" iconLeft={<Icon name="x" size={15} />} onClick={onCancel}>
          Cancelar
        </Button>
        {stage === 'preview' && parsed && parsed.valid.length > 0 && (
          <Button
            variant="primary"
            iconLeft={<Icon name="arrow-down" size={15} />}
            disabled={importing}
            onClick={handleImport}
          >
            {importing
              ? 'Importando…'
              : `Importar ${parsed.valid.length} ${parsed.valid.length === 1 ? 'fila' : 'filas'}`}
          </Button>
        )}
      </ModalFooter>
    </div>
  )
}

// ── DeleteInsumoModal ──────────────────────────────────────────────────────
function DeleteInsumoModal({
  row,
  onCancel,
  onConfirm,
}: {
  row: Insumo
  onCancel: () => void
  onConfirm: () => void
}) {
  const [movCount, setMovCount] = useState<number | null>(null)

  useEffect(() => {
    getStockMovements(row._uuid)
      .then((m) => setMovCount(m.length))
      .catch(() => setMovCount(null))
  }, [row._uuid])

  return (
    <>
      <ModalHeader
        icon="trash-2"
        tone="danger"
        title="Eliminar insumo"
        subtitle="Esta acción no se puede deshacer."
        onClose={onCancel}
      />
      <div className="flex flex-1 flex-col gap-3 px-6 py-5">
        <p className="text-md leading-relaxed text-muted-foreground">
          ¿Seguro que quieres eliminar <strong>{row.nombre}</strong> ({row.id}) del inventario?
        </p>
        {movCount === null && (
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Icon name="loader-circle" size={12} className="animate-spin" /> Verificando
            referencias…
          </p>
        )}
        {movCount !== null && movCount > 0 && (
          <Notice
            tone="warning"
            icon={<Icon name="triangle-alert" size={15} className="shrink-0" />}
          >
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold">
                Este insumo tiene {movCount} movimiento{movCount !== 1 ? 's' : ''} de stock
                registrado{movCount !== 1 ? 's' : ''}.
              </span>
              <span className="text-xs">
                Se eliminarán todos sus movimientos. Los lotes de producción que lo referencien
                conservarán su historial.
              </span>
            </span>
          </Notice>
        )}
        {movCount === 0 && (
          <p className="text-xs text-muted-foreground">Sin movimientos de stock asociados.</p>
        )}
      </div>
      <ModalFooter>
        <Button variant="secondary" iconLeft={<Icon name="x" size={15} />} onClick={onCancel}>
          Cancelar
        </Button>
        <Button variant="danger" iconLeft={<Icon name="trash-2" size={15} />} onClick={onConfirm}>
          Eliminar
        </Button>
      </ModalFooter>
    </>
  )
}

// ── MovimientosTab ─────────────────────────────────────────────────────────
function MovimientosTab() {
  const { isAdmin, currentUserId, currentUserName } = useRole()
  // Same scope as the ScopeBadge above the tabs: the facility on screen, or
  // every facility when none is picked.
  const { facilityId } = useActiveFacility()
  const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(null)
  const [movements, setMovements] = useState<GlobalMovement[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [colFilters, setCols] = useState<Record<string, ColFilterVal>>({})
  const [openFilter, setOpenFilt] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [refreshKey, setRefreshKey] = useState(0)
  const [confirmInvert, setConfirmInvert] = useState<GlobalMovement | null>(null)
  const [invertBusy, setInvertBusy] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [actionMsg, setActionMsg] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)

  const showActionMsg = (text: string, kind: 'ok' | 'error' = 'ok') => {
    setActionMsg({ text, kind })
    setTimeout(() => setActionMsg(null), 3000)
  }

  function permError(e: unknown): string {
    const msg = e instanceof Error ? e.message : String(e)
    if (msg === '403' || msg.toLowerCase().includes('permis'))
      return 'No tienes permisos para esta acción'
    return msg
  }

  useEffect(() => {
    fetchWithAuth('/api/v1/auth/users/me/')
      .then((r) => (r.ok ? r.json() : null))
      .then((u: { email?: string } | null) => {
        if (u?.email) setCurrentUserEmail(u.email)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    setLoading(true)
    setError(null)
    getAllStockMovements(facilityId)
      .then(setMovements)
      .catch((e) => setError(e instanceof Error ? e.message : 'Error al cargar movimientos'))
      .finally(() => setLoading(false))
  }, [refreshKey, facilityId])

  const handleDelete = async (m: GlobalMovement) => {
    setDeletingId(m.id)
    try {
      const queued = await deleteMovimiento(m.id)
      setMovements((prev) => prev.filter((x) => x.id !== m.id))
      showActionMsg(
        queued
          ? 'Movimiento eliminado. Se aplicará al volver la conexión.'
          : 'Movimiento eliminado',
      )
    } catch (e) {
      showActionMsg(permError(e), 'error')
    } finally {
      setDeletingId(null)
    }
  }

  const doInvert = async (m: GlobalMovement) => {
    setInvertBusy(true)
    try {
      const queued = await invertStockMovement(m.id)
      setConfirmInvert(null)
      setRefreshKey((k) => k + 1)
      showActionMsg(
        queued
          ? 'Reversión guardada. Se aplicará al volver la conexión.'
          : 'Movimiento invertido correctamente',
      )
    } catch (e) {
      showActionMsg(permError(e), 'error')
    } finally {
      setInvertBusy(false)
    }
  }

  useEffect(() => {
    setPage(1)
  }, [colFilters, sortKey, sortDir])

  const setColFilter = (col: string, val: ColFilterVal) => setCols((f) => ({ ...f, [col]: val }))

  const onSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  const filtered = useMemo(() => {
    let rows = [...movements]

    const tipoF = colFilters['tipo'] as string[] | undefined
    if (tipoF?.length) rows = rows.filter((r) => tipoF.includes(r.tipo))

    const motivoF = colFilters['motivo'] as string[] | undefined
    if (motivoF?.length) rows = rows.filter((r) => motivoF.includes(r.reason ?? ''))

    const insumoF = colFilters['insumo'] as string | undefined
    if (insumoF?.trim())
      rows = rows.filter((r) => r.supplyName.toLowerCase().includes(insumoF.trim().toLowerCase()))

    const usuarioF = colFilters['usuario'] as string | undefined
    if (usuarioF?.trim()) {
      const q = usuarioF.trim().toLowerCase()
      rows = rows.filter((r) => (r.userFullName ?? r.userName ?? '').toLowerCase().includes(q))
    }

    const fechaF = colFilters['fecha'] as RangeFilter | undefined
    if (fechaF?.min) rows = rows.filter((r) => r.createdAt >= fechaF.min)
    if (fechaF?.max) rows = rows.filter((r) => r.createdAt <= fechaF.max + 'T23:59:59')

    if (sortKey) {
      rows.sort((a, b) => {
        let va: string | number = '',
          vb: string | number = ''
        if (sortKey === 'fecha') {
          va = a.createdAt
          vb = b.createdAt
        }
        if (sortKey === 'insumo') {
          va = a.supplyName
          vb = b.supplyName
        }
        if (sortKey === 'tipo') {
          va = a.tipo
          vb = b.tipo
        }
        if (sortKey === 'cantidad') {
          va = a.cantidad
          vb = b.cantidad
        }
        if (sortKey === 'motivo') {
          va = a.reason ?? ''
          vb = b.reason ?? ''
        }
        if (sortKey === 'usuario') {
          va = a.userFullName ?? a.userName ?? ''
          vb = b.userFullName ?? b.userName ?? ''
        }
        if (va < vb) return sortDir === 'asc' ? -1 : 1
        if (va > vb) return sortDir === 'asc' ? 1 : -1
        return 0
      })
    }
    return rows
  }, [movements, colFilters, sortKey, sortDir])

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)

  const hasFilter = Object.values(colFilters).some(
    (v) =>
      v &&
      (Array.isArray(v)
        ? v.length > 0
        : typeof v === 'object'
          ? (v as RangeFilter).min || (v as RangeFilter).max
          : !!v),
  )

  function fmtDateTime(iso: string) {
    if (!iso) return '—'
    const d = new Date(iso)
    const pad = (n: number) => String(n).padStart(2, '0')
    const MO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
    return `${d.getDate()} ${MO[d.getMonth()]} ${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  const thProps = {
    sortKey,
    sortDir,
    onSort,
    onFilterChange: setColFilter,
    openFilter,
    setOpenFilter: setOpenFilt,
  }

  if (loading)
    return <p className="py-6 text-center text-md text-muted-foreground">Cargando movimientos…</p>
  if (error) return <p className="py-6 text-md text-destructive">{error}</p>

  return (
    <div className="flex flex-col gap-3">
      {openFilter && <div className="fixed inset-0 z-30" onClick={() => setOpenFilt(null)} />}
      <div className="flex items-center gap-3 rounded-xl border border-accent-100 bg-accent-50 px-4 py-3 text-sm text-accent-700">
        <Icon name="info" size={16} className="shrink-0" />
        <div className="flex-1">
          <p>
            Registro de todas las entradas y salidas de stock — ajustes manuales, consumos por
            producción y aplicación de vacunas.
          </p>
          <p className="mt-0.5 text-xs opacity-80">
            {filtered.length !== movements.length
              ? `${filtered.length} de ${movements.length} movimientos`
              : `${movements.length} movimiento${movements.length !== 1 ? 's' : ''} en total`}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          iconLeft={<Icon name="x" size={14} />}
          disabled={!hasFilter}
          onClick={() => setCols({})}
          className="max-md:hidden"
        >
          Limpiar filtros
        </Button>
      </div>

      {movements.length === 0 ? (
        <EmptyState icon={<Icon name="history" size={22} />}>
          <p>Sin movimientos registrados.</p>
        </EmptyState>
      ) : (
        <>
          {/* Desktop */}
          <div className="hidden overflow-hidden rounded-xl border border-border md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-md">
                <thead>
                  <tr>
                    <ThSortable
                      col="insumo"
                      label="Insumo"
                      {...thProps}
                      filterKind="text"
                      filterValue={colFilters['insumo'] ?? null}
                    />
                    <ThSortable
                      col="tipo"
                      label="Tipo"
                      {...thProps}
                      filterKind="multi"
                      filterOpts={['entrada', 'salida']}
                      filterOptionLabels={{ entrada: 'Entrada', salida: 'Salida' }}
                      filterValue={colFilters['tipo'] ?? null}
                    />
                    <ThSortable
                      col="cantidad"
                      label="Cantidad"
                      {...thProps}
                      filterKind="range"
                      filterValue={colFilters['cantidad'] ?? null}
                      numeric
                    />
                    <th
                      className={cn(
                        'whitespace-nowrap border-b border-border bg-background px-4 py-3.5 text-right text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground',
                        colMinWidth('Anterior'),
                      )}
                    >
                      Anterior
                    </th>
                    <th
                      className={cn(
                        'whitespace-nowrap border-b border-border bg-background px-4 py-3.5 text-right text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground',
                        colMinWidth('Nuevo'),
                      )}
                    >
                      Nuevo
                    </th>
                    <ThSortable
                      col="motivo"
                      label="Motivo"
                      {...thProps}
                      filterKind="multi"
                      filterOpts={Object.values(StockReason)}
                      filterOptionLabels={STOCK_REASON_LABELS}
                      filterValue={colFilters['motivo'] ?? null}
                    />
                    <ThSortable
                      col="usuario"
                      label="Usuario"
                      {...thProps}
                      filterKind="text"
                      filterValue={colFilters['usuario'] ?? null}
                    />
                    <ThSortable
                      col="fecha"
                      label="Fecha"
                      {...thProps}
                      filterKind="daterange"
                      filterValue={colFilters['fecha'] ?? null}
                    />
                    <th
                      className={cn(
                        'whitespace-nowrap border-b border-border bg-background px-4 py-3.5 text-left text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground',
                        colMinWidth('Nota'),
                      )}
                    >
                      Nota
                    </th>
                    <th
                      className={cn(
                        'whitespace-nowrap border-b border-border bg-background px-4 py-3.5 text-center text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground',
                        colMinWidth('Acciones'),
                      )}
                    >
                      Acciones
                    </th>
                  </tr>
                </thead>
                <MovimientosTable
                  paginated={paginated}
                  filteredCount={filtered.length}
                  isAdmin={isAdmin}
                  currentUserId={currentUserId}
                  currentUserName={currentUserName}
                  currentUserEmail={currentUserEmail}
                  deletingId={deletingId}
                  fmtDateTime={fmtDateTime}
                  onInvert={setConfirmInvert}
                  onDelete={handleDelete}
                />
              </table>
            </div>
            {filtered.length > 0 && (
              <Pagination
                total={filtered.length}
                pageSize={pageSize}
                page={page}
                onPage={setPage}
                onPageSize={(s) => {
                  setPageSize(s)
                  setPage(1)
                }}
              />
            )}
          </div>

          {/* Mobile cards */}
          <div className="flex flex-col gap-2 md:hidden">
            <MovimientosMobileCards
              paginated={paginated}
              filteredCount={filtered.length}
              isAdmin={isAdmin}
              currentUserId={currentUserId}
              currentUserName={currentUserName}
              currentUserEmail={currentUserEmail}
              deletingId={deletingId}
              fmtDateTime={fmtDateTime}
              onInvert={setConfirmInvert}
              onDelete={handleDelete}
            />
            {filtered.length > 0 && (
              <Pagination
                total={filtered.length}
                pageSize={pageSize}
                page={page}
                onPage={setPage}
                onPageSize={(s) => {
                  setPageSize(s)
                  setPage(1)
                }}
              />
            )}
          </div>
        </>
      )}

      {confirmInvert &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-primary-900/40 p-4"
            onClick={() => {
              if (!invertBusy) setConfirmInvert(null)
            }}
          >
            <div className={cn(MODAL_SHELL, 'max-w-[440px]')} onClick={(e) => e.stopPropagation()}>
              <ModalHeader
                icon="arrow-left-right"
                tone="warning"
                title="¿Invertir movimiento?"
                onClose={() => {
                  if (!invertBusy) setConfirmInvert(null)
                }}
              />
              <div className="flex flex-col gap-2.5 px-6 py-5">
                <p className="text-md leading-relaxed text-muted-foreground">
                  Se creará{' '}
                  <strong>{confirmInvert.tipo === 'entrada' ? 'salida' : 'entrada'}</strong> de{' '}
                  <strong>
                    {fmtQty(confirmInvert.cantidad)} {confirmInvert.supplyUnit}
                  </strong>{' '}
                  para <strong>{confirmInvert.supplyName}</strong>.
                </p>
                {confirmInvert.tipo === 'entrada' &&
                  confirmInvert.supplyQty < confirmInvert.cantidad && (
                    <Notice tone="warning" icon={<Icon name="triangle-alert" size={14} />}>
                      Stock insuficiente — {confirmInvert.supplyQty} {confirmInvert.supplyUnit}{' '}
                      disponibles.
                    </Notice>
                  )}
              </div>
              <ModalFooter>
                <Button
                  variant="secondary"
                  iconLeft={<Icon name="x" size={15} />}
                  disabled={invertBusy}
                  onClick={() => setConfirmInvert(null)}
                >
                  Cancelar
                </Button>
                <Button
                  variant="primary"
                  iconLeft={<Icon name="arrow-left-right" size={15} />}
                  disabled={
                    invertBusy ||
                    (confirmInvert.tipo === 'entrada' &&
                      confirmInvert.supplyQty < confirmInvert.cantidad)
                  }
                  onClick={() => doInvert(confirmInvert)}
                >
                  {invertBusy ? 'Procesando…' : 'Confirmar inversión'}
                </Button>
              </ModalFooter>
            </div>
          </div>,
          document.body,
        )}

      {actionMsg &&
        createPortal(
          <div className="fixed right-6 top-6 z-[200] pointer-events-none">
            <div
              className={cn(
                'flex items-center gap-2.5 px-4 py-3 rounded-lg shadow-lg text-md text-white',
                actionMsg.kind === 'error' ? 'bg-destructive-900' : 'bg-primary-800',
              )}
            >
              <Icon name={actionMsg.kind === 'error' ? 'triangle-alert' : 'check'} size={16} />
              {actionMsg.text}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

// ── InsumosContent ─────────────────────────────────────────────────────────
const fmtCOP = (v?: number | null) => (v != null ? `$${Number(v).toLocaleString('es-CO')}` : '—')

function InsumosContent() {
  const { facilities, facilityId } = useActiveFacility()
  const stampFacility = useStampImportFacility()
  const { canWrite, canDelete, canExport, canImport } = useRole()
  const { csvImport: canImportCsv, csvExport: canExportCsv } = useModuleAccess()
  const { isBlocked, isReadOnly } = useTrialGuard()
  const [blockModal, setBlockModal] = useState(false)
  const [pastDueModal, setPastDueModal] = useState(false)
  const [showExportReq, setShowExportReq] = useState(false)
  const [exportBusy, setExportBusy] = useState(false)
  const guard = (action: () => void) => {
    if (isBlocked) {
      setBlockModal(true)
      return
    }
    if (isReadOnly) {
      setPastDueModal(true)
      return
    }
    action()
  }
  const hasActions = canWrite || canDelete
  const {
    insumos: data,
    loading,
    error: fetchError,
    create,
    update,
    remove,
    refetch,
    bulkDelete,
    patchNote,
  } = useInsumos()
  const [activeTab, setActiveTab] = useState<'inventario' | 'movimientos'>('inventario')
  const [searchParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [colFilters, setCols] = useState<Record<string, ColFilterVal>>({})
  const [openFilter, setOpenFilt] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [modal, setModal] = useState<ModalState | null>(null)
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [noteText, setNoteText] = useState('')
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const headerCheckRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const f = searchParams.get('filter')
    if (f === 'stock_bajo') setCols((prev) => ({ ...prev, _stock: ['Bajo'] }))
    else if (f === 'stock_low' || f === 'critico')
      setCols((prev) => ({ ...prev, _stock: ['Crítico'] }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    setPage(1)
  }, [query, colFilters])

  const showToast = (text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ text, kind })
    setTimeout(() => setToast(null), 3000)
  }

  const setColFilter = (col: string, val: ColFilterVal) => setCols((f) => ({ ...f, [col]: val }))

  const hasActiveFilter =
    query.trim() !== '' ||
    sortKey !== null ||
    Object.values(colFilters).some((v) => {
      if (!v) return false
      if (Array.isArray(v)) return v.length > 0
      if (typeof v === 'object')
        return (v as RangeFilter).min !== '' || (v as RangeFilter).max !== ''
      return String(v) !== ''
    })

  const clearAll = () => {
    setCols({})
    setQuery('')
    setSortKey(null)
    setSortDir('asc')
  }

  const filtered = useMemo(() => {
    let rows: InsumoRow[] = data.map((r) => ({ ...r, _stock: getStockLevel(r.cantidad, r.minimo) }))
    const q = query.trim().toLowerCase()
    if (q)
      rows = rows.filter((r) =>
        [
          r.id,
          r.nombre,
          r.categoria,
          r.proveedor,
          r.unidad,
          String(r.cantidad),
          String(r.minimo),
          fmtDate(r.ultimaCompra),
          r._stock,
        ].some((v) => v.toLowerCase().includes(q)),
      )
    Object.entries(colFilters).forEach(([col, val]) => {
      if (!val || (Array.isArray(val) && !val.length)) return
      if (col === 'nombre' || col === 'proveedor' || col === 'id') {
        const v = String(val).toLowerCase()
        rows = rows.filter((r) =>
          String((r as unknown as Record<string, unknown>)[col] || '')
            .toLowerCase()
            .includes(v),
        )
      } else if (col === 'categoria' || col === '_stock') {
        if (Array.isArray(val) && val.length)
          rows = rows.filter((r) =>
            val.includes(String((r as unknown as Record<string, unknown>)[col])),
          )
      } else if (col === 'cantidad' || col === 'minimo' || col === 'unit_cost') {
        const rf = val as RangeFilter
        const lo = rf.min !== '' ? Number(rf.min) : -Infinity
        const hi = rf.max !== '' ? Number(rf.max) : Infinity
        rows = rows.filter((r) => {
          const n = Number((r as unknown as Record<string, unknown>)[col] ?? 0)
          return n >= lo && n <= hi
        })
      } else if (col === 'ultimaCompra') {
        const rf = val as RangeFilter
        rows = rows.filter((r) => {
          const d = r.ultimaCompra || ''
          if (rf.min && d < rf.min) return false
          if (rf.max && d > rf.max) return false
          return true
        })
      }
    })
    if (sortKey) {
      rows = [...rows].sort((a, b) => {
        const getVal = (r: InsumoRow): number | string => {
          if (['cantidad', 'minimo', 'unit_cost'].includes(sortKey))
            return Number((r as unknown as Record<string, unknown>)[sortKey] ?? 0)
          return String((r as unknown as Record<string, unknown>)[sortKey] || '').toLowerCase()
        }
        const av = getVal(a),
          bv = getVal(b)
        if (av < bv) return sortDir === 'asc' ? -1 : 1
        if (av > bv) return sortDir === 'asc' ? 1 : -1
        return 0
      })
    }
    return rows
  }, [data, query, colFilters, sortKey, sortDir])

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)

  const allPageUuids = paginated.map((r) => r._uuid)
  const allSelectedOnPage =
    allPageUuids.length > 0 && allPageUuids.every((uuid) => selectedIds.has(uuid))
  const someSelectedOnPage = allPageUuids.some((uuid) => selectedIds.has(uuid))
  const headerIndeterminate = someSelectedOnPage && !allSelectedOnPage

  useEffect(() => {
    if (headerCheckRef.current) headerCheckRef.current.indeterminate = headerIndeterminate
  }, [headerIndeterminate])

  const toggleSelectAll = () => {
    if (allSelectedOnPage) {
      setSelectedIds((prev) => {
        const next = new Set(prev)
        allPageUuids.forEach((uuid) => next.delete(uuid))
        return next
      })
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev)
        allPageUuids.forEach((uuid) => next.add(uuid))
        return next
      })
    }
  }

  const toggleSelect = (uuid: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(uuid)) next.delete(uuid)
      else next.add(uuid)
      return next
    })
  }

  const confirmBulkDelete = async () => {
    const ids = [...selectedIds]
    setBulkDeleting(true)
    try {
      await bulkDelete(ids)
      setSelectedIds(new Set())
      setModal(null)
      showToast(`${ids.length} ${ids.length === 1 ? 'insumo eliminado' : 'insumos eliminados'}`)
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Error al eliminar', 'error')
    } finally {
      setBulkDeleting(false)
    }
  }

  const onSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  const thProps = {
    sortKey,
    sortDir,
    onSort,
    onFilterChange: setColFilter,
    openFilter,
    setOpenFilter: setOpenFilt,
  }

  if (loading)
    return (
      <div className="p-4 md:p-6 lg:p-8 flex flex-col gap-4 lg:gap-6 flex-1 min-h-0">
        <PageHeader
          title="Insumos"
          subtitle="Gestiona alimentos, medicamentos y suministros del inventario."
        />
        <SuppliesSummaryCards insumos={[]} loading />
      </div>
    )
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  const emptyState = (
    <EmptyState
      icon={<Icon name={data.length === 0 ? 'package' : 'search-x'} size={22} />}
      action={
        data.length === 0 ? (
          canWrite && (
            <Button
              variant="primary"
              iconLeft={<Icon name="plus" size={15} />}
              onClick={() => guard(() => setModal({ kind: 'new' }))}
            >
              Nuevo insumo
            </Button>
          )
        ) : (
          <Button
            variant="ghost"
            size="sm"
            iconLeft={<Icon name="x" size={14} />}
            onClick={clearAll}
          >
            Limpiar filtros
          </Button>
        )
      }
    >
      <p className="text-base font-semibold text-foreground">
        {data.length === 0 ? 'Sin insumos registrados' : 'Sin resultados'}
      </p>
      {data.length === 0 && <p>Agrega tu primer insumo para comenzar.</p>}
    </EmptyState>
  )

  const searchBox = (
    <Input
      className="h-9 max-md:h-12 max-md:rounded-xl"
      iconLeft={<Icon name="search" size={16} />}
      placeholder="Buscar insumo, proveedor o categoría…"
      value={query}
      onChange={(e) => setQuery((e.target as HTMLInputElement).value)}
    />
  )

  return (
    <div className="p-4 lg:p-6 flex flex-col gap-4 lg:gap-6 flex-1 min-h-0">
      {openFilter && <div className="fixed inset-0 z-30" onClick={() => setOpenFilt(null)} />}

      <PageHeader
        eyebrow={<ScopeBadge />}
        title="Insumos"
        subtitle="Gestiona alimentos, medicamentos y suministros del inventario."
        actions={
          activeTab === 'inventario' ? (
            <>
              {canImport && canImportCsv && (
                <ImportButton onClick={() => guard(() => setModal({ kind: 'import' }))} />
              )}
              {canExportCsv && (
                <ExportButton
                  disabled={filtered.length === 0 || exportBusy}
                  onClick={async () => {
                    if (isBlocked) {
                      setBlockModal(true)
                      return
                    }
                    if (isReadOnly) {
                      setPastDueModal(true)
                      return
                    }
                    if (!canExport) {
                      showToast(EXPORT_ROLE_BLOCKED_MSG, 'error')
                      return
                    }
                    const doExport = async () => {
                      setExportBusy(true)
                      try {
                        triggerDownload(
                          `insumos_${new Date().toISOString().slice(0, 10)}.csv`,
                          toCSV(filtered),
                        )
                        showToast(`Exportadas ${filtered.length} filas a CSV`)
                        logCsvActivity('exportacion', 'insumos', filtered.length)
                      } finally {
                        setExportBusy(false)
                      }
                    }
                    // Same request/check/consume flow for every role, admin
                    // included: an admin auto-approving their own request
                    // skipped the backend's actual approval gate (audit
                    // 2.13 follow-up).
                    setExportBusy(true)
                    const { approved, id } = await checkExportApproval('insumos')
                    setExportBusy(false)
                    if (!approved) {
                      setShowExportReq(true)
                      return
                    }
                    await doExport()
                    if (id) consumeExportApproval(id)
                  }}
                />
              )}
              {canWrite && (
                <Button
                  variant="primary"
                  size="md"
                  iconLeft={<Icon name="plus" size={15} />}
                  className="max-md:hidden"
                  onClick={() => guard(() => setModal({ kind: 'new' }))}
                >
                  Nuevo insumo
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      {activeTab === 'inventario' && <SuppliesSummaryCards insumos={data} loading={false} />}

      <div className="flex flex-col gap-4 md:gap-0 md:overflow-hidden md:rounded-xl md:border md:border-border md:bg-white">
        <div className="flex flex-col gap-3 md:border-b md:border-border md:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented
              ariaLabel="Sección de insumos"
              value={activeTab}
              onValueChange={(nv) => setActiveTab(nv as 'inventario' | 'movimientos')}
              className="max-md:w-full max-md:rounded-xl"
            >
              <Segment value="inventario">
                <Icon name="rows-3" size={15} /> Inventario
              </Segment>
              <Segment value="movimientos">
                <Icon name="history" size={15} /> Movimientos
              </Segment>
            </Segmented>
            {activeTab === 'inventario' && (
              <div className="flex flex-wrap items-center gap-2 max-md:w-full">
                {selectedIds.size > 0 && (
                  <Badge tone="info" dot={false}>
                    {selectedIds.size} {selectedIds.size === 1 ? 'seleccionado' : 'seleccionados'}
                  </Badge>
                )}
                {selectedIds.size > 0 && canDelete && (
                  <Button
                    variant="danger"
                    size="sm"
                    iconLeft={<Icon name="trash-2" size={14} />}

                    onClick={() => setModal({ kind: 'bulk-delete' })}
                  >
                    <span>
                      Eliminar {selectedIds.size} {selectedIds.size === 1 ? 'insumo' : 'insumos'}
                    </span>
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  iconLeft={<Icon name="x" size={14} />}
                  disabled={!hasActiveFilter}
                  onClick={clearAll}
                >
                  Limpiar filtros
                </Button>

                <div className="min-w-0 flex-1 md:w-[280px] md:flex-none">{searchBox}</div>
              </div>
            )}
          </div>
          {activeTab === 'inventario' && (
            <>
              {/* ── Category chips ───────────────────────────────────────────── */}
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0">
                <Chip
                  active={!((colFilters.categoria as string[] | undefined)?.length ?? 0)}
                  className="max-md:h-9"
                  onClick={() => setColFilter('categoria', null)}
                >
                  Todas
                </Chip>
                {CATEGORIAS.map((c) => {
                  const active =
                    (colFilters.categoria as string[] | undefined)?.includes(c) ?? false
                  return (
                    <Chip
                      key={c}
                      active={active}
                      className="max-md:h-9"
                      onClick={() => {
                        const cur = (colFilters.categoria as string[]) ?? []
                        setColFilter('categoria', active ? cur.filter((x) => x !== c) : [...cur, c])
                      }}
                    >
                      {c}
                    </Chip>
                  )
                })}
              </div>

              {/* ── Mobile filters (< lg) ─────────────────────────────────────── */}
              <div className="flex flex-col gap-2 lg:hidden">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-0.5 text-xs font-semibold text-muted-foreground">Stock:</span>
                  {STOCK_LEVELS.map((lv) => {
                    const active =
                      (colFilters._stock as string[] | undefined)?.includes(lv) ?? false
                    return (
                      <Chip
                        key={lv}
                        active={active}
                        onClick={() => {
                          const cur = (colFilters._stock as string[]) ?? []
                          setColFilter(
                            '_stock',
                            active ? cur.filter((x) => x !== lv) : [...cur, lv],
                          )
                        }}
                      >
                        {lv}
                      </Chip>
                    )
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="mr-0.5 text-xs font-semibold text-muted-foreground">
                      Nombre:
                    </span>
                    <Chip
                      active={sortKey === 'nombre'}
                      onClick={() => {
                        if (sortKey === 'nombre' && sortDir === 'desc') {
                          setSortKey(null)
                          setSortDir('asc')
                        } else onSort('nombre')
                      }}
                    >
                      <Icon name="arrow-up-down" size={12} />
                      {sortKey === 'nombre' ? (sortDir === 'asc' ? 'A → Z' : 'Z → A') : 'Sin orden'}
                    </Chip>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="mr-0.5 text-xs font-semibold text-muted-foreground">
                      Fecha:
                    </span>
                    <Chip
                      active={sortKey === 'ultimaCompra'}
                      onClick={() => {
                        if (sortKey === 'ultimaCompra' && sortDir === 'desc') {
                          setSortKey(null)
                          setSortDir('asc')
                        } else onSort('ultimaCompra')
                      }}
                    >
                      <Icon name="calendar" size={12} />
                      {sortKey === 'ultimaCompra'
                        ? sortDir === 'asc'
                          ? 'Ant. → Rec.'
                          : 'Rec. → Ant.'
                        : 'Sin orden'}
                    </Chip>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {activeTab === 'movimientos' && (
          <div key="movimientos" className="animate-tc-fade-up flex flex-col md:p-4">
            <MovimientosTab />
          </div>
        )}

        {activeTab === 'inventario' && (
          <div key="inventario" className="animate-tc-fade-up flex min-h-0 flex-1 flex-col">
            {/* ── Mobile card list (< lg) ────────────────────────────────────── */}
            <div className="flex flex-col gap-3 md:p-4 lg:hidden">
              {filtered.length === 0 ? (
                emptyState
              ) : (
                <>
                  {paginated.map((r) => (
                    <div
                      key={r._uuid}
                      className={cn(
                        'rounded-xl border bg-white p-3.5',
                        r._stock === 'Crítico'
                          ? 'border-destructive-300 bg-destructive-100/40'
                          : 'border-border',
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setModal({ kind: 'detail', row: r })}
                            className="inline-flex cursor-pointer items-center gap-0 truncate text-left text-base font-semibold text-foreground"
                          >
                            {r.nombre}
                            <DirtyIndicator isDirty={r._dirty} />
                          </button>
                          <p className="truncate text-xs text-muted-foreground">
                            {r.categoria} · {r.proveedor || r.unidad}
                          </p>
                        </div>
                        <span
                          className={cn(
                            'shrink-0 text-base font-bold tabular-nums',
                            STOCK_TONE[r._stock].text,
                          )}
                        >
                          {fmtQty(r.cantidad)} {r.unidad}
                        </span>
                      </div>
                      <div className="mt-2.5 flex items-center gap-2.5">
                        <StockBar row={r} />
                        <StockPill level={r._stock} />
                        <span className="shrink-0 text-2xs text-muted-foreground">
                          mín. {r.minimo} {r.unidad}
                        </span>
                      </div>
                      {r.unit_cost != null && (
                        <p className="mt-1.5 text-xs text-muted-foreground">
                          {fmtCOP(r.unit_cost)} / {r.unidad}
                        </p>
                      )}
                      {hasActions && (
                        <div className="mt-3 flex gap-2 border-t border-muted pt-3">
                          {canWrite && (
                            <Button
                              variant="secondary"
                              size="sm"
                              className="max-md:min-h-10 flex-1"
                              iconLeft={<Icon name="arrow-up-down" size={13} />}
                              onClick={() => guard(() => setModal({ kind: 'stock', row: r }))}
                            >
                              Stock
                            </Button>
                          )}
                          <Button
                            variant="secondary"
                            size="sm"
                            className="max-md:min-h-10 flex-1"
                            iconLeft={<Icon name="history" size={13} />}
                            onClick={() => setModal({ kind: 'history', row: r })}
                          >
                            Historial
                          </Button>
                          {canWrite && (
                            <Button
                              variant="secondary"
                              size="sm"
                              className="max-md:min-h-10 flex-1"
                              iconLeft={<Icon name="pencil" size={13} />}
                              onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                            >
                              Editar
                            </Button>
                          )}
                          {canDelete && (
                            <Button
                              variant="danger"
                              size="sm"
                              className="max-md:min-h-10 flex-1"
                              iconLeft={<Icon name="trash-2" size={13} />}
                              onClick={() => guard(() => setModal({ kind: 'delete', row: r }))}
                            >
                              Eliminar
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                  <Pagination
                    total={filtered.length}
                    pageSize={pageSize}
                    page={page}
                    onPage={setPage}
                    onPageSize={(s) => {
                      setPageSize(s)
                      setPage(1)
                    }}
                  />
                </>
              )}
            </div>

            {/* ── Desktop table (lg+) ────────────────────────────────────────── */}
            <div className="hidden lg:block">
              {filtered.length === 0 ? (
                emptyState
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-md">
                    <thead className="sticky top-0 z-[35]">
                      <tr>
                        {canDelete && (
                          <th className="w-[44px] border-b border-border bg-background px-3 py-3.5">
                            <input
                              ref={headerCheckRef}
                              type="checkbox"
                              className="cursor-pointer accent-primary"
                              checked={allSelectedOnPage}
                              onChange={toggleSelectAll}
                            />
                          </th>
                        )}
                        <ThSortable
                          col="id"
                          label="ID"
                          {...thProps}
                          filterKind="text"
                          filterValue={colFilters['id'] ?? null}
                        />
                        <ThSortable
                          col="nombre"
                          label="Nombre"
                          {...thProps}
                          filterKind="text"
                          filterValue={colFilters['nombre'] ?? null}
                        />
                        <ThSortable
                          col="categoria"
                          label="Categoría"
                          {...thProps}
                          filterKind="multi"
                          filterOpts={CATEGORIAS}
                          filterValue={colFilters['categoria'] ?? null}
                        />
                        <ThSortable
                          col="cantidad"
                          label="Cantidad"
                          {...thProps}
                          filterKind="range"
                          filterValue={colFilters['cantidad'] ?? null}
                          numeric
                        />
                        <ThSortable
                          col="minimo"
                          label="Mínimo"
                          {...thProps}
                          filterKind="range"
                          filterValue={colFilters['minimo'] ?? null}
                          numeric
                        />
                        <ThSortable
                          col="_stock"
                          label="Stock"
                          {...thProps}
                          filterKind="multi"
                          filterOpts={STOCK_LEVELS}
                          filterValue={colFilters['_stock'] ?? null}
                        />
                        <ThSortable
                          col="proveedor"
                          label="Proveedor"
                          {...thProps}
                          filterKind="text"
                          filterValue={colFilters['proveedor'] ?? null}
                          className="hidden xl:table-cell"
                        />
                        <ThSortable
                          col="ultimaCompra"
                          label="Última compra"
                          {...thProps}
                          filterKind="daterange"
                          filterValue={colFilters['ultimaCompra'] ?? null}
                          className="hidden xl:table-cell"
                        />
                        <ThSortable
                          col="unit_cost"
                          label="Costo unit."
                          {...thProps}
                          filterKind="range"
                          filterValue={colFilters['unit_cost'] ?? null}
                          numeric
                          className="hidden xl:table-cell"
                        />
                        <th
                          className={cn(
                            'whitespace-nowrap border-b border-border bg-background px-4 py-3.5 text-left text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground',
                            colMinWidth('Notas'),
                          )}
                        >
                          Notas
                        </th>
                        {hasActions && (
                          <th
                            className={cn(
                              'whitespace-nowrap border-b border-border bg-background px-4 py-3.5 text-right text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground',
                              colMinWidth('Acciones'),
                            )}
                          >
                            Acciones
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {paginated.map((r) => (
                        <tr
                          key={r._uuid}
                          className={cn(
                            'border-b border-muted last:border-0 transition-colors duration-[120ms]',
                            r._stock === 'Crítico'
                              ? 'hover:bg-destructive-100/60'
                              : 'hover:bg-background',
                            selectedIds.has(r._uuid) && 'bg-primary-50',
                          )}
                        >
                          {canDelete && (
                            <td className="px-3 py-4">
                              <input
                                type="checkbox"
                                className="cursor-pointer accent-primary"
                                checked={selectedIds.has(r._uuid)}
                                onChange={() => toggleSelect(r._uuid)}
                              />
                            </td>
                          )}
                          <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs text-muted-foreground">
                            {r.id}
                          </td>
                          <td className="px-4 py-3.5">
                            <button
                              type="button"
                              onClick={() => setModal({ kind: 'detail', row: r })}
                              className="inline-flex cursor-pointer items-center gap-0 text-left font-semibold text-foreground underline-offset-2 transition-colors duration-[120ms] hover:text-primary hover:underline"
                            >
                              {r.nombre}
                              <DirtyIndicator isDirty={r._dirty} />
                            </button>
                          </td>
                          <td className="px-4 py-3.5">
                            <CategoryPill value={r.categoria} />
                          </td>
                          <td className="px-4 py-3.5 text-right tabular-nums">
                            <span className={cn('font-semibold', STOCK_TONE[r._stock].text)}>
                              {fmtQty(r.cantidad)}
                            </span>{' '}
                            <span className="text-xs text-muted-foreground">{r.unidad}</span>
                          </td>
                          <td className="px-4 py-3.5 text-right tabular-nums">
                            <span className="text-foreground">{r.minimo}</span>{' '}
                            <span className="text-xs text-muted-foreground">{r.unidad}</span>
                          </td>
                          <td className="min-w-[140px] px-4 py-3.5">
                            <div className="flex flex-col gap-1.5">
                              <StockPill level={r._stock} />
                              <StockBar row={r} />
                            </div>
                          </td>
                          <td className="hidden px-4 py-3.5 xl:table-cell">{r.proveedor || '—'}</td>
                          <td className="hidden whitespace-nowrap px-4 py-3.5 xl:table-cell">
                            {fmtDate(r.ultimaCompra)}
                          </td>
                          <td className="hidden whitespace-nowrap px-4 py-3.5 text-right tabular-nums text-muted-foreground xl:table-cell">
                            <div>{fmtCOP(r.unit_cost)}</div>
                            {r.unit_cost != null && (
                              <p className="text-xs text-muted-foreground">
                                Total: {fmtCOP(r.cantidad * r.unit_cost)}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5 max-w-[200px]">
                            <ExpandableNote
                              note={r.nota ?? null}
                              onEdit={() =>
                                guard(() => {
                                  setNoteText(r.nota ?? '')
                                  setModal({ kind: 'note', row: r })
                                })
                              }
                              canWrite={canWrite}
                            />
                          </td>
                          {hasActions && (
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              <span className="inline-flex items-center gap-1">
                                {canWrite && (
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    title="Ajustar stock"
                                    iconLeft={<Icon name="arrow-up-down" size={14} />}
                                    onClick={() => guard(() => setModal({ kind: 'stock', row: r }))}
                                  >
                                    Ajustar
                                  </Button>
                                )}
                                <IconButton
                                  variant="ghost"
                                  size="sm"
                                  title="Historial de stock"
                                  aria-label="Historial de stock"
                                  onClick={() => setModal({ kind: 'history', row: r })}
                                >
                                  <Icon name="history" size={15} />
                                </IconButton>
                                {canWrite && (
                                  <IconButton
                                    variant="ghost"
                                    size="sm"
                                    title="Editar"
                                    aria-label="Editar"
                                    onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                                  >
                                    <Icon name="pencil" size={15} />
                                  </IconButton>
                                )}
                                {canDelete && (
                                  <IconButton
                                    variant="ghost"
                                    size="sm"
                                    title="Eliminar"
                                    aria-label="Eliminar"
                                    className="text-destructive enabled:hover:bg-destructive-100 enabled:hover:text-destructive-900"
                                    onClick={() =>
                                      guard(() => setModal({ kind: 'delete', row: r }))
                                    }
                                  >
                                    <Icon name="trash-2" size={15} />
                                  </IconButton>
                                )}
                              </span>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {filtered.length > 0 && (
                <Pagination
                  total={filtered.length}
                  pageSize={pageSize}
                  page={page}
                  onPage={setPage}
                  onPageSize={(s) => {
                    setPageSize(s)
                    setPage(1)
                  }}
                />
              )}
            </div>
          </div>
        )}
      </div>

      {canWrite && (
        <Button
          variant="primary"
          size="fab"
          iconLeft={<Icon name="plus" size={20} />}
          className="fixed bottom-[102px] right-4 z-20 md:hidden"
          onClick={() => guard(() => setModal({ kind: 'new' }))}
        >
          Nuevo insumo
        </Button>
      )}

      {/* Detail modal */}
      {modal?.kind === 'detail' && (
        <SupplyDetailModal
          supply={modal.row}
          isOpen
          onClose={() => setModal(null)}
          onEdit={canWrite ? (row) => setModal({ kind: 'edit', row }) : undefined}
          onAdjust={canWrite ? (row) => guard(() => setModal({ kind: 'stock', row })) : undefined}
          onDelete={canDelete ? (_uuid) => setModal({ kind: 'delete', row: modal.row }) : undefined}
          resolveFacility={(id) => facilities.find((f) => f.id === id)?.name ?? null}
        />
      )}

      {/* Other modals */}
      {modal &&
        modal.kind !== 'detail' &&
        createPortal(
          <div
            className={cn(
              'fixed inset-0 z-50 flex items-center justify-center bg-primary-900/40 p-4 md:p-6',
              FULLSCREEN_KINDS.includes(modal.kind) && 'max-md:p-0',
            )}
            onClick={() => setModal(null)}
          >
            {modal.kind === 'import' && (
              <ImportCSVModal
                existingIds={data.map((r) => r.id)}
                facilities={facilities}
                onCancel={() => setModal(null)}
                onImport={async (rows) => {
                  try {
                    const originalQtys = new Map(rows.map((r) => [r.id, r.cantidad]))
                    const result = await importInsumos(
                      stampFacility(rows).map((r) => ({ ...r, cantidad: 0 })),
                      facilityId,
                      originalQtys,
                    )
                    // Offline the rows were saved with their stock: there is no
                    // movement to record until the server creates them.
                    if (result.created > 0 && !result.offline) {
                      const importedIds = new Set(rows.map((r) => r.id))
                      const fresh = await getInsumos()
                      const created = fresh.filter((s) => importedIds.has(s.id))
                      await Promise.allSettled(
                        created
                          .filter((s) => (originalQtys.get(s.id) ?? 0) > 0)
                          .map((s) =>
                            adjustStock(
                              s._uuid,
                              'entrada',
                              originalQtys.get(s.id)!,
                              StockReason.INVENTARIO_INICIAL,
                              StockReason.INVENTARIO_INICIAL,
                            ),
                          ),
                      )
                    }
                    setModal(null)
                    await syncAfterImport()
                    refetch()
                    if (result.errors.length > 0) {
                      showToast(
                        `${result.created} importados · ${result.errors.length} con error`,
                        result.created > 0 ? 'ok' : 'error',
                      )
                    } else {
                      showToast(
                        `${result.created} ${result.created === 1 ? 'insumo importado' : 'insumos importados'}`,
                      )
                    }
                    logCsvImport('insumos', result)
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : 'Error al importar', 'error')
                  }
                }}
              />
            )}

            {modal.kind !== 'import' && (
              <div
                className={cn(
                  MODAL_SHELL,
                  modal.kind === 'history' ? 'max-w-3xl' : 'max-w-[560px]',
                  modal.kind === 'stock' && 'max-w-[480px]',
                  (modal.kind === 'delete' || modal.kind === 'bulk-delete') && 'max-w-[440px]',
                  FULLSCREEN_KINDS.includes(modal.kind) && MODAL_FULLSCREEN,
                )}
                onClick={(e) => e.stopPropagation()}
              >
                {modal.kind === 'new' && (
                  <InsumoForm
                    title="Nuevo insumo"
                    sub="Completa los datos del insumo a registrar."
                    existingInsumos={data}
                    onCancel={() => setModal(null)}
                    onSave={async (row) => {
                      try {
                        await create(row)
                        setModal(null)
                        showToast(`${row.nombre} agregado`)
                      } catch (e) {
                        showToast(e instanceof Error ? e.message : 'Error al crear', 'error')
                      }
                    }}
                  />
                )}
                {modal.kind === 'edit' && (
                  <InsumoForm
                    title={`Editar ${modal.row.nombre}`}
                    sub="Modifica los campos y guarda los cambios."
                    initial={modal.row}
                    existingInsumos={data}
                    onCancel={() => setModal(null)}
                    onSave={async (row) => {
                      try {
                        await update(row)
                        setModal(null)
                        showToast(`${row.nombre} actualizado`)
                      } catch (e) {
                        showToast(e instanceof Error ? e.message : 'Error al actualizar', 'error')
                      }
                    }}
                  />
                )}
                {modal.kind === 'stock' && (
                  <StockAdjustForm
                    row={modal.row}
                    onCancel={() => setModal(null)}
                    onSave={async ({ tipo, cantidad, nota, reason }) => {
                      const { nombre, unidad, _uuid } = modal.row
                      try {
                        await adjustStock(_uuid, tipo, cantidad, nota, reason)
                        await refetch()
                        setModal(null)
                        showToast(
                          `${tipo === 'entrada' ? 'Entrada' : 'Salida'} de ${fmtQty(cantidad)} ${unidad} en ${nombre}`,
                        )
                      } catch (e) {
                        showToast(
                          e instanceof Error ? e.message : 'Error al ajustar stock',
                          'error',
                        )
                      }
                    }}
                  />
                )}
                {modal.kind === 'history' && (
                  <StockHistoryModal row={modal.row} onClose={() => setModal(null)} />
                )}
                {modal.kind === 'delete' && (
                  <DeleteInsumoModal
                    row={modal.row}
                    onCancel={() => setModal(null)}
                    onConfirm={async () => {
                      const { nombre, _uuid } = modal.row
                      try {
                        await remove(_uuid)
                        setModal(null)
                        showToast(`${nombre} eliminado`)
                      } catch (e) {
                        showToast(e instanceof Error ? e.message : 'Error al eliminar', 'error')
                      }
                    }}
                  />
                )}
                {modal.kind === 'bulk-delete' && (
                  <>
                    <ModalHeader
                      icon="trash-2"
                      tone="danger"
                      title={`Eliminar ${selectedIds.size} ${selectedIds.size === 1 ? 'insumo' : 'insumos'}`}
                      subtitle="Esta acción no se puede deshacer."
                      onClose={() => setModal(null)}
                    />
                    <div className="flex flex-1 flex-col gap-3 px-6 py-5">
                      <p className="text-md leading-relaxed text-muted-foreground">
                        ¿Seguro que quieres eliminar <strong>{selectedIds.size}</strong>{' '}
                        {selectedIds.size === 1 ? 'insumo' : 'insumos'} del inventario?
                      </p>
                      <Notice
                        tone="warning"
                        icon={<Icon name="triangle-alert" size={15} className="shrink-0" />}
                      >
                        Se eliminarán todos los movimientos de stock asociados a{' '}
                        {selectedIds.size === 1 ? 'este insumo' : 'estos insumos'}. Los lotes de
                        producción que los referencien conservarán su historial.
                      </Notice>
                    </div>
                    <ModalFooter>
                      <Button
                        variant="secondary"
                        iconLeft={<Icon name="x" size={15} />}
                        onClick={() => setModal(null)}
                      >
                        Cancelar
                      </Button>
                      <Button
                        variant="danger"
                        iconLeft={<Icon name="trash-2" size={15} />}
                        disabled={bulkDeleting}
                        onClick={confirmBulkDelete}
                      >
                        {bulkDeleting ? 'Eliminando…' : 'Eliminar'}
                      </Button>
                    </ModalFooter>
                  </>
                )}
                {modal.kind === 'note' && (
                  <>
                    <ModalHeader
                      icon="notebook-pen"
                      tone="info"
                      title={`Notas — ${modal.row.nombre}`}
                      subtitle="Editar observaciones del insumo."
                      onClose={() => setModal(null)}
                    />
                    <div className="flex flex-1 flex-col gap-1 px-6 py-5">
                      <textarea
                        className={TEXTAREA_CLS}
                        rows={1}
                        maxLength={500}
                        autoFocus
                        placeholder="Observaciones sobre este insumo…"
                        value={noteText}
                        onChange={(e) => setNoteText(e.target.value)}
                      />
                      <span className="text-right text-xs text-muted-foreground">
                        {noteText.length}/500
                      </span>
                    </div>
                    <ModalFooter>
                      <Button
                        variant="secondary"
                        iconLeft={<Icon name="x" size={15} />}
                        onClick={() => setModal(null)}
                      >
                        Cancelar
                      </Button>
                      <Button
                        variant="primary"
                        iconLeft={<Icon name="check" size={15} />}
                        onClick={async () => {
                          try {
                            await patchNote(modal.row._uuid, noteText)
                            setModal(null)
                            showToast('Nota guardada')
                          } catch (e) {
                            showToast(
                              e instanceof Error ? e.message : 'Error al guardar nota',
                              'error',
                            )
                          }
                        }}
                      >
                        Guardar
                      </Button>
                    </ModalFooter>
                  </>
                )}
              </div>
            )}
          </div>,
          document.body,
        )}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}
      {pastDueModal && <PastDueModal onClose={() => setPastDueModal(false)} />}
      {showExportReq && (
        <ExportRequestModal
          module="insumos"
          rowCount={filtered.length}
          onClose={() => setShowExportReq(false)}
        />
      )}

      {toast && (
        <div className="fixed right-6 top-6 z-[200] pointer-events-none">
          <div
            className={cn(
              'flex items-center gap-2.5 px-4 py-3 rounded-lg shadow-lg text-md text-white',
              toast.kind === 'error' ? 'bg-destructive-900' : 'bg-primary-800',
            )}
          >
            <Icon name={toast.kind === 'error' ? 'triangle-alert' : 'check'} size={16} />
            {toast.text}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Export ─────────────────────────────────────────────────────────────────
export function InsumosPage() {
  return (
    <AppLayout activeNav="insumos">
      <InsumosContent />
    </AppLayout>
  )
}
