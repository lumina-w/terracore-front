import React, { useState, useMemo, useEffect, useRef } from 'react'
import type { ColFilterVal } from '@/components/shared/SortableTh'
import { col, plainCol, useTableControls } from '@/components/shared/useTableControls'
import { ModalCloseButton } from '@/components/molecules/modal-close'
import { ListSkeleton, TableSkeleton } from '@/components/ui/skeleton'
import { lockedRowProps, LOCKED_ROW_CLASS } from '@/lib/facilityLock'
import { useFacilityLock, useLockedModalSetter } from '@/hooks/useFacilityLock'
import { FormGrid } from '@/components/molecules/form-grid'
import { InsumosImportModal } from './insumosImport'
import { INSUMO_CSV_COLS, nextInsumoCode } from './importSpecs'
import {
  ActionsCell,
  ColumnHeads,
  DataHead,
  DataRow,
  DataTable,
  FilterBackdrop,
  IdCell,
  NameCell,
  RowAction,
  SelectAllTh,
  SelectCell,
  TD,
} from '@/components/shared/DataTable'
import { SupplyTypeIcon } from '@/components/ui/supply-type-icon'
import { SearchField } from '@/components/molecules/search-field'
import { DeleteConfirmModal } from '@/components/molecules/delete-confirm-modal'
import { finishImportAnimation } from '@/lib/importAnimation'
import { useTakenCodes } from '@/hooks/useTakenCodes'
import { useUsuarios } from '@/hooks/useUsuarios'
import { QTY_DECIMALS, fmtQty, quantityFromClean, roundQty } from '@/lib/quantity'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { Pagination } from '@/components/shared/Pagination'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { Button } from '@/components/ui/button'
import { CancelButton, DeleteButton, SaveButton } from '@/components/ui/action-buttons'
import { Input } from '@/components/ui/input'
import { NumberInput } from '@/components/ui/number-input'
import { Icon } from '@/components/ui/icon'
import { Badge } from '@/components/ui/badge'
import { Chip } from '@/components/ui/chip'
import { IconButton } from '@/components/ui/icon-button'
import { InputGroup } from '@/components/molecules/input-group'
import { Notice } from '@/components/molecules/notice'
import { PageHeader } from '@/components/molecules/page-header'
import { ClearFiltersButton, ModuleActions } from '@/components/molecules/module-actions'
import { MobileListFilters } from '@/components/molecules/mobile-list-filters'
import { EmptyState } from '@/components/molecules/empty-state'
import { useEscapeToClose } from '@/hooks/useEscapeToClose'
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
import { ExportRequestModal } from '@/components/ExportRequestModal'
import type { GlobalMovement } from '@/features/insumos/insumosService'
import { MovimientosTable, MovimientosMobileCards } from '@/components/Insumos/MovimientosTable'
import { useInsumos } from '@/hooks/useInsumos'
import { useActiveFacility } from '@/context/facility-context'
import { LocationField } from '@/components/shared/LocationField'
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

type InsumoRow = Insumo & { _stock: StockLevel }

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
const STOCK_LEVELS: StockLevel[] = ['Suficiente', 'Bajo', 'Crítico']

/** The stock chip a link to Insumos opens with (`?filter=stock_bajo` from the Panel). */
function stockFilterFromUrl(f: string | null): Record<string, ColFilterVal> {
  if (f === 'stock_bajo') return { _stock: ['Bajo'] }
  if (f === 'stock_low' || f === 'critico') return { _stock: ['Crítico'] }
  return {}
}
const ALL_CATEGORIAS = 'Todos los tipos'
const ALL_STOCK = 'Todos los niveles'

// ── Helpers ────────────────────────────────────────────────────────────────
function fmtDate(iso: string) {
  if (!iso) return '-'
  const [y, m, d] = iso.split('-')
  return y && m && d ? `${d}/${m}/${y}` : '-'
}

function csvEscape(v: unknown) {
  const s = v == null ? '' : String(v)
  return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Same columns as the import template, so an exported file imports back. */
function toCSV(rows: Insumo[], facilityName: (id?: string | null) => string) {
  const head = INSUMO_CSV_COLS.join(',')
  const body = rows
    .map((r) =>
      [
        r.id,
        r.nombre,
        r.categoria,
        r.proveedor,
        r.cantidad,
        r.unidad,
        r.minimo,
        r.ubicacion ?? '',
        facilityName(r.facility),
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

// ── StockPill ──────────────────────────────────────────────────────────────
function StockPill({ level }: { level: StockLevel }) {
  return (
    <Badge tone={level === 'Suficiente' ? 'success' : level === 'Bajo' ? 'warning' : 'error'}>
      {level}
    </Badge>
  )
}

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
              <IconButton variant="ghost" size="sm" aria-label="Mes anterior" onClick={prevMonth}>
                <Icon name="chevron-left" size={16} />
              </IconButton>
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
  /** Escape closes the modal; there is no X, the footer's Cancelar does. */
  onClose: () => void
}) {
  useEscapeToClose(onClose)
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
  ubicacion: string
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

function InsumoForm({
  title,
  sub,
  initial,
  existingInsumos = [],
  takenCodes = [],
  ubicaciones: _ubicaciones = [],
  onCancel,
  onSave,
}: {
  title: string
  sub: string
  initial?: Insumo
  existingInsumos?: Insumo[]
  /** Every supply code already used (`useTakenCodes('supplies')`), for the suggested ID. */
  takenCodes?: string[]
  /** Locations already used, offered in the Ubicación field. */
  ubicaciones?: string[]
  onCancel: () => void
  onSave: (a: Insumo) => void
}) {
  const { facilities: allFacilities, facilityId: activeFacilityId } = useActiveFacility()
  const liveFacilities = allFacilities.filter((f) => f.is_active !== false)
  // Where a new supply is born: the facility on screen, or the only one.
  const writeFacility =
    activeFacilityId ?? (liveFacilities.length === 1 ? liveFacilities[0].id : null)
  const [d, setD] = useState<InsumoDraft>(() =>
    initial
      ? {
          ...initial,
          cantidad: String(initial.cantidad),
          minimo: String(initial.minimo),
          unit_cost: String(initial.unit_cost ?? ''),
          nota: initial.nota ?? '',
          ubicacion: initial.ubicacion ?? '',
        }
      : {
          _uuid: '',
          id: nextInsumoCode('Forraje', takenCodes),
          nombre: '',
          categoria: 'Forraje',
          cantidad: '',
          minimo: '',
          unidad: 'kg',
          proveedor: '',
          ubicacion: '',
          ultimaCompra: '',
          unit_cost: '',
          nota: '',
        },
  )
  const initialRef = useRef(d)
  const set = (k: keyof InsumoDraft, v: string) => setD((p) => ({ ...p, [k]: v }))
  // The type sets the ID prefix, so a new supply gets a fresh code when its type
  // changes and an existing one keeps its own (the type is locked on edit).
  const setTipo = (tipo: string) =>
    setD((p) => ({ ...p, categoria: tipo, id: nextInsumoCode(tipo, takenCodes) }))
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
    // Proveedor and Última compra are optional: stock can exist with no
    // purchase on record. A purchase in Finanzas brings both.
    // Required on create; on edit only when the supply already had one (legacy rows).
    (d.ubicacion.trim() || (!!initial && !initial.ubicacion)) &&
    d.unit_cost !== '' &&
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
        <FormGrid>
          <InputGroup label="ID" required>
            <Input className={cn('font-mono', MOBILE_FIELD)} value={d.id} disabled readOnly />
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
          {initial ? (
            <InputGroup label="Tipo" required>
              <Input className={MOBILE_FIELD} value={d.categoria} disabled readOnly />
            </InputGroup>
          ) : (
            <Field label="Tipo" required>
              <CustomSelect value={d.categoria} options={CATEGORIAS} onChange={setTipo} />
            </Field>
          )}
          <InputGroup label="Proveedor">
            <Input
              className={MOBILE_FIELD}
              placeholder="Ej. Solla"
              value={d.proveedor}
              onChange={(e) => set('proveedor', e.target.value)}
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
              disabled={!!initial}
            />
          </InputGroup>
          {initial ? (
            <InputGroup label="Unidad" required>
              <Input className={MOBILE_FIELD} value={d.unidad} disabled readOnly />
            </InputGroup>
          ) : (
            <Field label="Unidad" required>
              {sel('unidad', UNIDADES)}
            </Field>
          )}
          <InputGroup label="Mínimo (alerta)" required>
            <NumberInput
              className={MOBILE_FIELD}
              placeholder="20"
              decimals={QTY_DECIMALS}
              value={d.minimo}
              onValueChange={(nv) => set('minimo', nv)}
            />
          </InputGroup>
          <LocationField
            id="insumo-ubicacion"
            facility={initial?.facility ?? writeFacility}
            value={d.ubicacion}
            onChange={(v) => set('ubicacion', v)}
            required={!initial || !!initial.ubicacion}
            hint="Dónde se guarda dentro de la sede (Bodega, Cuarto frío)."
          />
          <Field label="Última compra">
            <DatePickerInput
              value={d.ultimaCompra}
              onChange={(v) => set('ultimaCompra', v)}
              max={TODAY}
            />
            {ultimaCompraFutura && (
              <p className="text-xs text-destructive">La fecha no puede ser futura.</p>
            )}
          </Field>
          <InputGroup label="Costo unitario (COP)" required>
            <NumberInput
              className={MOBILE_FIELD}
              placeholder="Ej. 15000 o 15000,50"
              value={d.unit_cost}
              onValueChange={(nv) => set('unit_cost', nv)}
            />
          </InputGroup>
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
        </FormGrid>
        <RequiredNote />
      </div>
      <ModalFooter>
        <CancelButton onClick={onCancel} />
        <SaveButton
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
              ubicacion: d.ubicacion.trim(),
            })
          }
        />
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
        title={`Ajustar stock: ${row.nombre}`}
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
        <FormGrid>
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
              value={newCantidad < 0 ? '-' : `${fmtQty(newCantidad)} ${row.unidad}`}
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
        </FormGrid>
        {n > 0 && newCantidad < 0 && (
          <Notice tone="warning" icon={<Icon name="triangle-alert" size={14} />} className="mt-3">
            La salida supera el stock disponible.
          </Notice>
        )}
        <RequiredNote />
      </div>
      <ModalFooter>
        <CancelButton onClick={onCancel} />
        <SaveButton
          disabled={!valid}
          onClick={() => valid && onSave({ tipo, cantidad: n, nota, reason })}
        />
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
    if (!iso) return '-'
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
        {loading && <ListSkeleton rows={4} label="Cargando historial…" />}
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
        <ModalCloseButton onClick={onClose} />
      </ModalFooter>
    </>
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
    <DeleteConfirmModal
      title="Eliminar insumo"
      question={
        <>
          ¿Seguro que quieres eliminar <strong>{row.nombre}</strong> ({row.id}) del inventario?
        </>
      }
      guidance={INSUMO_DELETE_GUIDANCE}
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      {movCount === null && (
        <p className="m-0 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Icon name="loader-circle" size={12} className="animate-spin" /> Verificando referencias…
        </p>
      )}
      {movCount !== null && movCount > 0 && (
        <Notice tone="warning" icon={<Icon name="triangle-alert" size={15} className="shrink-0" />}>
          <span className="flex flex-col gap-0.5">
            <span className="font-semibold">
              Este insumo tiene {movCount} movimiento{movCount !== 1 ? 's' : ''} de stock registrado
              {movCount !== 1 ? 's' : ''}.
            </span>
            <span className="text-xs">
              Se eliminarán todos sus movimientos. Los lotes de producción que lo referencien
              conservarán su historial.
            </span>
          </span>
        </Notice>
      )}
      {movCount === 0 && (
        <p className="m-0 text-xs text-muted-foreground">Sin movimientos de stock asociados.</p>
      )}
    </DeleteConfirmModal>
  )
}

const INSUMO_DELETE_GUIDANCE =
  'Úsalo solo si lo cargaste por error: también borra sus movimientos de stock y el gasto que sumaban en el estado de resultados. Si el insumo se agotó o ya no lo usas, registra una salida con «Ajustar stock».'

// ── MovimientosTab ─────────────────────────────────────────────────────────
function MovimientosTab() {
  const { isAdmin, currentUserId, currentUserName } = useRole()
  // Same scope as the ScopeBadge above the tabs: the facility on screen, or
  // every facility when none is picked.
  const { facilityId } = useActiveFacility()
  // The Usuario filter lists the team of Usuarios, not only who appears on this page.
  const { usuarios } = useUsuarios()
  const userOptions = useMemo(
    () => [...new Set(usuarios.map((u) => u.nombre).filter(Boolean))].sort(),
    [usuarios],
  )
  const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(null)
  const [movements, setMovements] = useState<GlobalMovement[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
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

  const columns = useMemo(
    () => [
      col<GlobalMovement>({
        key: 'insumo',
        label: 'Insumo',
        filter: 'text',
        value: (r) => r.supplyName,
      }),
      col<GlobalMovement>({
        key: 'tipo',
        label: 'Tipo',
        filter: 'multi',
        options: ['entrada', 'salida'],
        optionLabels: { entrada: 'Entrada', salida: 'Salida' },
        value: (r) => r.tipo,
      }),
      col<GlobalMovement>({
        key: 'cantidad',
        label: 'Cantidad',
        filter: 'range',
        rangeDecimals: QTY_DECIMALS,
        value: (r) => r.cantidad,
      }),
      col<GlobalMovement>({
        key: 'anterior',
        label: 'Anterior',
        filter: 'range',
        rangeDecimals: QTY_DECIMALS,
        value: (r) => r.cantidadAnterior,
      }),
      col<GlobalMovement>({
        key: 'nuevo',
        label: 'Nuevo',
        filter: 'range',
        rangeDecimals: QTY_DECIMALS,
        value: (r) => r.cantidadNueva,
      }),
      col<GlobalMovement>({
        key: 'motivo',
        label: 'Motivo',
        filter: 'multi',
        options: Object.values(StockReason),
        optionLabels: STOCK_REASON_LABELS,
        value: (r) => r.reason ?? '',
      }),
      col<GlobalMovement>({
        key: 'usuario',
        label: 'Usuario',
        filter: 'multi',
        options: userOptions,
        value: (r) => r.userFullName ?? r.userName ?? '',
      }),
      col<GlobalMovement>({
        key: 'fecha',
        label: 'Fecha',
        filter: 'daterange',
        maxDate: TODAY,
        value: (r) => r.createdAt,
      }),
      plainCol<GlobalMovement>('notas', 'Notas'),
      plainCol<GlobalMovement>('acciones', 'Acciones', 'right'),
    ],
    [userOptions],
  )
  const table = useTableControls(movements, columns)
  const { filters: colFilters, sortKey, sortDir, rows: filtered } = table

  useEffect(() => {
    setPage(1)
  }, [colFilters, sortKey, sortDir])

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)

  const hasFilter = table.hasFilter

  function fmtDateTime(iso: string) {
    if (!iso) return '-'
    const d = new Date(iso)
    const pad = (n: number) => String(n).padStart(2, '0')
    const MO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
    return `${d.getDate()} ${MO[d.getMonth()]} ${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  if (loading) return <TableSkeleton rows={5} label="Cargando movimientos…" />
  if (error) return <p className="py-6 text-md text-destructive">{error}</p>

  return (
    <div className="flex flex-col gap-3">
      <FilterBackdrop controls={table} />
      <div className="flex items-center gap-3 rounded-xl border border-accent-100 bg-accent-50 px-4 py-3 text-sm text-accent-700">
        <Icon name="info" size={16} className="shrink-0" />
        <div className="flex-1">
          <p>
            Registro de todas las entradas y salidas de stock: ajustes manuales, consumos por
            producción y aplicación de vacunas.
          </p>
          <p className="mt-0.5 text-xs opacity-80">
            {filtered.length !== movements.length
              ? `${filtered.length} de ${movements.length} movimientos`
              : `${movements.length} movimiento${movements.length !== 1 ? 's' : ''} en total`}
          </p>
        </div>
        <ClearFiltersButton
          size="sm"
          disabled={!hasFilter}
          onClick={() => table.setFilters({})}
          className="max-md:hidden"
        />
      </div>

      {movements.length === 0 ? (
        <EmptyState
          icon="history"
          title="Sin movimientos registrados"
          description="Las entradas, salidas y ajustes de stock aparecerán aquí."
        />
      ) : (
        <>
          {/* Desktop */}
          <div className="hidden overflow-hidden rounded-xl border border-border md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <DataHead>
                  <ColumnHeads columns={columns} controls={table} />
                </DataHead>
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
                      Stock insuficiente: {confirmInvert.supplyQty} {confirmInvert.supplyUnit}{' '}
                      disponibles.
                    </Notice>
                  )}
              </div>
              <ModalFooter>
                <CancelButton disabled={invertBusy} onClick={() => setConfirmInvert(null)} />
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
const fmtCOP = (v?: number | null) => (v != null ? `$${Number(v).toLocaleString('es-CO')}` : '-')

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
  const [modal, setModalRaw] = useState<ModalState | null>(null)
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [noteText, setNoteText] = useState('')
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const headerCheckRef = useRef<HTMLInputElement>(null)
  const takenCodes = useTakenCodes('supplies')
  const facilityNameById = useMemo(
    () => new Map(facilities.map((f) => [f.id, f.name])),
    [facilities],
  )
  const facilityName = (id?: string | null) => (id ? (facilityNameById.get(id) ?? '') : '')
  const sedeOptions = useMemo(() => facilities.map((f) => f.name).sort(), [facilities])
  const ubicaciones = useMemo(
    () => [...new Set(data.map((r) => r.ubicacion ?? '').filter(Boolean))].sort(),
    [data],
  )

  const showToast = (text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ text, kind })
    setTimeout(() => setToast(null), 3000)
  }

  const lockOf = useFacilityLock()
  const rowLock = (r: Insumo) => lockOf(r.facility)
  const setModal = useLockedModalSetter(setModalRaw, rowLock, (msg) => showToast(msg, 'error'))

  const searched = useMemo(() => {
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
          facilityName(r.facility),
          r.ubicacion ?? '',
          String(r.cantidad),
          String(r.minimo),
          fmtDate(r.ultimaCompra),
          r._stock,
        ].some((v) => v.toLowerCase().includes(q)),
      )
    return rows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, query, facilityNameById])

  const columns = useMemo(
    () => [
      col<InsumoRow>({ key: 'id', label: 'ID', filter: 'text', value: (r) => r.id }),
      col<InsumoRow>({ key: 'nombre', label: 'Nombre', filter: 'text', value: (r) => r.nombre }),
      col<InsumoRow>({
        key: 'categoria',
        label: 'Tipo',
        filter: 'multi',
        options: CATEGORIAS,
        value: (r) => r.categoria,
      }),
      col<InsumoRow>({
        key: 'proveedor',
        label: 'Proveedor',
        filter: 'text',
        value: (r) => r.proveedor,
      }),
      col<InsumoRow>({
        key: 'cantidad',
        label: 'Cantidad',
        filter: 'range',
        rangeDecimals: QTY_DECIMALS,
        value: (r) => r.cantidad,
      }),
      col<InsumoRow>({
        key: 'minimo',
        label: 'Mínimo',
        filter: 'range',
        rangeDecimals: QTY_DECIMALS,
        value: (r) => r.minimo,
      }),
      col<InsumoRow>({
        key: 'ubicacion',
        label: 'Ubicación',
        filter: 'multi',
        options: ubicaciones,
        value: (r) => r.ubicacion ?? '',
      }),
      col<InsumoRow>({
        key: 'sede',
        label: 'Sede',
        filter: 'multi',
        options: sedeOptions,
        value: (r) => facilityName(r.facility),
      }),
      col<InsumoRow>({
        key: '_stock',
        label: 'Stock',
        filter: 'multi',
        options: STOCK_LEVELS,
        value: (r) => r._stock,
      }),
      col<InsumoRow>({
        key: 'ultimaCompra',
        label: 'Última compra',
        filter: 'daterange',
        maxDate: TODAY,
        value: (r) => r.ultimaCompra,
      }),
      col<InsumoRow>({
        key: 'unit_cost',
        label: 'Costo unit.',
        filter: 'range',
        rangeDecimals: 2,
        value: (r) => r.unit_cost ?? null,
      }),
      plainCol<InsumoRow>('nota', 'Notas'),
      plainCol<InsumoRow>('acciones', 'Acciones', 'right'),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ubicaciones, sedeOptions, facilityNameById],
  )
  const table = useTableControls(searched, columns, stockFilterFromUrl(searchParams.get('filter')))
  const {
    filters: colFilters,
    setFilter: setColFilter,
    sortKey,
    sortDir,
    onSort,
    rows: filtered,
  } = table

  useEffect(() => {
    setPage(1)
  }, [query, colFilters])
  const hasActiveFilter = query.trim() !== '' || table.isDirty
  const clearAll = () => {
    table.reset()
    setQuery('')
  }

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

  const onExportClick = async () => {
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
          toCSV(filtered, facilityName),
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
  }

  const emptyProps = {
    icon: 'package',
    title: 'Sin insumos registrados',
    description:
      data.length > 0 ? undefined : 'Agrega tu primer insumo o impórtalos desde una plantilla.',
    filtered: data.length > 0,
  }

  const activeStock = (colFilters._stock as string[] | undefined) ?? []
  const toggleStock = (level: StockLevel) =>
    setColFilter(
      '_stock',
      activeStock.includes(level)
        ? activeStock.filter((x) => x !== level)
        : [...activeStock, level],
    )
  const stockCount = (level: StockLevel) =>
    data.filter((r) => getStockLevel(r.cantidad, r.minimo) === level).length

  const pagination = filtered.length > 0 && (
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
  )

  return (
    <div className="p-4 lg:p-6 flex flex-col gap-4 lg:gap-6 flex-1 min-h-0">
      <FilterBackdrop controls={table} />

      <PageHeader
        title="Insumos"
        subtitle="Gestiona alimentos, medicamentos y suministros del inventario."
        actions={
          activeTab === 'inventario' ? (
            <ModuleActions
              onClearFilters={clearAll}
              hasActiveFilter={hasActiveFilter}
              onImport={
                canImport && canImportCsv
                  ? () => guard(() => setModal({ kind: 'import' }))
                  : undefined
              }
              onExport={canExportCsv ? onExportClick : undefined}
              exportDisabled={filtered.length === 0 || exportBusy}
              createLabel="Nuevo insumo"
              createIcon="package"
              onCreate={canWrite ? () => guard(() => setModal({ kind: 'new' })) : undefined}
            />
          ) : undefined
        }
      />

      {activeTab === 'inventario' && <SuppliesSummaryCards insumos={data} loading={false} />}

      <section className="flex flex-col gap-3 lg:gap-0 lg:bg-white lg:border lg:border-border lg:rounded-xl lg:overflow-hidden">
        {/* Search on the left, the tabs centred between it and the stock chips on the right. */}
        <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-4 lg:p-4 lg:border-b lg:border-border">
          <div className="flex flex-wrap items-center gap-2 max-lg:order-first">
            {activeTab === 'inventario' && (
              <SearchField
                placeholder="Buscar nombre, ID o proveedor…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="max-lg:w-full lg:w-[280px] lg:h-10 max-md:h-12 max-md:rounded-xl max-md:px-3.5 max-md:[&_input]:text-base"
              />
            )}
            {activeTab === 'inventario' && selectedIds.size > 0 && (
              <Badge tone="info" dot={false}>
                {selectedIds.size} {selectedIds.size === 1 ? 'seleccionado' : 'seleccionados'}
              </Badge>
            )}
            {activeTab === 'inventario' && selectedIds.size > 0 && canDelete && (
              <DeleteButton onClick={() => setModal({ kind: 'bulk-delete' })}>
                Eliminar {selectedIds.size} {selectedIds.size === 1 ? 'insumo' : 'insumos'}
              </DeleteButton>
            )}
          </div>

          <Segmented
            ariaLabel="Sección de insumos"
            value={activeTab}
            onValueChange={(nv) => setActiveTab(nv as 'inventario' | 'movimientos')}
            className="max-lg:w-full max-md:rounded-xl lg:justify-self-center"
          >
            <Segment value="inventario">
              <Icon name="rows-3" size={15} /> Inventario
            </Segment>
            <Segment value="movimientos">
              <Icon name="history" size={15} /> Movimientos
            </Segment>
          </Segmented>

          <div className="hidden lg:flex flex-wrap justify-end gap-1.5">
            {activeTab === 'inventario' && (
              <>
                <Chip
                  active={activeStock.length === 0}
                  count={data.length}
                  className="shrink-0 max-md:h-9"
                  onClick={() => setColFilter('_stock', null)}
                >
                  Todos
                </Chip>
                {STOCK_LEVELS.map((level) => (
                  <Chip
                    key={level}
                    active={activeStock.includes(level)}
                    count={stockCount(level)}
                    className="shrink-0 max-md:h-9"
                    onClick={() => toggleStock(level)}
                  >
                    {level}
                  </Chip>
                ))}
              </>
            )}
          </div>
        </div>

        {activeTab === 'inventario' && (
          <MobileListFilters
            selects={[
              {
                id: 'insumos-filtro-tipo',
                label: 'Tipo',
                value: (colFilters.categoria as string[] | undefined)?.[0] ?? ALL_CATEGORIAS,
                allLabel: ALL_CATEGORIAS,
                options: CATEGORIAS,
                onChange: (v) => setColFilter('categoria', v ? [v] : null),
              },
              {
                id: 'insumos-filtro-stock',
                label: 'Stock',
                value: activeStock[0] ?? ALL_STOCK,
                allLabel: ALL_STOCK,
                options: STOCK_LEVELS,
                onChange: (v) => setColFilter('_stock', v ? [v] : null),
              },
            ]}
            sorts={[
              { key: 'nombre', label: 'Nombre', asc: 'A → Z', desc: 'Z → A' },
              {
                key: 'ultimaCompra',
                label: 'Fecha',
                icon: 'calendar',
                asc: 'Ant. → Rec.',
                desc: 'Rec. → Ant.',
              },
            ]}
            sortKey={sortKey}
            sortDir={sortDir}
            onSort={(key) => {
              if (sortKey === key && sortDir === 'desc') table.clearSort()
              else onSort(key)
            }}
          />
        )}

        {activeTab === 'movimientos' && (
          <div key="movimientos" className="animate-tc-fade-up flex flex-col lg:p-4">
            <MovimientosTab />
          </div>
        )}

        {activeTab === 'inventario' && (
          <div key="inventario" className="animate-tc-fade-up flex min-h-0 flex-1 flex-col">
            {filtered.length === 0 && <EmptyState {...emptyProps} />}

            {/* ── Mobile card list (< lg) ────────────────────────────────────── */}
            {filtered.length > 0 && (
              <div className="flex flex-col gap-2 lg:hidden">
                {paginated.map((r) => (
                  <div
                    key={r._uuid}
                    {...lockedRowProps(rowLock(r))}
                    className={cn(
                      'rounded-xl border border-border bg-white p-3.5',
                      rowLock(r) && LOCKED_ROW_CLASS,
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <SupplyTypeIcon
                          tipo={r.categoria}
                          size={40}
                          className="size-11 rounded-xl"
                        />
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
                            {r.id} · {r.categoria} · {r.proveedor || r.unidad}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-base font-bold tabular-nums text-foreground">
                        {fmtQty(r.cantidad)} {r.unidad}
                      </span>
                    </div>
                    <div className="mt-2.5 flex items-center gap-2.5">
                      <StockPill level={r._stock} />
                      <span className="shrink-0 text-2xs text-muted-foreground">
                        mín. {fmtQty(r.minimo)} {r.unidad}
                      </span>
                      {r.unit_cost != null && (
                        <span className="ml-auto text-xs text-muted-foreground">
                          {fmtCOP(r.unit_cost)} / {r.unidad}
                        </span>
                      )}
                    </div>
                    {hasActions && (
                      <div className="mt-3 flex gap-2 border-t border-muted pt-3">
                        {canWrite && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="max-md:min-h-10 flex-1"
                            iconLeft={<Icon name="arrow-up-down" size={13} />}
                            onClick={() => guard(() => setModal({ kind: 'stock', row: r }))}
                          >
                            Ajustar stock
                          </Button>
                        )}
                        {canWrite && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="max-md:min-h-10 flex-1"
                            iconLeft={<Icon name="pencil" size={13} />}
                            onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                          >
                            Editar
                          </Button>
                        )}
                        {canDelete && (
                          <DeleteButton
                            size="sm"
                            className="max-md:min-h-10 flex-1"
                            onClick={() => guard(() => setModal({ kind: 'delete', row: r }))}
                          />
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* ── Desktop table (lg+) ────────────────────────────────────────── */}
            {filtered.length > 0 && (
              <DataTable className="hidden lg:block">
                <DataHead>
                  {canDelete && (
                    <SelectAllTh
                      checkRef={headerCheckRef}
                      checked={allSelectedOnPage}
                      onChange={toggleSelectAll}
                    />
                  )}
                  <ColumnHeads
                    columns={columns}
                    controls={table}
                    skip={hasActions ? [] : ['acciones']}
                  />
                </DataHead>
                <tbody>
                  {paginated.map((r) => (
                    <DataRow key={r._uuid} selected={selectedIds.has(r._uuid)} lock={rowLock(r)}>
                      {canDelete && (
                        <SelectCell
                          label={r.nombre}
                          checked={selectedIds.has(r._uuid)}
                          onChange={() => toggleSelect(r._uuid)}
                        />
                      )}
                      <IdCell>{r.id}</IdCell>
                      <NameCell
                        icon={<SupplyTypeIcon tipo={r.categoria} />}
                        name={r.nombre}
                        dirty={r._dirty}
                        onOpen={() => setModal({ kind: 'detail', row: r })}
                      />
                      <td className={cn(TD, 'text-foreground')}>{r.categoria}</td>
                      <td className={cn(TD, 'text-muted-foreground')}>{r.proveedor || '-'}</td>
                      <td
                        className={cn(TD, 'text-right font-medium tabular-nums whitespace-nowrap')}
                      >
                        {fmtQty(r.cantidad)} {r.unidad}
                      </td>
                      <td
                        className={cn(
                          TD,
                          'text-right tabular-nums text-muted-foreground whitespace-nowrap',
                        )}
                      >
                        {fmtQty(r.minimo)} {r.unidad}
                      </td>
                      <td className={cn(TD, 'text-muted-foreground')}>{r.ubicacion || '-'}</td>
                      <td className={cn(TD, 'text-muted-foreground')}>
                        {facilityName(r.facility) || '-'}
                      </td>
                      <td className={TD}>
                        <StockPill level={r._stock} />
                      </td>
                      <td className={cn(TD, 'text-muted-foreground whitespace-nowrap')}>
                        {fmtDate(r.ultimaCompra)}
                      </td>
                      <td
                        className={cn(
                          TD,
                          'text-right tabular-nums text-muted-foreground whitespace-nowrap',
                        )}
                      >
                        {fmtCOP(r.unit_cost)}
                      </td>
                      <td className={cn(TD, 'max-w-[200px]')}>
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
                        <ActionsCell>
                          {canWrite && (
                            <RowAction
                              icon="arrow-up-down"
                              label={`Ajustar stock de ${r.nombre}`}
                              title={isBlocked ? 'Compra un plan para continuar' : 'Ajustar stock'}
                              onClick={() => guard(() => setModal({ kind: 'stock', row: r }))}
                            />
                          )}
                          <RowAction
                            icon="history"
                            label={`Historial de stock de ${r.nombre}`}
                            title="Historial de stock"
                            onClick={() => setModal({ kind: 'history', row: r })}
                          />
                          {canWrite && (
                            <RowAction
                              icon="pencil"
                              label={`Editar ${r.nombre}`}
                              title={isBlocked ? 'Compra un plan para continuar' : 'Editar'}
                              onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                            />
                          )}
                          {canDelete && (
                            <RowAction
                              icon="trash-2"
                              danger
                              label={`Eliminar ${r.nombre}`}
                              title={
                                isBlocked
                                  ? 'Compra un plan para continuar'
                                  : 'Eliminar (solo para un registro cargado por error)'
                              }
                              onClick={() => guard(() => setModal({ kind: 'delete', row: r }))}
                            />
                          )}
                        </ActionsCell>
                      )}
                    </DataRow>
                  ))}
                </tbody>
              </DataTable>
            )}

            {pagination && (
              <div className="max-lg:rounded-xl max-lg:border max-lg:border-border max-lg:overflow-hidden">
                {pagination}
              </div>
            )}
          </div>
        )}
      </section>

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

      {modal?.kind === 'delete' && (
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
      {modal?.kind === 'bulk-delete' && (
        <DeleteConfirmModal
          title={`Eliminar ${selectedIds.size} ${selectedIds.size === 1 ? 'insumo' : 'insumos'}`}
          question={
            <>
              ¿Seguro que quieres eliminar <strong>{selectedIds.size}</strong>{' '}
              {selectedIds.size === 1 ? 'insumo' : 'insumos'} del inventario?
            </>
          }
          guidance={INSUMO_DELETE_GUIDANCE}
          busy={bulkDeleting}
          onCancel={() => setModal(null)}
          onConfirm={confirmBulkDelete}
        >
          <Notice
            tone="warning"
            icon={<Icon name="triangle-alert" size={15} className="shrink-0" />}
          >
            Se eliminarán todos los movimientos de stock asociados a{' '}
            {selectedIds.size === 1 ? 'este insumo' : 'estos insumos'}. Los lotes de producción que
            los referencien conservarán su historial.
          </Notice>
        </DeleteConfirmModal>
      )}

      {/* Other modals */}
      {modal &&
        modal.kind !== 'detail' &&
        modal.kind !== 'delete' &&
        modal.kind !== 'bulk-delete' &&
        createPortal(
          <div
            className={cn(
              'fixed inset-0 z-50 flex items-center justify-center bg-primary-900/40 p-4 md:p-6',
              FULLSCREEN_KINDS.includes(modal.kind) && 'max-md:p-0',
            )}
            onClick={() => setModal(null)}
          >
            {modal.kind === 'import' && (
              <InsumosImportModal
                existingIds={takenCodes}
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
                    await finishImportAnimation()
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
                  FULLSCREEN_KINDS.includes(modal.kind) && MODAL_FULLSCREEN,
                )}
                onClick={(e) => e.stopPropagation()}
              >
                {modal.kind === 'new' && (
                  <InsumoForm
                    title="Nuevo insumo"
                    sub="Completa los datos del insumo a registrar."
                    existingInsumos={data}
                    takenCodes={takenCodes}
                    ubicaciones={ubicaciones}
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
                    ubicaciones={ubicaciones}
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
                {modal.kind === 'note' && (
                  <>
                    <ModalHeader
                      icon="notebook-pen"
                      tone="info"
                      title={`Notas: ${modal.row.nombre}`}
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
                      <CancelButton onClick={() => setModal(null)} />
                      <SaveButton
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
                      />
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
