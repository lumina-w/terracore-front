import React, { useState, useMemo, useEffect, useRef } from 'react'
import { TextAction } from '@/components/ui/text-action'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { Pagination } from '@/components/shared/Pagination'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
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
import { logCsvActivity } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import type { GlobalMovement } from '@/features/insumos/insumosService'
import { MovimientosTable, MovimientosMobileCards } from '@/components/Insumos/MovimientosTable'
import { useInsumos } from '@/hooks/useInsumos'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import { useActiveFacility } from '@/context/facility-context'
import { useRole } from '@/hooks/useRole'
import { exportBlockedMessage } from '@/lib/plan'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { SuppliesSummaryCards } from '@/components/supplies/SuppliesSummaryCards'
import { SupplyDetailModal } from '@/components/supplies/SupplyDetailModal'
import { ExpandableNote } from '@/components/shared/ExpandableNote'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { getStockLevel, type StockLevel } from '@/features/insumos/stock'
import { sanitizeDecimalTyping } from '@/features/insumos/numbers'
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
  const cls: Record<string, string> = {
    Alimento: 'bg-primary-50 text-primary-700 border-primary-200',
    Medicamento: 'bg-info-100 text-info-foreground border-info-300',
    Vacuna: 'bg-blue-100 text-blue-700 border-blue-300',
    Fertilizante: 'bg-success-100 text-success-foreground border-success-300',
    Pesticida: 'bg-orange-100 text-orange-700 border-orange-300',
    Combustible: 'bg-accent-50 text-accent-700 border-accent-200',
    Forraje: 'bg-primary-50 text-primary-700 border-primary-200',
    Semillas: 'bg-warning-100 text-warning-foreground border-warning-300',
    Limpieza: 'bg-primary-100 text-primary-800 border-primary-200',
    Suplementos: 'bg-muted text-muted-foreground border-border',
    Otro: 'bg-muted text-muted-foreground border-border',
  }
  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap',
        cls[value] ?? 'bg-muted text-muted-foreground border-border',
      )}
    >
      {value}
    </span>
  )
}

// ── StockPill ──────────────────────────────────────────────────────────────
function StockPill({ level }: { level: StockLevel }) {
  return (
    <span
      className={cn(
        'inline-flex items-center px-1.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap',
        level === 'OK' && 'bg-success-100 text-success-foreground border-success-300',
        level === 'Bajo' && 'bg-warning-100 text-warning-foreground border-warning-300',
        level === 'Crítico' && 'bg-destructive-100 text-destructive-900 border-destructive-300',
      )}
    >
      {level}
    </span>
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
          'w-full h-[38px] px-3 border border-border rounded-md text-sm bg-card text-left flex items-center justify-between',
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
          <input
            type="text"
            inputMode="decimal"
            placeholder="Mín"
            value={v.min}
            onChange={(e) => setPending({ ...v, min: sanitizeDecimalTyping(e.target.value) })}
            className={finputCls}
          />
          <input
            type="text"
            inputMode="decimal"
            placeholder="Máx"
            value={v.max}
            onChange={(e) => setPending({ ...v, max: sanitizeDecimalTyping(e.target.value) })}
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
        'bg-muted border-b border-border',
        numeric ? 'text-right' : 'text-left',
        className,
      )}
    >
      <div className="relative inline-flex items-center gap-1 px-4 py-3.5">
        <button
          onClick={() => onSort(col)}
          className={cn(
            'inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors duration-[120ms]',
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
          'w-full h-[38px] px-3 border border-border rounded-md text-sm text-foreground bg-card text-left flex items-center justify-between',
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
            className="bg-card border border-border rounded-lg shadow-xl overflow-hidden animate-tc-fade-up"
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
                    'w-full text-left px-3 py-2 text-sm flex items-center gap-2 transition-colors duration-[100ms]',
                    opt === value
                      ? 'bg-primary/10 text-primary font-semibold'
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

  const fldCls =
    'w-full h-[38px] px-3 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'
  const lblCls = 'text-xs font-semibold text-muted-foreground'
  const req = <span className="text-destructive ml-0.5">*</span>
  const row = (lbl: string, children: React.ReactNode, required = false) => (
    <div className="flex flex-col gap-1.5">
      <label className={lblCls}>
        {lbl}
        {required && req}
      </label>
      {children}
    </div>
  )
  const sel = (key: keyof InsumoDraft, opts: string[]) => (
    <CustomSelect value={d[key] as string} options={opts} onChange={(v) => set(key, v)} />
  )

  return (
    <>
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">{title}</h2>
        <p className="text-sm text-muted-foreground">{sub}</p>
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
          {row(
            'ID',
            <input
              className={cn(fldCls, 'bg-muted cursor-not-allowed font-mono')}
              value={d.id}
              readOnly
            />,
            true,
          )}
          <div className="flex flex-col gap-1.5">
            <label className={lblCls}>
              Nombre<span className="text-destructive ml-0.5">*</span>
            </label>
            <input
              className={cn(
                fldCls,
                isDuplicateName &&
                  'border-destructive focus:border-destructive focus:ring-destructive/20',
              )}
              placeholder="Ej. Concentrado 18%"
              value={d.nombre}
              onChange={(e) => set('nombre', e.target.value)}
            />
            {isDuplicateName && (
              <p className="text-xs text-destructive flex items-center gap-1">
                <Icon name="circle-alert" size={11} /> Ya existe un insumo con ese nombre.
              </p>
            )}
          </div>
          {row(
            'Cantidad',
            <input
              className={cn(fldCls, initial && 'bg-muted cursor-not-allowed')}
              type="text"
              inputMode="decimal"
              placeholder="100"
              value={d.cantidad}
              onChange={(e) => !initial && set('cantidad', sanitizeDecimalTyping(e.target.value))}
              readOnly={!!initial}
            />,
            true,
          )}
          {row(
            'Unidad',
            initial ? (
              <input
                className={cn(fldCls, 'bg-muted cursor-not-allowed')}
                value={d.unidad}
                readOnly
              />
            ) : (
              sel('unidad', UNIDADES)
            ),
            true,
          )}
          {row('Categoría', sel('categoria', CATEGORIAS), true)}
          {row(
            'Mínimo (alerta)',
            <input
              className={fldCls}
              type="text"
              inputMode="decimal"
              placeholder="20"
              value={d.minimo}
              onChange={(e) => set('minimo', sanitizeDecimalTyping(e.target.value))}
            />,
            true,
          )}
          {row(
            'Proveedor',
            <input
              className={fldCls}
              placeholder="Ej. Solla"
              value={d.proveedor}
              onChange={(e) => set('proveedor', e.target.value)}
            />,
            true,
          )}
          {row(
            'Costo unitario (COP)',
            <input
              className={fldCls}
              type="text"
              inputMode="decimal"
              placeholder="Ej. 15000 o 15000,50"
              value={d.unit_cost}
              onChange={(e) => set('unit_cost', sanitizeDecimalTyping(e.target.value))}
            />,
            true,
          )}
          <div className="flex flex-col gap-1.5">
            <label className={lblCls}>
              Última compra<span className="text-destructive ml-0.5">*</span>
            </label>
            <DatePickerInput
              value={d.ultimaCompra}
              onChange={(v) => set('ultimaCompra', v)}
              max={TODAY}
            />
            {ultimaCompraFutura && (
              <p className="text-xs text-destructive">La fecha no puede ser futura.</p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={lblCls}>
              Notas <span className="font-normal text-muted-foreground/70">(opcional)</span>
            </label>
            <textarea
              className="w-full px-3 py-2 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring resize-none field-sizing-content min-h-9.5"
              rows={1}
              maxLength={500}
              placeholder="Observaciones sobre este insumo…"
              value={d.nota}
              onChange={(e) => set('nota', e.target.value)}
            />
            <span className="text-xs text-muted-foreground text-right">{d.nota.length}/500</span>
          </div>
        </div>
        <p className="mt-3 text-xs text-muted-foreground flex items-center gap-1">
          <span className="text-destructive font-medium">*</span> Los campos marcados con asterisco
          son obligatorios.
        </p>
      </div>
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          disabled={!valid || (!!initial && !isDirty)}
          onClick={() =>
            valid &&
            onSave({
              ...d,
              categoria: d.categoria as Insumo['categoria'],
              cantidad: Number(d.cantidad) || 0,
              minimo: Number(d.minimo) || 0,
              unit_cost: d.unit_cost === '' ? null : Number(d.unit_cost),
              nota: d.nota || null,
            })
          }
        >
          Guardar
        </Button>
      </div>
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
  const n = Number(cant) || 0
  const newCantidad = tipo === 'entrada' ? row.cantidad + n : row.cantidad - n
  const valid = n > 0 && newCantidad >= 0

  const fldCls =
    'w-full h-[38px] px-3 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'
  const lblCls = 'text-xs font-semibold text-muted-foreground'
  const req = <span className="text-destructive ml-0.5">*</span>

  return (
    <>
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
          Ajustar stock — {row.nombre}
        </h2>
        <p className="text-sm text-muted-foreground">
          Stock actual:{' '}
          <strong>
            {row.cantidad} {row.unidad}
          </strong>{' '}
          · Mínimo: {row.minimo} {row.unidad}
        </p>
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
          <div className="col-span-2 flex flex-col gap-1.5">
            <label className={lblCls}>Tipo de movimiento</label>
            <Segmented value={tipo} onValueChange={(v) => setTipo(v as 'entrada' | 'salida')}>
              <Segment value="entrada">
                <span className="flex items-center justify-center gap-1.5">
                  <Icon name="plus" size={13} /> Entrada
                </span>
              </Segment>
              <Segment value="salida">
                <span className="flex items-center justify-center gap-1.5">
                  <Icon name="minus" size={13} /> Salida
                </span>
              </Segment>
            </Segmented>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={lblCls}>
              Cantidad ({row.unidad}){req}
            </label>
            <input
              className={fldCls}
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={cant}
              onChange={(e) => setCant(sanitizeDecimalTyping(e.target.value))}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={lblCls}>Resultado</label>
            <input
              className={cn(fldCls, 'bg-muted cursor-not-allowed')}
              disabled
              value={newCantidad < 0 ? '—' : `${newCantidad} ${row.unidad}`}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={lblCls}>Motivo</label>
            <input
              className={cn(fldCls, 'bg-muted cursor-not-allowed')}
              disabled
              value={STOCK_REASON_LABELS[reason]}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={lblCls}>Nota (opcional)</label>
            <input
              className={fldCls}
              placeholder="Ej. Compra a Solla, factura #1234"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
            />
          </div>
        </div>
        {n > 0 && newCantidad < 0 && (
          <div className="mt-3 flex items-center gap-2 text-sm text-warning-foreground bg-warning-100 border border-warning-300 rounded-md px-3 py-2.5">
            <Icon name="triangle-alert" size={14} /> La salida supera el stock disponible.
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground flex items-center gap-1">
          <span className="text-destructive font-medium">*</span> Los campos marcados con asterisco
          son obligatorios.
        </p>
      </div>
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          disabled={!valid}
          onClick={() => valid && onSave({ tipo, cantidad: n, nota, reason })}
        >
          Confirmar {tipo}
        </Button>
      </div>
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
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
          Historial de stock
        </h2>
        <p className="text-sm text-muted-foreground">
          {row.nombre} · Stock actual:{' '}
          <strong>
            {row.cantidad} {row.unidad}
          </strong>
        </p>
      </div>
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
          <div className="flex flex-col divide-y divide-border">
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
                        ? 'bg-success-100 text-success-700'
                        : 'bg-destructive-100 text-destructive-700',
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
                          isEntrada ? 'text-success-700' : 'text-destructive-700',
                        )}
                      >
                        {isEntrada ? '+' : '-'}
                        {m.cantidad} {row.unidad}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {m.cantidadAnterior} → {m.cantidadNueva} {row.unidad}
                      </span>
                    </div>
                    {mv && (
                      <div className="mt-0.5">
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted text-muted-foreground border border-border">
                          {mv}
                        </span>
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
      <div className="flex justify-end px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onClose}>
          Cerrar
        </Button>
      </div>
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
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result || '')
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
          cantidad: cCant >= 0 ? Number(String(r[cCant] || '').replace(/[^\d.-]/g, '')) || 0 : 0,
          minimo: cMin >= 0 ? Number(String(r[cMin] || '').replace(/[^\d.-]/g, '')) || 0 : 0,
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
    }
    reader.readAsText(file)
  }

  const template =
    CSV_HEADERS.join(',') +
    ',Sede' +
    '\nINS-001,Concentrado lechero 18%,Forraje,1500,500,kg,Solla,2025-01-15,15000,Proveedor de confianza,'

  return (
    <div
      className="bg-card rounded-xl shadow-xl w-full max-w-4xl max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden animate-tc-fade-up"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
          Importar insumos desde CSV
        </h2>
        <p className="text-sm text-muted-foreground">
          Columnas requeridas: todas excepto Nota y Sede · opcional: Nota, Sede (nombre exacto de
          una sede existente; si se deja vacía se usa la sede activa).{' '}
          <TextAction onClick={() => triggerDownload('plantilla_insumos.csv', template)}>
            Descargar plantilla
          </TextAction>
        </p>
      </div>
      <div className="px-6 pt-4 pb-0 shrink-0">
        <button
          type="button"
          onClick={() => setSpecsOpen((v) => !v)}
          className="cursor-pointer text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors duration-[120ms] flex items-center gap-1.5"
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
            <div className="mt-2 mb-1 border border-border rounded-md overflow-hidden overflow-x-auto text-xs">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-muted border-b border-border text-muted-foreground">
                    <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">
                      Columna <span className="text-destructive-600 font-bold">*</span> oblig.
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
                        i % 2 === 0 ? 'bg-background' : 'bg-muted/40',
                      )}
                    >
                      <td className="px-3 py-2 font-semibold text-foreground whitespace-nowrap">
                        {col}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded',
                            kind === 'free'
                              ? 'bg-sky-100 text-sky-700'
                              : 'bg-amber-100 text-amber-700',
                          )}
                        >
                          {kind === 'free' ? 'texto libre' : 'formato específico'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {desc} · ej: <span className="font-mono text-foreground">{ex}</span>
                      </td>
                      <td className="px-3 py-2">
                        {note ? (
                          <span className="text-amber-600 font-medium">{note}</span>
                        ) : (
                          <span className="text-muted-foreground/50 italic">Sin restricciones</span>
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
              'border-[1.5px] border-dashed rounded-md py-10 px-5 text-center cursor-pointer',
              'transition-[border-color,background-color] duration-[120ms]',
              drag
                ? 'border-primary bg-primary-50'
                : 'border-border bg-muted hover:border-primary hover:bg-primary-50',
            )}
          >
            <Icon name="upload" size={28} className="mx-auto mb-2 text-muted-foreground" />
            <p className="font-semibold text-sm mb-0.5">Arrastra tu CSV aquí</p>
            <p className="text-xs text-muted-foreground">
              o <span className="text-accent font-semibold">selecciona un archivo</span> desde tu
              equipo
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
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
            <div className="bg-accent-50 border border-accent-100 rounded-md px-3.5 py-3 text-xs text-accent-700 mb-3.5">
              Archivo: <strong className="text-accent-600">{parsed.filename}</strong> ·{' '}
              <strong className="text-accent-600">{parsed.valid.length}</strong> filas listas ·{' '}
              <strong className="text-accent-600">{parsed.invalid.length}</strong> con errores
              {parsed.errors.map((e, i) => (
                <div key={i} className="mt-1 text-destructive-900 flex items-center gap-1">
                  <Icon name="alert-triangle" size={12} />
                  {e}
                </div>
              ))}
            </div>
            <div className="border border-border rounded-md overflow-hidden max-h-72 overflow-y-auto overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-muted border-b border-border">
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
                          <span className="inline-flex items-center gap-1 text-green-700 font-semibold">
                            <Icon name="check" size={12} />
                            OK
                          </span>
                        ) : (
                          <div>
                            <span className="inline-flex items-center gap-1 text-destructive-700 font-semibold">
                              <Icon name="x" size={12} />
                              Error
                            </span>
                            <p className="text-destructive-600 text-[11px] leading-snug mt-0.5 break-words">
                              {r._error}
                            </p>
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-1.5 font-mono">{r.id}</td>
                      <td className="px-2.5 py-1.5">{r.nombre}</td>
                      <td className="px-2.5 py-1.5">{r.categoria}</td>
                      <td className="px-2.5 py-1.5">{r.cantidad}</td>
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
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        {stage === 'preview' && parsed && parsed.valid.length > 0 && (
          <Button variant="primary" disabled={importing} onClick={handleImport}>
            {importing
              ? 'Importando…'
              : `Importar ${parsed.valid.length} ${parsed.valid.length === 1 ? 'fila' : 'filas'}`}
          </Button>
        )}
      </div>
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
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">Eliminar insumo</h2>
        <p className="text-sm text-muted-foreground">Esta acción no se puede deshacer.</p>
      </div>
      <div className="px-6 py-5 flex-1 flex flex-col gap-3">
        <p className="text-sm">
          ¿Seguro que quieres eliminar <strong>{row.nombre}</strong> ({row.id}) del inventario?
        </p>
        {movCount === null && (
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Icon name="loader-circle" size={12} className="animate-spin" /> Verificando
            referencias…
          </p>
        )}
        {movCount !== null && movCount > 0 && (
          <div className="flex items-start gap-2.5 bg-warning-100 border border-warning-300 rounded-md px-3.5 py-3">
            <Icon
              name="triangle-alert"
              size={15}
              className="shrink-0 mt-0.5 text-warning-foreground"
            />
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-semibold text-warning-foreground">
                Este insumo tiene {movCount} movimiento{movCount !== 1 ? 's' : ''} de stock
                registrado{movCount !== 1 ? 's' : ''}.
              </span>
              <span className="text-xs text-warning-foreground/80">
                Se eliminarán todos sus movimientos. Los lotes de producción que lo referencien
                conservarán su historial.
              </span>
            </div>
          </div>
        )}
        {movCount === 0 && (
          <p className="text-xs text-muted-foreground">Sin movimientos de stock asociados.</p>
        )}
      </div>
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button variant="danger" iconLeft={<Icon name="trash-2" size={15} />} onClick={onConfirm}>
          Eliminar
        </Button>
      </div>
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
      await deleteMovimiento(m.id)
      setMovements((prev) => prev.filter((x) => x.id !== m.id))
      showActionMsg('Movimiento eliminado')
    } catch (e) {
      showActionMsg(permError(e), 'error')
    } finally {
      setDeletingId(null)
    }
  }

  const doInvert = async (m: GlobalMovement) => {
    setInvertBusy(true)
    try {
      await invertStockMovement(m.id)
      setConfirmInvert(null)
      setRefreshKey((k) => k + 1)
      showActionMsg('Movimiento invertido correctamente')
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
    return <p className="text-sm text-muted-foreground py-6 text-center">Cargando movimientos…</p>
  if (error) return <p className="text-sm text-destructive py-6">{error}</p>

  return (
    <div className="flex flex-col gap-3">
      {openFilter && <div className="fixed inset-0 z-30" onClick={() => setOpenFilt(null)} />}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            Registro de todas las entradas y salidas de stock — ajustes manuales, consumos por
            producción y aplicación de vacunas.
          </p>
          <p className="text-xs text-muted-foreground/70 mt-0.5">
            {filtered.length !== movements.length
              ? `${filtered.length} de ${movements.length} movimientos`
              : `${movements.length} movimiento${movements.length !== 1 ? 's' : ''} en total`}
          </p>
        </div>
        <Button
          variant="secondary"
          size="md"
          iconLeft={<Icon name="x" size={15} />}
          disabled={!hasFilter}
          onClick={() => setCols({})}
          className="hidden sm:inline-flex"
        >
          <span>Limpiar filtros</span>
        </Button>
      </div>

      {movements.length === 0 ? (
        <p className="text-sm text-muted-foreground italic py-6 text-center">
          Sin movimientos registrados.
        </p>
      ) : (
        <>
          {/* Desktop */}
          <div className="hidden sm:block border border-border rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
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
                    <th className="bg-muted border-b border-border text-right px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                      Anterior
                    </th>
                    <th className="bg-muted border-b border-border text-right px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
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
                    <th className="bg-muted border-b border-border text-left px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                      Nota
                    </th>
                    <th className="bg-muted border-b border-border text-center px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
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
          <div className="flex sm:hidden flex-col gap-2">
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
            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-primary-900/40"
            onClick={() => {
              if (!invertBusy) setConfirmInvert(null)
            }}
          >
            <div
              className="bg-card rounded-xl shadow-xl w-full max-w-[420px] flex flex-col overflow-hidden animate-tc-fade-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-border">
                <h3 className="text-base font-bold text-foreground tracking-tight">
                  ¿Invertir movimiento?
                </h3>
              </div>
              <div className="px-5 py-4 flex flex-col gap-2.5">
                <p className="text-sm text-foreground">
                  Se creará{' '}
                  <strong>{confirmInvert.tipo === 'entrada' ? 'salida' : 'entrada'}</strong> de{' '}
                  <strong>
                    {confirmInvert.cantidad} {confirmInvert.supplyUnit}
                  </strong>{' '}
                  para <strong>{confirmInvert.supplyName}</strong>.
                </p>
                {confirmInvert.tipo === 'entrada' &&
                  confirmInvert.supplyQty < confirmInvert.cantidad && (
                    <div className="flex items-center gap-2 text-sm text-warning-foreground bg-warning-100 border border-warning-300 rounded-md px-3 py-2">
                      <Icon name="triangle-alert" size={14} />
                      Stock insuficiente — {confirmInvert.supplyQty} {confirmInvert.supplyUnit}{' '}
                      disponibles.
                    </div>
                  )}
              </div>
              <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-border bg-muted">
                <Button
                  variant="secondary"
                  disabled={invertBusy}
                  onClick={() => setConfirmInvert(null)}
                >
                  Cancelar
                </Button>
                <Button
                  variant="primary"
                  disabled={
                    invertBusy ||
                    (confirmInvert.tipo === 'entrada' &&
                      confirmInvert.supplyQty < confirmInvert.cantidad)
                  }
                  onClick={() => doInvert(confirmInvert)}
                >
                  {invertBusy ? 'Procesando…' : 'Confirmar inversión'}
                </Button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {actionMsg &&
        createPortal(
          <div className="fixed right-6 top-6 z-[200] pointer-events-none">
            <div
              className={cn(
                'flex items-center gap-2.5 px-4 py-3 rounded-md shadow-lg text-sm text-white',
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
  const { canWrite, canDelete, canExport, exportBlockedBy, canImport } = useRole()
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
      <div className="p-4 lg:p-6 flex flex-col gap-4 lg:gap-6 flex-1 min-h-0">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Insumos</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Gestiona alimentos, medicamentos y suministros del inventario.
          </p>
        </div>
        <SuppliesSummaryCards insumos={[]} loading />
      </div>
    )
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  return (
    <div className="p-4 lg:p-6 flex flex-col gap-4 lg:gap-6 flex-1 min-h-0">
      {openFilter && <div className="fixed inset-0 z-30" onClick={() => setOpenFilt(null)} />}

      {/* ── Page header ───────────────────────────────────────────────── */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Insumos</h1>
            {selectedIds.size > 0 && (
              <span className="bg-blue-100 text-blue-700 rounded-full px-2.5 py-1 text-xs font-semibold">
                {selectedIds.size} {selectedIds.size === 1 ? 'seleccionado' : 'seleccionados'}
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            Gestiona alimentos, medicamentos y suministros del inventario.
          </p>
        </div>
        <ScopeBadge />
      </div>

      {/* ── Tabs ───────────────────────────────────────────────────────── */}
      <div className="flex gap-1 border-b border-border -mb-2">
        {(['inventario', 'movimientos'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={cn(
              'px-4 py-2 text-sm font-medium border-b-2 transition-colors duration-[120ms] -mb-px cursor-pointer',
              activeTab === tab
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {tab === 'inventario' ? 'Inventario' : 'Movimientos'}
          </button>
        ))}
      </div>

      {activeTab === 'movimientos' && (
        <div key="movimientos" className="animate-tc-fade-up flex flex-col">
          <MovimientosTab />
        </div>
      )}

      {activeTab === 'inventario' && (
        <div
          key="inventario"
          className="animate-tc-fade-up flex flex-col gap-4 lg:gap-6 flex-1 min-h-0"
        >
          {/* ── Summary cards ──────────────────────────────────────────────── */}
          <SuppliesSummaryCards insumos={data} loading={false} />
          {/* ── Sticky search + table ─────────────────────────────────────── */}
          <div className="flex flex-col gap-4">
            {/* ── Search + actions ───────────────────────────────────────────── */}
            <div className="flex flex-col gap-2 min-[900px]:flex-row min-[900px]:items-center min-[900px]:justify-between w-full">
              <div className="flex-1 min-w-0 min-[900px]:min-w-[240px] min-[900px]:max-w-[600px]">
                <Input
                  iconLeft={<Icon name="search" size={16} />}
                  placeholder="Buscar insumo, proveedor o categoría…"
                  value={query}
                  onChange={(e) => setQuery((e.target as HTMLInputElement).value)}
                />
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                {selectedIds.size > 0 && canDelete && (
                  <Button
                    variant="danger"
                    size="md"
                    iconLeft={<Icon name="trash-2" size={15} />}
                    className="flex-1 sm:flex-none justify-center"
                    onClick={() => setModal({ kind: 'bulk-delete' })}
                  >
                    <span className="hidden sm:inline">
                      Eliminar {selectedIds.size} {selectedIds.size === 1 ? 'insumo' : 'insumos'}
                    </span>
                  </Button>
                )}
                {canImport && canImportCsv && (
                  <Button
                    variant="secondary"
                    size="md"
                    iconLeft={<Icon name="download" size={15} />}
                    className="flex-1 sm:flex-none justify-center"
                    onClick={() => guard(() => setModal({ kind: 'import' }))}
                  >
                    <span className="hidden sm:inline">Importar CSV</span>
                  </Button>
                )}
                {canExportCsv && (
                  <Button
                    variant="secondary"
                    size="md"
                    iconLeft={<Icon name="upload" size={15} />}
                    className="flex-1 sm:flex-none justify-center"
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
                        showToast(exportBlockedMessage(exportBlockedBy), 'error')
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
                  >
                    <span className="hidden sm:inline">Exportar CSV</span>
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="md"
                  iconLeft={<Icon name="x" size={15} />}
                  className="flex-1 sm:flex-none justify-center"
                  disabled={!hasActiveFilter}
                  onClick={clearAll}
                >
                  <span className="hidden sm:inline">Limpiar filtros</span>
                </Button>
                {canWrite && (
                  <Button
                    variant="primary"
                    size="md"
                    iconLeft={<Icon name="plus" size={15} />}
                    className="flex-1 sm:flex-none justify-center"
                    onClick={() => guard(() => setModal({ kind: 'new' }))}
                  >
                    <span className="hidden sm:inline">Nuevo insumo</span>
                  </Button>
                )}
              </div>
            </div>

            {/* ── Mobile filters (< lg) ─────────────────────────────────────── */}
            <div className="lg:hidden space-y-2">
              <div className="flex flex-wrap gap-1.5 items-center">
                <span className="text-xs text-primary font-bold mr-0.5">Categoría:</span>
                {CATEGORIAS.map((c) => {
                  const active =
                    (colFilters.categoria as string[] | undefined)?.includes(c) ?? false
                  return (
                    <button
                      key={c}
                      onClick={() => {
                        const cur = (colFilters.categoria as string[]) ?? []
                        setColFilter('categoria', active ? cur.filter((x) => x !== c) : [...cur, c])
                      }}
                      className={cn(
                        'px-2.5 py-1 rounded-full text-xs font-medium border transition-colors duration-[120ms]',
                        active
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-muted text-muted-foreground border-border hover:border-primary/50',
                      )}
                    >
                      {c}
                    </button>
                  )
                })}
              </div>
              <div className="flex flex-wrap gap-1.5 items-center">
                <span className="text-xs text-primary font-bold mr-0.5">Stock:</span>
                {STOCK_LEVELS.map((s) => {
                  const active = (colFilters._stock as string[] | undefined)?.includes(s) ?? false
                  return (
                    <button
                      key={s}
                      onClick={() => {
                        const cur = (colFilters._stock as string[]) ?? []
                        setColFilter('_stock', active ? cur.filter((x) => x !== s) : [...cur, s])
                      }}
                      className={cn(
                        'px-2.5 py-1 rounded-full text-xs font-medium border transition-colors duration-[120ms]',
                        active
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-muted text-muted-foreground border-border hover:border-primary/50',
                      )}
                    >
                      {s}
                    </button>
                  )
                })}
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-primary font-bold mr-0.5">Nombre:</span>
                  <button
                    onClick={() => {
                      if (sortKey === 'nombre' && sortDir === 'desc') {
                        setSortKey(null)
                        setSortDir('asc')
                      } else onSort('nombre')
                    }}
                    className={cn(
                      'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors duration-[120ms]',
                      sortKey === 'nombre'
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-muted text-muted-foreground border-border hover:border-primary/50',
                    )}
                  >
                    <Icon name="arrow-up-down" size={12} />
                    {sortKey === 'nombre' ? (sortDir === 'asc' ? 'A → Z' : 'Z → A') : 'Sin orden'}
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-primary font-bold mr-0.5">Fecha:</span>
                  <button
                    onClick={() => {
                      if (sortKey === 'ultimaCompra' && sortDir === 'desc') {
                        setSortKey(null)
                        setSortDir('asc')
                      } else onSort('ultimaCompra')
                    }}
                    className={cn(
                      'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors duration-[120ms]',
                      sortKey === 'ultimaCompra'
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-muted text-muted-foreground border-border hover:border-primary/50',
                    )}
                  >
                    <Icon name="calendar" size={12} />
                    {sortKey === 'ultimaCompra'
                      ? sortDir === 'asc'
                        ? 'Ant. → Rec.'
                        : 'Rec. → Ant.'
                      : 'Sin orden'}
                  </button>
                </div>
              </div>
            </div>

            {/* ── Mobile card list (< lg) ────────────────────────────────────── */}
            <div className="lg:hidden space-y-3">
              {filtered.length === 0 ? (
                <div className="py-16 text-center text-sm text-muted-foreground flex flex-col items-center gap-1.5">
                  {data.length === 0 ? (
                    <>
                      <p className="text-base font-semibold text-foreground">
                        Sin insumos registrados
                      </p>
                      <p>Agrega tu primer insumo para comenzar.</p>
                      {canWrite && (
                        <Button
                          variant="primary"
                          size="md"
                          iconLeft={<Icon name="plus" size={15} />}
                          className="mt-2"
                          onClick={() => guard(() => setModal({ kind: 'new' }))}
                        >
                          Nuevo insumo
                        </Button>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="text-base font-semibold text-foreground">Sin resultados</p>
                      <Button variant="ghost" size="sm" className="mt-1" onClick={clearAll}>
                        Limpiar filtros
                      </Button>
                    </>
                  )}
                </div>
              ) : (
                <>
                  {paginated.map((r) => (
                    <div
                      key={r._uuid}
                      className={cn(
                        'bg-card border border-border rounded-lg p-4',
                        r._stock === 'Crítico' && 'border-destructive-300 bg-destructive-100/40',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setModal({ kind: 'detail', row: r })}
                            className="font-semibold text-foreground hover:text-primary hover:underline underline-offset-2 truncate cursor-pointer transition-colors duration-[120ms] text-left inline-flex items-center gap-0"
                          >
                            {r.nombre}
                            <DirtyIndicator isDirty={r._dirty} />
                          </button>
                          <p className="text-xs text-muted-foreground">
                            {r.categoria} · {r.unidad}
                          </p>
                        </div>
                        <StockPill level={r._stock} />
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground mt-1.5">
                        <span>
                          Cantidad:{' '}
                          <strong className="text-foreground">
                            {r.cantidad} {r.unidad}
                          </strong>
                        </span>
                        <span>
                          Mínimo: {r.minimo} {r.unidad}
                        </span>
                        <span className="truncate">Proveedor: {r.proveedor || '—'}</span>
                        {r.unit_cost != null && (
                          <span>
                            {fmtCOP(r.unit_cost)} / {r.unidad}
                          </span>
                        )}
                      </div>
                      {hasActions && (
                        <div className="flex gap-2 mt-3 pt-3 border-t border-border">
                          {canWrite && (
                            <button
                              onClick={() => guard(() => setModal({ kind: 'stock', row: r }))}
                              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-foreground bg-muted rounded-md hover:bg-border transition-colors duration-[120ms] cursor-pointer"
                            >
                              <Icon name="package-open" size={13} /> Stock
                            </button>
                          )}
                          <button
                            onClick={() => setModal({ kind: 'history', row: r })}
                            className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-foreground bg-muted rounded-md hover:bg-border transition-colors duration-[120ms] cursor-pointer"
                          >
                            <Icon name="history" size={13} /> Historial
                          </button>
                          {canWrite && (
                            <button
                              onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-foreground bg-muted rounded-md hover:bg-border transition-colors duration-[120ms] cursor-pointer"
                            >
                              <Icon name="pencil" size={13} /> Editar
                            </button>
                          )}
                          {canDelete && (
                            <button
                              onClick={() => guard(() => setModal({ kind: 'delete', row: r }))}
                              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-destructive bg-destructive-100 rounded-md hover:bg-destructive-200 transition-colors duration-[120ms] cursor-pointer"
                            >
                              <Icon name="trash-2" size={13} /> Eliminar
                            </button>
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
            <div className="hidden lg:block bg-card border border-border rounded-lg shadow-xs overflow-hidden">
              {filtered.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-2 p-8 text-center text-sm text-muted-foreground">
                  {data.length === 0 ? (
                    <>
                      <Icon name="package" size={36} className="text-muted-foreground/40 mb-1" />
                      <p className="text-base font-semibold text-foreground">
                        Sin insumos registrados
                      </p>
                      <p>Agrega tu primer insumo para comenzar.</p>
                      {canWrite && (
                        <Button
                          variant="primary"
                          size="md"
                          iconLeft={<Icon name="plus" size={15} />}
                          className="mt-2"
                          onClick={() => guard(() => setModal({ kind: 'new' }))}
                        >
                          Nuevo insumo
                        </Button>
                      )}
                    </>
                  ) : (
                    <>
                      <Icon name="search-x" size={36} className="text-muted-foreground/40 mb-1" />
                      <p className="text-base font-semibold text-foreground">Sin resultados</p>
                      <Button variant="ghost" size="sm" className="mt-1" onClick={clearAll}>
                        Limpiar filtros
                      </Button>
                    </>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead className="sticky top-0 z-[35]">
                      <tr>
                        {canDelete && (
                          <th className="bg-muted border-b border-border px-3 py-3.5 w-[44px]">
                            <input
                              ref={headerCheckRef}
                              type="checkbox"
                              className="accent-blue-600 cursor-pointer"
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
                        <th className="bg-muted border-b border-border px-4 py-3.5 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">
                          Notas
                        </th>
                        {hasActions && (
                          <th className="bg-muted border-b border-border text-center px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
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
                            'border-b border-border last:border-0 transition-colors duration-[120ms]',
                            r._stock === 'Crítico'
                              ? 'hover:bg-destructive-100/60'
                              : 'hover:bg-muted/50',
                            selectedIds.has(r._uuid) && 'bg-blue-50',
                          )}
                        >
                          {canDelete && (
                            <td className="px-3 py-4">
                              <input
                                type="checkbox"
                                className="accent-blue-600 cursor-pointer"
                                checked={selectedIds.has(r._uuid)}
                                onChange={() => toggleSelect(r._uuid)}
                              />
                            </td>
                          )}
                          <td className="px-4 py-3.5 text-sm text-muted-foreground whitespace-nowrap">
                            {r.id}
                          </td>
                          <td className="px-4 py-3.5">
                            <button
                              type="button"
                              onClick={() => setModal({ kind: 'detail', row: r })}
                              className="font-semibold text-foreground hover:text-primary hover:underline underline-offset-2 cursor-pointer transition-colors duration-[120ms] text-left inline-flex items-center gap-0"
                            >
                              {r.nombre}
                              <DirtyIndicator isDirty={r._dirty} />
                            </button>
                          </td>
                          <td className="px-4 py-3.5">
                            <CategoryPill value={r.categoria} />
                          </td>
                          <td className="px-4 py-3.5 text-right tabular-nums">
                            <span className="font-semibold text-foreground">{r.cantidad}</span>{' '}
                            <span className="text-xs text-muted-foreground">{r.unidad}</span>
                          </td>
                          <td className="px-4 py-3.5 text-right tabular-nums">
                            <span className="text-foreground">{r.minimo}</span>{' '}
                            <span className="text-xs text-muted-foreground">{r.unidad}</span>
                          </td>
                          <td className="px-4 py-3.5">
                            <StockPill level={r._stock} />
                          </td>
                          <td className="hidden xl:table-cell px-4 py-3.5 text-sm">
                            {r.proveedor || '—'}
                          </td>
                          <td className="hidden xl:table-cell px-4 py-3.5 text-sm whitespace-nowrap">
                            {fmtDate(r.ultimaCompra)}
                          </td>
                          <td className="hidden xl:table-cell px-4 py-3.5 text-sm text-right tabular-nums text-muted-foreground whitespace-nowrap">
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
                            <td className="px-4 py-4 text-right whitespace-nowrap">
                              {canWrite && (
                                <button
                                  title="Ajustar stock"
                                  onClick={() => guard(() => setModal({ kind: 'stock', row: r }))}
                                  className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
                                >
                                  <Icon name="package-open" size={15} />
                                </button>
                              )}
                              <button
                                title="Historial de stock"
                                onClick={() => setModal({ kind: 'history', row: r })}
                                className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
                              >
                                <Icon name="history" size={15} />
                              </button>
                              {canWrite && (
                                <button
                                  title="Editar"
                                  onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                                  className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
                                >
                                  <Icon name="pencil" size={15} />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  title="Eliminar"
                                  onClick={() => guard(() => setModal({ kind: 'delete', row: r }))}
                                  className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-destructive hover:bg-destructive-100 hover:text-destructive-900 transition-colors duration-[120ms] cursor-pointer"
                                >
                                  <Icon name="trash-2" size={15} />
                                </button>
                              )}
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
          {/* end sticky section */}
        </div>
      )}

      {/* Detail modal */}
      {modal?.kind === 'detail' && (
        <SupplyDetailModal
          supply={modal.row}
          isOpen
          onClose={() => setModal(null)}
          onEdit={canWrite ? (row) => setModal({ kind: 'edit', row }) : undefined}
          onDelete={canDelete ? (_uuid) => setModal({ kind: 'delete', row: modal.row }) : undefined}
          resolveFacility={(id) => facilities.find((f) => f.id === id)?.name ?? null}
        />
      )}

      {/* Other modals */}
      {modal &&
        modal.kind !== 'detail' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-primary-900/40"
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
                      rows.map((r) => ({ ...r, cantidad: 0 })),
                      facilityId,
                    )
                    if (result.created > 0) {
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
                    logCsvActivity('importacion', 'insumos', result.created)
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : 'Error al importar', 'error')
                  }
                }}
              />
            )}

            {modal.kind !== 'import' && (
              <div
                className={cn(
                  'bg-card rounded-xl shadow-xl w-full max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden animate-tc-fade-up',
                  modal.kind === 'history' ? 'max-w-3xl' : 'max-w-[560px]',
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
                          `${tipo === 'entrada' ? 'Entrada' : 'Salida'} de ${cantidad} ${unidad} en ${nombre}`,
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
                    <div className="px-6 py-5 border-b border-border shrink-0">
                      <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
                        Eliminar {selectedIds.size} {selectedIds.size === 1 ? 'insumo' : 'insumos'}
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        Esta acción no se puede deshacer.
                      </p>
                    </div>
                    <div className="px-6 py-5 flex-1 flex flex-col gap-3">
                      <p className="text-sm">
                        ¿Seguro que quieres eliminar <strong>{selectedIds.size}</strong>{' '}
                        {selectedIds.size === 1 ? 'insumo' : 'insumos'} del inventario?
                      </p>
                      <div className="flex items-start gap-2.5 bg-warning-100 border border-warning-300 rounded-md px-3.5 py-3">
                        <Icon
                          name="triangle-alert"
                          size={15}
                          className="shrink-0 mt-0.5 text-warning-foreground"
                        />
                        <span className="text-xs text-warning-foreground/90">
                          Se eliminarán todos los movimientos de stock asociados a{' '}
                          {selectedIds.size === 1 ? 'este insumo' : 'estos insumos'}. Los lotes de
                          producción que los referencien conservarán su historial.
                        </span>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
                      <Button variant="secondary" onClick={() => setModal(null)}>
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
                    </div>
                  </>
                )}
                {modal.kind === 'note' && (
                  <>
                    <div className="px-6 py-5 border-b border-border shrink-0">
                      <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
                        Notas — {modal.row.nombre}
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        Editar observaciones del insumo.
                      </p>
                    </div>
                    <div className="px-6 py-5 flex-1">
                      <textarea
                        className="w-full px-3 py-2 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring resize-none field-sizing-content min-h-9.5"
                        rows={1}
                        maxLength={500}
                        autoFocus
                        placeholder="Observaciones sobre este insumo…"
                        value={noteText}
                        onChange={(e) => setNoteText(e.target.value)}
                      />
                      <span className="text-xs text-muted-foreground">{noteText.length}/500</span>
                    </div>
                    <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
                      <Button variant="secondary" onClick={() => setModal(null)}>
                        Cancelar
                      </Button>
                      <Button
                        variant="primary"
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
                    </div>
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
              'flex items-center gap-2.5 px-4 py-3 rounded-md shadow-lg text-sm text-white',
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
