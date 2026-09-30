import React, { useState, useMemo, useEffect, useRef } from 'react'
import { TextAction } from '@/components/ui/text-action'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { Pagination } from '@/components/shared/Pagination'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'
import { todayInBogota } from '@/lib/dates'
import { ApiError } from '@/lib/apiError'
import type { Animal } from '@/features/animales/types'
import {
  importAnimales,
  patchAnimalNote,
  fromBackend,
  parsePrecioAdqCSV,
  resolveFacilityIdCSV,
} from '@/features/animales/animalesService'
import { fetchAllPages } from '@/services/auth'
import type { BackendAnimal } from '@/features/animales/types'
import { logCsvActivity } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import type { ImportResult, ImportValidationError } from '@/features/animales/animalesService'
import { useAnimales } from '@/hooks/useAnimales'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import { useRole } from '@/hooks/useRole'
import { exportBlockedMessage } from '@/lib/plan'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { ExpandableNote } from '@/components/shared/ExpandableNote'
import { AnimalDetailModal } from '@/components/animals/AnimalDetailModal'
import { AnimalsSummaryCards } from '@/components/animals/AnimalsSummaryCards'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { useActiveFacility } from '@/context/facility-context'
import { withFacility } from '@/features/facilities/facilitiesService'
import type { Facility } from '@/features/facilities/types'

interface RangeFilter {
  min: string
  max: string
}
type ColFilterVal = string | string[] | RangeFilter | null

type ModalState =
  | { kind: 'new' }
  | { kind: 'edit'; row: Animal }
  | { kind: 'delete'; row: Animal }
  | { kind: 'import' }
  | { kind: 'detail'; row: Animal }
  | { kind: 'bulk-delete' }

const TODAY = todayInBogota()
const TIPOS = ['Bovino', 'Porcino', 'Ovino', 'Caprino', 'Equino', 'Avícola', 'Otro']

const RAZAS_BY_TIPO: Record<string, string[]> = {
  Bovino: ['Holstein', 'Normando', 'Gyr', 'Brahman', 'Nelore', 'Cebú', 'Shorthorn'],
  Porcino: ['Landrace', 'Duroc', 'Pietrain', 'Yorkshire', 'Hampshire', 'Criollo Colombiano'],
  Ovino: [
    'Katahdin',
    'Santa Inés',
    'Dorper',
    'Pelibuey',
    'Charollais',
    'Corriedale',
    'Romney Marsh',
    'Merino Rambouillet',
    'Criolla',
  ],
  Caprino: ['Saanen', 'Alpina', 'Toggenburg', 'Anglonubiana', 'Boer', 'Angora'],
  Equino: [
    'Paso Fino Colombiano',
    'Trocha Pura',
    'Trocha-Galope',
    'Trote-Galope',
    'Criollo Llanero Araucano',
    'Pura Sangre',
  ],
  Avícola: [
    'Leghorn',
    'Babcock Brown',
    'Lohmann Brown',
    'Dekalb Warren',
    'Hisex Brown',
    'Rhode Island Red',
    'Sussex',
    'Plymouth Rock',
    'Ross',
    'Hubbard',
    'Cornish',
  ],
  Otro: [],
}

const TIPO_PREFIX: Record<string, string> = {
  Bovino: 'BOV',
  Porcino: 'POR',
  Ovino: 'OVI',
  Caprino: 'CAP',
  Equino: 'EQU',
  Avícola: 'AVI',
  Otro: 'OTR',
}

function nextAnimalId(tipo: string, existing: Animal[]): string {
  const prefix = TIPO_PREFIX[tipo] ?? tipo.slice(0, 3).toUpperCase()
  const re = new RegExp(`^${prefix}-(\\d+)$`)
  const max = existing.reduce((m, a) => {
    const match = a.id.match(re)
    return match ? Math.max(m, parseInt(match[1], 10)) : m
  }, 0)
  return `${prefix}-${String(max + 1).padStart(3, '0')}`
}
const ID_RE = /^(BOV|POR|OVI|CAP|EQU|AVI|OTR)-\d{3}$/

const SALUDES: Animal['salud'][] = [
  'Saludable',
  'En tratamiento',
  'Enfermo',
  'Cuarentena',
  'Fallecido',
]
const CSV_COLS = [
  'ID',
  'Nombre',
  'Tipo',
  'Raza',
  'Nacimiento',
  'Peso',
  'Salud',
  'Ubicacion',
  'Precio_adq',
  'Notas',
]

// ── Server-side query builder ─────────────────────────────────────────────
const TIPO_TO_API: Record<string, string> = {
  Bovino: 'bovino',
  Porcino: 'porcino',
  Ovino: 'ovino',
  Caprino: 'caprino',
  Equino: 'equino',
  Avícola: 'avicola',
  Otro: 'otro',
}
const SALUD_TO_API: Record<string, string> = {
  Saludable: 'sano',
  Enfermo: 'enfermo',
  'En tratamiento': 'en_tratamiento',
  Cuarentena: 'cuarentena',
  Fallecido: 'fallecido',
}
const SORT_FIELD_MAP: Record<string, string> = {
  id: 'code',
  nombre: 'name',
  tipo: 'type',
  raza: 'breed',
  nacimiento: 'birth_date',
  peso: 'weight_kg',
  purchase_price: 'purchase_price',
  salud: 'health_status',
  ubicacion: 'location',
}

function buildQueryString(
  search: string,
  colFilters: Record<string, ColFilterVal>,
  sortKey: string | null,
  sortDir: 'asc' | 'desc',
  newMonthFilter: boolean,
): string {
  const p = new URLSearchParams()
  p.set('page_size', '500')

  const searchTerms: string[] = []
  if (search.trim()) searchTerms.push(search.trim())
  if (typeof colFilters.id === 'string' && colFilters.id) searchTerms.push(colFilters.id)
  if (typeof colFilters.nombre === 'string' && colFilters.nombre)
    searchTerms.push(colFilters.nombre)
  if (searchTerms.length > 0) p.set('search', searchTerms.join(' '))

  const multiMap: [string, string, Record<string, string>][] = [
    ['tipo', 'type', TIPO_TO_API],
    ['salud', 'health_status', SALUD_TO_API],
    ['ubicacion', 'location', {}],
    ['raza', 'breed', {}],
  ]
  for (const [col, apiParam, valMap] of multiMap) {
    const val = colFilters[col]
    if (Array.isArray(val) && val.length > 0) val.forEach((v) => p.append(apiParam, valMap[v] ?? v))
  }

  const peso = colFilters.peso as RangeFilter | undefined
  if (peso?.min) p.set('weight_min', peso.min)
  if (peso?.max) p.set('weight_max', peso.max)

  const price = colFilters.purchase_price as RangeFilter | undefined
  if (price?.min) p.set('purchase_price_min', price.min)
  if (price?.max) p.set('purchase_price_max', price.max)

  const nac = colFilters.nacimiento as RangeFilter | undefined
  if (nac?.min) p.set('birth_date_min', nac.min)
  if (nac?.max) p.set('birth_date_max', nac.max)

  if (newMonthFilter) {
    const today = todayInBogota()
    const [year, month] = today.split('-')
    p.set('created_month', `${year}-${month}`)
  }

  if (sortKey) {
    const field = SORT_FIELD_MAP[sortKey]
    if (field) p.set('ordering', sortDir === 'desc' ? `-${field}` : field)
  }

  return p.toString()
}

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

function toCSV(rows: Animal[]) {
  const head = CSV_COLS.join(',')
  const body = rows
    .map((r) =>
      [
        r.id,
        r.nombre,
        r.tipo,
        r.raza,
        r.nacimiento,
        r.peso,
        r.salud,
        r.ubicacion,
        r.purchase_price ?? '',
        r.note ?? '',
      ]
        .map(csvEscape)
        .join(','),
    )
    .join('\n')
  return head + '\n' + body
}

function triggerDownload(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), {
    href: url,
    download: filename,
  })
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

// ── HealthBadge ────────────────────────────────────────────────────────────
function HealthBadge({ value }: { value: Animal['salud'] }) {
  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap',
        value === 'Saludable' && 'bg-success-100 text-success-foreground border-success-300',
        value === 'Enfermo' && 'bg-warning-100 text-warning-foreground border-warning-300',
        value === 'En tratamiento' && 'bg-orange-100 text-orange-700 border-orange-300',
        value === 'Cuarentena' && 'bg-blue-100 text-blue-700 border-blue-300',
        value === 'Fallecido' && 'bg-destructive-100 text-destructive-900 border-destructive-300',
      )}
    >
      {value}
    </span>
  )
}

// ── CustomSelect ─────────────────────────────────────────────────────────────
function CustomSelect({
  value,
  options,
  onChange,
  triggerCls,
  placeholder,
}: {
  value: string
  options: string[]
  onChange: (v: string) => void
  triggerCls?: string
  placeholder?: string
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
          {value || placeholder || ''}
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
              {options.length === 0 ? (
                <p className="px-3 py-2 text-xs text-muted-foreground italic">
                  Sin opciones disponibles
                </p>
              ) : (
                options.map((opt) => (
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
                    {opt}
                  </button>
                ))
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

// ── ComboInput ────────────────────────────────────────────────────────────────
function ComboInput({
  value,
  options,
  onChange,
  placeholder,
  className,
}: {
  value: string
  options: string[]
  onChange: (v: string) => void
  placeholder?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)

  const filtered = options.filter(
    (o) => !value.trim() || o.toLowerCase().includes(value.trim().toLowerCase()),
  )

  const openDrop = () => {
    setRect(
      inputRef.current?.closest<HTMLDivElement>('[data-combo-wrap]')?.getBoundingClientRect() ??
        null,
    )
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (
        !(e.target as Element)?.closest('[data-combo-drop]') &&
        !(e.target as Element)?.closest('[data-combo-wrap]')
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const baseCls =
    'w-full h-[38px] px-3 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'

  return (
    <div className="relative" data-combo-wrap="">
      <input
        ref={inputRef}
        className={cn(baseCls, 'pr-9', className)}
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
        }}
        onFocus={openDrop}
      />
      <button
        ref={btnRef}
        type="button"
        data-combo-wrap=""
        onClick={() => (open ? setOpen(false) : openDrop())}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground cursor-pointer"
      >
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={14} />
      </button>
      {open &&
        rect &&
        filtered.length > 0 &&
        createPortal(
          <div
            data-combo-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: rect.left,
              width: rect.width,
              zIndex: 9999,
            }}
            className="bg-card border border-border rounded-lg shadow-xl overflow-hidden animate-tc-fade-up"
          >
            <div className="overflow-y-auto max-h-[200px] py-1">
              {filtered.map((opt) => (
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
                  {opt}
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

// ── DatePickerInput ───────────────────────────────────────────────────────────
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
  const [viewYear, setViewYear] = useState(parsed?.getFullYear() ?? today.getFullYear())
  const [viewMonth, setViewMonth] = useState(parsed?.getMonth() ?? today.getMonth())

  const openPicker = () => {
    setRect(triggerRef.current?.getBoundingClientRect() ?? null)
    if (parsed) {
      setViewYear(parsed.getFullYear())
      setViewMonth(parsed.getMonth())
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

  const prevMonth = () =>
    viewMonth === 0 ? (setViewYear((y) => y - 1), setViewMonth(11)) : setViewMonth((m) => m - 1)
  const nextMonth = () =>
    viewMonth === 11 ? (setViewYear((y) => y + 1), setViewMonth(0)) : setViewMonth((m) => m + 1)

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
                className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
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
interface FilterPopoverProps {
  colLabel: string
  kind: 'text' | 'range' | 'multi' | 'daterange'
  options?: string[]
  value: ColFilterVal
  onChange: (v: ColFilterVal) => void
  onClose: () => void
  rect: DOMRect | null
}

function FilterPopover({
  colLabel,
  kind,
  options = [],
  value,
  onChange,
  onClose,
  rect,
}: FilterPopoverProps) {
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
            inputMode="numeric"
            placeholder="Mín"
            value={v.min !== '' ? Number(v.min).toLocaleString('es-CO') : ''}
            onChange={(e) => setPending({ ...v, min: e.target.value.replace(/\D/g, '') })}
            className={finputCls}
          />
          <input
            type="text"
            inputMode="numeric"
            placeholder="Máx"
            value={v.max !== '' ? Number(v.max).toLocaleString('es-CO') : ''}
            onChange={(e) => setPending({ ...v, max: e.target.value.replace(/\D/g, '') })}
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
            <DatePickerInput value={v.min} onChange={(val) => setPending({ ...v, min: val })} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-muted-foreground px-0.5">Hasta</span>
            <DatePickerInput value={v.max} onChange={(val) => setPending({ ...v, max: val })} />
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
              label={opt}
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
  filterKind?: 'text' | 'range' | 'multi' | 'daterange'
  filterOpts?: string[]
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
            'inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap',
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

// ── AnimalForm ─────────────────────────────────────────────────────────────
type AnimalDraft = {
  id: string
  nombre: string
  tipo: string
  raza: string
  nacimiento: string
  peso: string
  salud: string
  ubicacion: string
  purchase_price: string
  note: string
  facility: string
}

interface AnimalFormProps {
  title: string
  sub: string
  initial?: Animal
  existingAnimals?: Animal[]
  onCancel: () => void
  onSave: (a: Animal) => void
  ubicaciones?: string[]
  razas?: string[]
  facilities?: Pick<Facility, 'id' | 'name'>[]
}

function AnimalForm({
  title,
  sub,
  initial,
  existingAnimals = [],
  onCancel,
  onSave,
  ubicaciones = [],
  razas: _razas = [],
  facilities = [],
}: AnimalFormProps) {
  const [d, setD] = useState<AnimalDraft>(() =>
    initial
      ? {
          ...initial,
          peso: String(initial.peso),
          purchase_price: String(initial.purchase_price ?? ''),
          note: initial.note ?? '',
          facility: initial.facility ?? '',
        }
      : {
          id: nextAnimalId('Porcino', existingAnimals),
          nombre: '',
          tipo: 'Porcino',
          raza: '',
          nacimiento: '',
          peso: '',
          salud: 'Saludable',
          ubicacion: '',
          purchase_price: '',
          note: '',
          facility: '',
        },
  )
  const initialRef = useRef(d)
  const set = (k: keyof AnimalDraft, v: string) => setD((prev) => ({ ...prev, [k]: v }))

  const setTipo = (tipo: string) =>
    setD((prev) => ({
      ...prev,
      tipo,
      id: initial ? prev.id : nextAnimalId(tipo, existingAnimals),
      raza: RAZAS_BY_TIPO[tipo]?.includes(prev.raza) ? prev.raza : '',
    }))

  const isDirty = JSON.stringify(d) !== JSON.stringify(initialRef.current)
  const requiredFilled = !!(
    d.id.trim() &&
    d.nombre.trim() &&
    d.tipo &&
    d.raza.trim() &&
    d.nacimiento &&
    d.peso !== '' &&
    d.salud &&
    d.ubicacion &&
    d.purchase_price !== ''
  )
  const valid = requiredFilled && (initial ? isDirty : true)

  const fieldCls =
    'w-full h-[38px] px-3 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'
  const labelCls = 'text-xs font-semibold text-muted-foreground'

  const req = <span className="text-destructive ml-0.5">*</span>
  const field = (lbl: string, children: React.ReactNode, required = false) => (
    <div className="flex flex-col gap-1.5">
      <label className={labelCls}>
        {lbl}
        {required && req}
      </label>
      {children}
    </div>
  )

  const NO_FACILITY = 'Sin sede'
  const facilityIdToName = new Map(facilities.map((f) => [f.id, f.name]))
  const facilityNameToId = new Map(facilities.map((f) => [f.name, f.id]))
  const facilityOptions = [NO_FACILITY, ...facilities.map((f) => f.name)]

  const enumSelect = (key: keyof AnimalDraft, opts: string[]) => (
    <CustomSelect
      value={d[key]}
      options={opts}
      onChange={(v) => (key === 'tipo' ? setTipo(v) : set(key, v))}
      triggerCls={fieldCls}
    />
  )

  return (
    <>
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">{title}</h2>
        <p className="text-sm text-muted-foreground">{sub}</p>
      </div>

      <div className="px-6 py-5 overflow-y-auto flex-1">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
          {field(
            'ID',
            <input
              className={cn(
                fieldCls,
                'bg-muted cursor-not-allowed font-mono text-muted-foreground',
              )}
              value={d.id}
              readOnly
            />,
            true,
          )}
          {field(
            'Nombre',
            <input
              className={fieldCls}
              placeholder="Ej. Gordo"
              value={d.nombre}
              onChange={(e) => set('nombre', e.target.value)}
            />,
            true,
          )}
          {field(
            'Tipo',
            initial ? (
              <input
                className={cn(fieldCls, 'bg-muted cursor-not-allowed text-muted-foreground')}
                value={d.tipo}
                readOnly
              />
            ) : (
              enumSelect('tipo', TIPOS)
            ),
            true,
          )}
          {field(
            'Raza',
            <CustomSelect
              value={d.raza}
              options={RAZAS_BY_TIPO[d.tipo] ?? []}
              onChange={(v) => set('raza', v)}
              placeholder="Seleccionar raza…"
            />,
            true,
          )}
          {field(
            'Fecha de nacimiento',
            <DatePickerInput
              value={d.nacimiento}
              onChange={(v) => set('nacimiento', v)}
              max={TODAY}
            />,
            true,
          )}
          {field(
            'Peso (kg)',
            <input
              className={fieldCls}
              type="text"
              inputMode="numeric"
              placeholder="120"
              value={d.peso !== '' ? Number(d.peso).toLocaleString('es-CO') : ''}
              onChange={(e) => set('peso', e.target.value.replace(/\D/g, ''))}
            />,
            true,
          )}
          {field('Salud', enumSelect('salud', SALUDES), true)}
          {field(
            'Ubicación',
            <ComboInput
              value={d.ubicacion}
              options={ubicaciones}
              onChange={(v) => set('ubicacion', v)}
              placeholder="Seleccionar o escribir ubicación…"
            />,
            true,
          )}
          {field(
            'Precio de adquisición (COP)',
            <input
              type="text"
              inputMode="numeric"
              className={fieldCls}
              placeholder="Ej. 2.500.000"
              value={d.purchase_price ? Number(d.purchase_price).toLocaleString('es-CO') : ''}
              onChange={(e) => set('purchase_price', e.target.value.replace(/\D/g, ''))}
            />,
            true,
          )}
          {initial &&
            facilities.length > 0 &&
            field(
              'Sede',
              <CustomSelect
                value={d.facility ? (facilityIdToName.get(d.facility) ?? NO_FACILITY) : NO_FACILITY}
                options={facilityOptions}
                onChange={(v) =>
                  set('facility', v === NO_FACILITY ? '' : (facilityNameToId.get(v) ?? ''))
                }
                triggerCls={fieldCls}
              />,
            )}
          <div className="flex flex-col gap-1.5">
            <label className={labelCls}>
              Notas <span className="font-normal text-muted-foreground/70">(opcional)</span>
            </label>
            <textarea
              className="w-full px-3 py-2 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring resize-none field-sizing-content min-h-9.5"
              rows={1}
              maxLength={500}
              placeholder="Observaciones sobre este animal…"
              value={d.note}
              onChange={(e) => set('note', e.target.value)}
            />
            <span className="text-xs text-muted-foreground text-right">{d.note.length}/500</span>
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
          disabled={!valid}
          onClick={() =>
            valid &&
            onSave({
              _uuid: initial?._uuid ?? '',
              ...d,
              tipo: d.tipo as Animal['tipo'],
              peso: Number(d.peso) || 0,
              salud: d.salud as Animal['salud'],
              purchase_price: d.purchase_price === '' ? null : Number(d.purchase_price),
              facility: d.facility || null,
            })
          }
        >
          Guardar
        </Button>
      </div>
    </>
  )
}

// ── ImportCSVModal ─────────────────────────────────────────────────────────
interface ParseResult {
  filename: string
  valid: Animal[]
  invalid: Array<Animal & { _error: string; _line: number }>
  errors: string[]
}

interface ImportedRow {
  animal: Animal
  index: number
  ok: boolean
  errorMsg: string
}

const IMPORT_PAGE_SIZE = 25

function getPageTabs(current: number, total: number): (number | '...')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const tabs: (number | '...')[] = [1]
  if (current - 1 > 2) tabs.push('...')
  for (let p = Math.max(2, current - 1); p <= Math.min(total - 1, current + 1); p++) tabs.push(p)
  if (current + 1 < total - 1) tabs.push('...')
  tabs.push(total)
  return tabs
}

function ImportCSVModal({
  existingIds,
  facilities,
  onCancel,
  onImport,
}: {
  existingIds: string[]
  facilities: Pick<Facility, 'id' | 'name'>[]
  onCancel: () => void
  onImport: (rows: Animal[]) => Promise<ImportResult>
}) {
  const [stage, setStage] = useState<'drop' | 'preview' | 'done'>('drop')
  const [parsed, setParsed] = useState<ParseResult | null>(null)
  const [drag, setDrag] = useState(false)
  const [importing, setImporting] = useState(false)
  const [backendErrors, setBackendErrors] = useState<{
    error_count: number
    error_rows: number[]
    errors: ImportValidationError[]
  } | null>(null)
  const [importedRows, setImportedRows] = useState<ImportedRow[] | null>(null)
  const [page, setPage] = useState(1)
  const [onlyErrors, setOnlyErrors] = useState(false)
  const [specsOpen, setSpecsOpen] = useState(false)
  const fileRef = React.useRef<HTMLInputElement>(null)

  const handleImport = async () => {
    if (!parsed || parsed.valid.length === 0) return
    setImporting(true)
    try {
      const result = await onImport(parsed.valid)
      if (result.status === 'VALIDATION_FAILED') {
        setBackendErrors({
          error_count: result.error_count,
          error_rows: result.error_rows,
          errors: result.errors,
        })
      } else {
        // Success: all rows imported without backend errors
        const rows: ImportedRow[] = parsed.valid.map((animal, i) => ({
          animal,
          index: i + 1,
          ok: true,
          errorMsg: '',
        }))
        setImportedRows(rows)
        setPage(1)
        setOnlyErrors(false)
        setStage('done')
      }
    } finally {
      setImporting(false)
    }
  }

  const downloadErrorCSV = () => {
    if (!backendErrors) return
    const rows: string[] = ['Fila,Campo,Razón']
    backendErrors.errors.forEach((e) => {
      Object.entries(e.fields).forEach(([field, msgs]) => {
        rows.push(`${e.row},"${field}","${msgs.join('; ').replace(/"/g, '""')}"`)
      })
    })
    triggerDownload(
      `animales-errores-${new Date().toISOString().slice(0, 10)}.csv`,
      rows.join('\n'),
    )
  }

  const downloadImportedErrorCSV = () => {
    if (!importedRows) return
    const errRows = importedRows.filter((r) => !r.ok)
    const lines = ['Fila,ID,Nombre,Tipo,Razón']
    errRows.forEach(({ animal, index, errorMsg }) => {
      lines.push(
        `${index},${csvEscape(animal.id)},${csvEscape(animal.nombre)},${csvEscape(animal.tipo)},${csvEscape(errorMsg)}`,
      )
    })
    triggerDownload(
      `animales-errores-${new Date().toISOString().slice(0, 10)}.csv`,
      lines.join('\n'),
    )
  }

  const handleImportMore = () => {
    setParsed(null)
    setImportedRows(null)
    setPage(1)
    setOnlyErrors(false)
    setBackendErrors(null)
    setStage('drop')
    if (fileRef.current) fileRef.current.value = ''
  }

  const handleFile = (file: File) => {
    setBackendErrors(null)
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
      const hdr = rows[0].map((h) => h.trim().toLowerCase())
      const idx = (n: string) => hdr.indexOf(n.toLowerCase())
      const cId = idx('id'),
        cNom = idx('nombre'),
        cTip = idx('tipo')
      const cRaz = idx('raza'),
        cNac = idx('nacimiento'),
        cPes = idx('peso')
      const cSal = idx('salud'),
        cUbi = idx('ubicacion'),
        cPriceAdq = idx('precio_adq'),
        cNotas = idx('notas'),
        cSede = idx('sede')
      const errors: string[] = []
      if (cId < 0) errors.push("Falta columna 'ID'.")
      if (cNom < 0) errors.push("Falta columna 'Nombre'.")
      if (cTip < 0) errors.push("Falta columna 'Tipo'.")
      if (cRaz < 0) errors.push("Falta columna 'Raza'.")
      if (cNac < 0) errors.push("Falta columna 'Nacimiento'.")
      if (cPes < 0) errors.push("Falta columna 'Peso'.")
      if (cSal < 0) errors.push("Falta columna 'Salud'.")
      if (cUbi < 0) errors.push("Falta columna 'Ubicacion'.")
      if (cPriceAdq < 0) errors.push("Falta columna 'Precio_adq'.")
      const normalize = (s: string) => s.replace(/_/g, ' ').trim()
      const seen: Set<string> = new Set(existingIds)
      const valid: Animal[] = []
      const invalid: Array<Animal & { _error: string; _line: number }> = []
      rows.slice(1).forEach((r, i) => {
        const id = (r[cId] || '').trim()
        const nombre = (r[cNom] || '').trim()
        const tipo = normalize(r[cTip] || '')
        const salud = normalize(cSal >= 0 ? r[cSal] || '' : '') as Animal['salud']
        const ubicacion = normalize(cUbi >= 0 ? r[cUbi] || '' : '')
        const priceRaw = cPriceAdq >= 0 ? String(r[cPriceAdq] || '').trim() : ''
        const purchase_price = parsePrecioAdqCSV(priceRaw)
        const raza = cRaz >= 0 ? (r[cRaz] || '').trim() : ''
        const nacimiento = cNac >= 0 ? (r[cNac] || '').trim() : ''
        const rawPeso = cPes >= 0 ? String(r[cPes] || '').trim() : ''
        const sedeRaw = cSede >= 0 ? (r[cSede] || '').trim() : ''
        const facilityId = resolveFacilityIdCSV(sedeRaw, facilities)
        const row: Animal = {
          _uuid: '',
          id,
          nombre,
          tipo: tipo as Animal['tipo'],
          raza,
          nacimiento,
          peso: rawPeso !== '' ? Number(rawPeso.replace(/[^\d.-]/g, '')) || 0 : 0,
          salud,
          ubicacion,
          // Left undefined when the CSV has no "Sede" column or the cell is
          // blank: the caller (onImport in the page) fills it with the
          // active facility, same as a manual create.
          facility: sedeRaw ? (facilityId ?? undefined) : undefined,
          purchase_price,
          note: cNotas >= 0 ? (r[cNotas] || '').trim() || null : null,
        }
        const rowErrors: string[] = []
        if (!nombre) rowErrors.push('Columna Nombre: vacío — requerido')
        if (!tipo) rowErrors.push('Columna Tipo: vacío — requerido')
        if (tipo && !TIPOS.includes(tipo))
          rowErrors.push(`Columna Tipo: "${tipo}" no reconocido — esperado: ${TIPOS.join(', ')}`)
        if (!raza) rowErrors.push('Columna Raza: vacío — requerido')
        if (!nacimiento) rowErrors.push('Columna Nacimiento: vacío — requerido')
        if (!rawPeso) rowErrors.push('Columna Peso: vacío — requerido')
        if (!salud) rowErrors.push('Columna Salud: vacío — requerido')
        else if (!SALUDES.includes(salud))
          rowErrors.push(
            `Columna Salud: "${salud}" no reconocido — esperado: ${SALUDES.join(', ')} (o con guiones: En_tratamiento)`,
          )
        if (!ubicacion) rowErrors.push('Columna Ubicacion: vacío — requerido')
        if (priceRaw === '') rowErrors.push('Columna Precio_adq: vacío — requerido')
        else if (purchase_price === null)
          rowErrors.push(`Columna Precio_adq: "${priceRaw}" no es un número válido`)
        if (sedeRaw && facilityId === null)
          rowErrors.push(`Columna Sede: "${sedeRaw}" no coincide con ninguna sede`)
        if (id) {
          if (!ID_RE.test(id)) {
            rowErrors.push(
              `Columna ID: "${id}" formato inválido — debe ser PREFIJO-NNN (ej: BOV-001)`,
            )
          } else {
            const prefix = id.split('-')[0]
            const expectedPrefix = TIPO_PREFIX[tipo]
            if (expectedPrefix && prefix !== expectedPrefix) {
              rowErrors.push(
                `Columna ID: prefijo "${prefix}" no corresponde al tipo "${tipo}" — esperado "${expectedPrefix}"`,
              )
            } else if (seen.has(id)) {
              rowErrors.push(
                `Columna ID: "${id}" duplicado — ya existe en el sistema o se repite en el archivo`,
              )
            }
          }
        }
        if (rowErrors.length > 0) {
          invalid.push({ ...row, _error: rowErrors.join('; '), _line: i + 2 })
        } else {
          if (id) seen.add(id)
          valid.push(row)
        }
      })
      setParsed({ filename: file.name, valid, invalid, errors })
      setPage(1)
      setOnlyErrors(false)
      setStage('preview')
    }
    reader.readAsText(file)
  }

  const template =
    CSV_COLS.join(',') +
    ',Sede' +
    '\nBOV-001,Lola,Bovino,Holstein,2024-03-21,445,Saludable,Establo norte,2500000,Buena producción de leche,' +
    '\nPOR-001,Manchas,Porcino,Duroc,2023-08-10,120,Saludable,Corral 2,800000,,'

  return (
    <div
      className="bg-card rounded-xl shadow-xl w-full max-w-5xl max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden animate-tc-fade-up"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
          Importar animales desde CSV
        </h2>
        <p className="text-sm text-muted-foreground">
          Columnas requeridas: todas excepto Notas y Sede · opcional: Notas, Sede (nombre exacto de
          una sede existente; si se deja vacía se usa la sede activa).{' '}
          <TextAction onClick={() => triggerDownload('plantilla_animales.csv', template)}>
            Descargar plantilla
          </TextAction>
        </p>
      </div>
      <div className="px-6 pt-4 pb-0 shrink-0">
        <div>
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
                        desc: 'Identificador único del animal',
                        ex: 'BOV-001',
                        note: (
                          <span className="text-xs leading-snug">
                            <span className="block">
                              Formato exacto:{' '}
                              <span className="font-mono font-bold">PREFIJO-NNN</span> (3 dígitos).
                              Dejar en blanco = sistema lo genera automáticamente.
                            </span>
                            <span className="block mt-0.5">
                              Prefijos por tipo: <span className="font-mono">BOV</span>·Bovino ·{' '}
                              <span className="font-mono">POR</span>·Porcino ·{' '}
                              <span className="font-mono">OVI</span>·Ovino ·{' '}
                              <span className="font-mono">CAP</span>·Caprino ·{' '}
                              <span className="font-mono">EQU</span>·Equino ·{' '}
                              <span className="font-mono">AVI</span>·Avícola ·{' '}
                              <span className="font-mono">OTR</span>·Otro
                            </span>
                            <span className="block mt-0.5">
                              El prefijo debe coincidir con la columna Tipo. Único e irrepetible en
                              el sistema.
                            </span>
                          </span>
                        ),
                      },
                      {
                        col: 'Nombre',
                        kind: 'free' as const,
                        desc: 'Nombre del animal',
                        ex: 'Lola',
                        note: null,
                      },
                      {
                        col: 'Tipo',
                        kind: 'exact' as const,
                        desc: 'Categoría del animal',
                        ex: TIPOS[0],
                        note: `Exactamente uno de: ${TIPOS.join(', ')}`,
                      },
                      {
                        col: 'Raza',
                        kind: 'free' as const,
                        desc: 'Raza o cruza',
                        ex: 'Holstein',
                        note: (
                          <span className="text-xs leading-snug">
                            {Object.entries(RAZAS_BY_TIPO)
                              .filter(([, rs]) => rs.length > 0)
                              .map(([tipo, rs]) => (
                                <span key={tipo} className="block">
                                  <strong>{tipo}:</strong> {rs.join(', ')}
                                </span>
                              ))}
                          </span>
                        ),
                      },
                      {
                        col: 'Nacimiento',
                        kind: 'exact' as const,
                        desc: 'Fecha de nacimiento',
                        ex: '2024-03-21',
                        note: 'Solo YYYY-MM-DD — no DD/MM/YYYY ni otro formato',
                      },
                      {
                        col: 'Peso',
                        kind: 'exact' as const,
                        desc: 'Peso en kilogramos',
                        ex: '445.50',
                        note: 'Solo números — punto para decimales, sin unidades ni texto',
                      },
                      {
                        col: 'Salud',
                        kind: 'exact' as const,
                        desc: 'Estado de salud actual',
                        ex: 'Saludable',
                        note: `Exactamente uno de: ${SALUDES.join(', ')} — guión bajo aceptado: En_tratamiento`,
                      },
                      {
                        col: 'Ubicacion',
                        kind: 'free' as const,
                        desc: 'Lugar donde está el animal',
                        ex: 'Establo norte',
                        note: null,
                      },
                      {
                        col: 'Precio_adq',
                        kind: 'exact' as const,
                        desc: 'Precio de adquisición en pesos COP',
                        ex: '5000000',
                        note: 'Número entero — sin puntos, comas, decimales ni $',
                      },
                      {
                        col: 'Notas',
                        kind: 'free' as const,
                        desc: 'Observaciones sobre el animal',
                        ex: 'Buena producción de leche',
                        note: null,
                      },
                      {
                        col: 'Sede',
                        kind: 'free' as const,
                        desc: 'Sede a la que pertenece el animal',
                        ex: 'Establo norte',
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
                            <span className="text-muted-foreground/50 italic">
                              Sin restricciones
                            </span>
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
            {/* ── Backend validation errors ────────────────────────────── */}
            {backendErrors ? (
              <>
                <div className="bg-destructive-50 border border-destructive-200 rounded-md px-3.5 py-3 mb-3.5">
                  <p className="text-sm font-semibold text-destructive-700 mb-0.5">
                    <span className="inline-flex items-center gap-1.5">
                      <Icon name="circle-x" size={14} />
                      El archivo contiene {backendErrors.error_count}{' '}
                      {backendErrors.error_count === 1 ? 'error' : 'errores'}
                    </span>
                  </p>
                  <p className="text-xs text-destructive-600">
                    Filas afectadas:{' '}
                    <span className="font-mono">{backendErrors.error_rows.join(', ')}</span>
                  </p>
                </div>
                <p className="text-xs font-semibold text-foreground mb-2">Errores encontrados:</p>
                <div className="border border-border rounded-md overflow-hidden overflow-x-auto max-h-64">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-muted border-b border-border">
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">
                          Fila
                        </th>
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">
                          Campo
                        </th>
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold">
                          Razón del error
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {backendErrors.errors.flatMap((e, ei) =>
                        Object.entries(e.fields).map(([field, msgs]) => (
                          <tr
                            key={`${ei}-${field}`}
                            className="border-b border-border last:border-0 bg-destructive-50"
                          >
                            <td className="px-2.5 py-1.5 tabular-nums text-destructive-700 font-semibold">
                              {e.row}
                            </td>
                            <td className="px-2.5 py-1.5 font-mono text-destructive-700">
                              {field}
                            </td>
                            <td className="px-2.5 py-1.5 text-destructive-900">
                              {msgs.join('; ')}
                            </td>
                          </tr>
                        )),
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <>
                {/* ── Client-side parse summary ─────────────────────────── */}
                <div className="bg-accent-50 border border-accent-100 rounded-md px-3.5 py-3 text-xs text-accent-700 mb-3.5">
                  Archivo: <strong className="text-accent-600">{parsed.filename}</strong> ·{' '}
                  <strong className="text-accent-600">{parsed.valid.length}</strong> filas listas ·{' '}
                  <strong className="text-accent-600">{parsed.invalid.length}</strong> con errores
                  {parsed.errors.map((err, i) => (
                    <div key={i} className="mt-1 text-destructive-900 flex items-center gap-1">
                      <Icon name="alert-triangle" size={12} />
                      {err}
                    </div>
                  ))}
                </div>
                {parsed.invalid.length > 0 && (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground mb-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={onlyErrors}
                      onChange={(e) => {
                        setOnlyErrors(e.target.checked)
                        setPage(1)
                      }}
                      className="accent-destructive"
                    />
                    Solo errores ({parsed.invalid.length})
                  </label>
                )}
                {(() => {
                  const allRows = [
                    ...parsed.valid.map((r) => ({ ...r, _ok: true, _error: '', _line: 0 })),
                    ...parsed.invalid.map((r) => ({ ...r, _ok: false })),
                  ]
                  const filtered = onlyErrors ? allRows.filter((r) => !r._ok) : allRows
                  const totalPages = Math.max(1, Math.ceil(filtered.length / IMPORT_PAGE_SIZE))
                  const pageRows = filtered.slice(
                    (page - 1) * IMPORT_PAGE_SIZE,
                    page * IMPORT_PAGE_SIZE,
                  )
                  return (
                    <>
                      <div className="border border-border rounded-md overflow-hidden overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr className="bg-muted border-b border-border">
                              <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">
                                #
                              </th>
                              <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">
                                Estado
                              </th>
                              {CSV_COLS.map((h) => (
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
                            {pageRows.map((r, i) => (
                              <tr
                                key={r._line || i}
                                className={cn(
                                  'border-b border-border last:border-0',
                                  !r._ok && 'bg-destructive-100 text-destructive-900',
                                )}
                              >
                                <td className="px-2.5 py-1.5 tabular-nums text-muted-foreground">
                                  {r._line || (page - 1) * IMPORT_PAGE_SIZE + i + 2}
                                </td>
                                <td className="px-2.5 py-1.5 max-w-xs">
                                  {r._ok ? (
                                    <span className="inline-flex items-center gap-1 text-green-700 font-semibold whitespace-nowrap">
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
                                <td className="px-2.5 py-1.5">{r.tipo}</td>
                                <td className="px-2.5 py-1.5">{r.raza}</td>
                                <td className="px-2.5 py-1.5">{r.nacimiento}</td>
                                <td className="px-2.5 py-1.5">{r.peso}</td>
                                <td className="px-2.5 py-1.5">{r.salud}</td>
                                <td className="px-2.5 py-1.5">{r.ubicacion}</td>
                                <td className="px-2.5 py-1.5 tabular-nums">
                                  {r.purchase_price ?? '—'}
                                </td>
                                <td className="px-2.5 py-1.5 break-words">{r.note || '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
                        <p className="text-xs text-muted-foreground">
                          Página {page} de {totalPages} ({filtered.length}{' '}
                          {filtered.length === 1 ? 'fila' : 'filas'})
                        </p>
                        {totalPages > 1 && (
                          <div className="flex flex-wrap gap-1">
                            {getPageTabs(page, totalPages).map((tab, i) =>
                              tab === '...' ? (
                                <span
                                  key={`el-${i}`}
                                  className="px-1 py-1 text-xs text-muted-foreground"
                                >
                                  …
                                </span>
                              ) : (
                                <button
                                  key={tab}
                                  onClick={() => setPage(tab as number)}
                                  className={cn(
                                    'px-2.5 py-1 text-xs rounded font-medium transition-colors duration-[120ms]',
                                    tab === page
                                      ? 'bg-primary text-primary-foreground'
                                      : 'bg-muted text-muted-foreground hover:bg-muted-foreground/20 border border-border',
                                  )}
                                >
                                  {tab}
                                </button>
                              ),
                            )}
                          </div>
                        )}
                      </div>
                    </>
                  )
                })()}
              </>
            )}
          </>
        )}

        {stage === 'done' &&
          importedRows &&
          (() => {
            const filtered = onlyErrors ? importedRows.filter((r) => !r.ok) : importedRows
            const totalPages = Math.max(1, Math.ceil(filtered.length / IMPORT_PAGE_SIZE))
            const pageRows = filtered.slice((page - 1) * IMPORT_PAGE_SIZE, page * IMPORT_PAGE_SIZE)
            const okCount = importedRows.filter((r) => r.ok).length
            const errCount = importedRows.length - okCount
            return (
              <>
                {errCount === 0 ? (
                  <div className="bg-green-50 border border-green-200 rounded-md px-3.5 py-3 mb-3.5">
                    <p className="text-sm font-semibold text-green-700">
                      <span className="inline-flex items-center gap-1.5">
                        <Icon name="check-circle" size={14} />
                        {okCount} {okCount === 1 ? 'fila importada' : 'filas importadas'}
                      </span>
                    </p>
                  </div>
                ) : (
                  <div className="bg-yellow-50 border border-yellow-200 rounded-md px-3.5 py-3 mb-3.5">
                    <p className="text-sm font-semibold text-yellow-700">
                      <span className="inline-flex items-center gap-1.5">
                        <Icon name="alert-triangle" size={14} />
                        {okCount} importadas · {errCount} con error
                      </span>
                    </p>
                  </div>
                )}
                {errCount > 0 && (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground mb-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={onlyErrors}
                      onChange={(e) => {
                        setOnlyErrors(e.target.checked)
                        setPage(1)
                      }}
                      className="accent-destructive"
                    />
                    Solo errores ({errCount})
                  </label>
                )}
                <div className="border border-border rounded-md overflow-hidden overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-muted border-b border-border">
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">
                          #
                        </th>
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">
                          ID
                        </th>
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">
                          Nombre
                        </th>
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">
                          Tipo
                        </th>
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">
                          Salud
                        </th>
                        <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">
                          Estado
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map(({ animal, index, ok, errorMsg }) => (
                        <tr
                          key={index}
                          className={cn(
                            'border-b border-border last:border-0',
                            !ok && 'bg-destructive-50',
                          )}
                        >
                          <td className="px-2.5 py-1.5 tabular-nums text-muted-foreground">
                            {index}
                          </td>
                          <td className="px-2.5 py-1.5 font-mono">{animal.id}</td>
                          <td className="px-2.5 py-1.5">{animal.nombre}</td>
                          <td className="px-2.5 py-1.5">{animal.tipo}</td>
                          <td className="px-2.5 py-1.5">{animal.salud}</td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap">
                            {ok ? (
                              <span className="inline-flex items-center gap-1 text-green-700 font-semibold">
                                <Icon name="check-circle" size={12} />
                                Importado
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 text-destructive-700 font-semibold"
                                title={errorMsg}
                              >
                                <Icon name="circle-x" size={12} />
                                Error
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
                  <p className="text-xs text-muted-foreground">
                    Página {page} de {totalPages} ({filtered.length}{' '}
                    {filtered.length === 1 ? 'fila' : 'filas'})
                  </p>
                  {totalPages > 1 && (
                    <div className="flex flex-wrap gap-1">
                      {getPageTabs(page, totalPages).map((tab, i) =>
                        tab === '...' ? (
                          <span key={`el-${i}`} className="px-1 py-1 text-xs text-muted-foreground">
                            …
                          </span>
                        ) : (
                          <button
                            key={tab}
                            onClick={() => setPage(tab as number)}
                            className={cn(
                              'px-2.5 py-1 text-xs rounded font-medium transition-colors duration-[120ms]',
                              tab === page
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-muted text-muted-foreground hover:bg-muted-foreground/20 border border-border',
                            )}
                          >
                            {tab}
                          </button>
                        ),
                      )}
                    </div>
                  )}
                </div>
              </>
            )
          })()}
      </div>

      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        {stage === 'done' && importedRows && importedRows.some((r) => !r.ok) && (
          <Button
            variant="secondary"
            iconLeft={<Icon name="download" size={14} />}
            onClick={downloadImportedErrorCSV}
          >
            Descargar CSV de errores
          </Button>
        )}
        {backendErrors && (
          <Button
            variant="secondary"
            iconLeft={<Icon name="download" size={14} />}
            onClick={downloadErrorCSV}
          >
            Descargar CSV de errores
          </Button>
        )}
        {stage === 'done' && (
          <Button
            variant="secondary"
            iconLeft={<Icon name="upload" size={14} />}
            onClick={handleImportMore}
          >
            Importar más
          </Button>
        )}
        <Button variant="secondary" onClick={stage === 'done' ? onCancel : onCancel}>
          {backendErrors ? 'Cerrar' : stage === 'done' ? 'Cerrar' : 'Cancelar'}
        </Button>
        {stage === 'preview' && parsed && parsed.valid.length > 0 && (
          <Button
            variant="primary"
            disabled={!!backendErrors || importing}
            title={backendErrors ? 'Corrige los errores para continuar' : undefined}
            onClick={handleImport}
          >
            {importing
              ? 'Importando…'
              : `Importar ${parsed.valid.length} ${parsed.valid.length === 1 ? 'fila' : 'filas'}`}
          </Button>
        )}
      </div>
    </div>
  )
}

// ── AnimalCard — mobile view ───────────────────────────────────────────────
function AnimalCard({
  r,
  onEdit,
  onDelete,
  onDetail,
  canWrite,
  canDelete,
}: {
  r: Animal
  onEdit: () => void
  onDelete: () => void
  onDetail: () => void
  canWrite?: boolean
  canDelete?: boolean
}) {
  const hasActions = canWrite || canDelete
  return (
    <div className="bg-card border border-border rounded-lg p-4">
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onDetail}
            className="font-semibold text-foreground hover:text-primary hover:underline underline-offset-2 truncate cursor-pointer transition-colors duration-[120ms] text-left block w-full"
          >
            {r.nombre}
          </button>
          <p className="text-xs text-muted-foreground">
            {r.tipo}
            {r.raza ? ` · ${r.raza}` : ''}
          </p>
        </div>
        <HealthBadge value={r.salud} />
      </div>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground mt-1.5">
        <span className="font-mono">{r.id}</span>
        <span>·</span>
        <span>{r.ubicacion}</span>
        {r.nacimiento && (
          <>
            <span>·</span>
            <span>{fmtDate(r.nacimiento)}</span>
          </>
        )}
        <span>·</span>
        <span>{r.peso} kg</span>
        {r.purchase_price != null && (
          <>
            <span>·</span>
            <span>Adq: {fmtCOP(r.purchase_price)}</span>
          </>
        )}
      </div>
      {hasActions && (
        <div className="flex gap-2 mt-3 pt-3 border-t border-border">
          {canWrite && (
            <button
              onClick={onEdit}
              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-foreground bg-muted rounded-md hover:bg-border transition-colors duration-[120ms] cursor-pointer"
            >
              <Icon name="pencil" size={13} />
              Editar
            </button>
          )}
          {canDelete && (
            <button
              onClick={onDelete}
              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-destructive bg-destructive-100 rounded-md hover:bg-destructive-200 transition-colors duration-[120ms] cursor-pointer"
            >
              <Icon name="trash-2" size={13} />
              Eliminar
            </button>
          )}
        </div>
      )}
    </div>
  )
}

const fmtCOP = (v?: number | null) => (v != null ? `$${Number(v).toLocaleString('es-CO')}` : '—')

const EXCLUDE_DEAD_SALUD = ['Saludable', 'En tratamiento', 'Enfermo', 'Cuarentena'] as const

// ── AnimalesContent ────────────────────────────────────────────────────────
function AnimalesContent() {
  const { canWrite, canDelete, canExport, exportBlockedBy, canImport } = useRole()
  const { csvImport: canImportCsv, csvExport: canExportCsv } = useModuleAccess()
  const { facilityId, facilities } = useActiveFacility()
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
    animals: data,
    total,
    loading,
    error: fetchError,
    load,
    create,
    update,
    remove,
    refetch,
    bulkDelete: bulkDeleteAnimalesHook,
  } = useAnimales()
  const [searchParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [colFilters, setCols] = useState<Record<string, ColFilterVal>>({})
  const [openFilter, setOpenFilt] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [newMonthFilter, setNewMonthFilter] = useState(false)
  const [metaAnimals, setMetaAnimals] = useState<Animal[]>([])
  const [modal, setModal] = useState<ModalState | null>(null)
  const [refreshTrigger, setRefreshTrigger] = useState(0)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [noteModal, setNoteModal] = useState<{
    _uuid: string
    id: string
    nombre: string
    currentNote: string
  } | null>(null)
  const [editNoteText, setEditNoteText] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [noteError, setNoteError] = useState<string | null>(null)
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const headerCheckRef = useRef<HTMLInputElement>(null)
  const ubicaciones = useMemo(
    () => [...new Set(metaAnimals.map((r) => r.ubicacion).filter(Boolean))].sort(),
    [metaAnimals],
  )
  const razas = useMemo(
    () => [...new Set(metaAnimals.map((r) => r.raza).filter(Boolean))].sort(),
    [metaAnimals],
  )
  const facilityNameById = useMemo(
    () => new Map(facilities.map((f) => [f.id, f.name])),
    [facilities],
  )
  const [toast, setToast] = useState<{
    text: string
    kind: 'ok' | 'error'
  } | null>(null)

  useEffect(() => {
    const excludeDead = searchParams.get('exclude_dead') === 'true'
    const newMonth = searchParams.get('new_month') === 'true'
    setCols((prev) => {
      const next = { ...prev }
      if (excludeDead) {
        next.salud = [...EXCLUDE_DEAD_SALUD]
      } else if (
        Array.isArray(prev.salud) &&
        EXCLUDE_DEAD_SALUD.every((v) => (prev.salud as string[]).includes(v)) &&
        (prev.salud as string[]).length === EXCLUDE_DEAD_SALUD.length
      ) {
        delete next.salud
      }
      return next
    })
    setNewMonthFilter(newMonth)
  }, [searchParams])

  useEffect(() => {
    setPage(1)
  }, [query, colFilters, newMonthFilter])

  useEffect(() => {
    const qs = buildQueryString(query, colFilters, sortKey, sortDir, newMonthFilter)
    const t = setTimeout(() => load(qs), 300)
    return () => clearTimeout(t)
  }, [query, colFilters, sortKey, sortDir, newMonthFilter, load])

  // Metadata fetch: all animals for summary cards + dropdown options
  useEffect(() => {
    fetchAllPages<BackendAnimal>(withFacility('/api/v1/animals/?page_size=500', facilityId))
      .then((all) => setMetaAnimals(all.map(fromBackend)))
      .catch(() => setMetaAnimals([]))
  }, [refreshTrigger, facilityId])

  const showToast = (text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ text, kind })
    setTimeout(() => setToast(null), 3000)
  }

  const setColFilter = (col: string, val: ColFilterVal) => setCols((f) => ({ ...f, [col]: val }))
  const hasActiveFilter =
    query.trim() !== '' ||
    newMonthFilter ||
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
    setNewMonthFilter(false)
    setSortKey(null)
    setSortDir('asc')
  }

  const onSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  const filterSummary = useMemo(() => {
    const parts: string[] = []
    if (query) parts.push(`"${query}"`)
    const fmtRange = (rf: RangeFilter, unit = '') =>
      rf.min && rf.max
        ? `${rf.min} – ${rf.max}${unit}`
        : rf.min
          ? `desde ${rf.min}${unit}`
          : `hasta ${rf.max}${unit}`
    for (const [col, val] of Object.entries(colFilters)) {
      if (!val || (Array.isArray(val) && !val.length)) continue
      if (col === 'tipo') parts.push(`Tipo: ${(val as string[]).join(', ')}`)
      else if (col === 'salud') parts.push(`Salud: ${(val as string[]).join(', ')}`)
      else if (col === 'ubicacion') parts.push(`Ubicación: ${(val as string[]).join(', ')}`)
      else if (col === 'raza') parts.push(`Raza: ${(val as string[]).join(', ')}`)
      else if (col === 'id') parts.push(`ID: "${val}"`)
      else if (col === 'nombre') parts.push(`Nombre: "${val}"`)
      else if (col === 'peso') {
        const rf = val as RangeFilter
        if (rf.min || rf.max) parts.push(`Peso: ${fmtRange(rf, ' kg')}`)
      } else if (col === 'purchase_price') {
        const rf = val as RangeFilter
        if (rf.min || rf.max) parts.push(`Precio adq.: ${fmtRange(rf)}`)
      } else if (col === 'nacimiento') {
        const rf = val as RangeFilter
        if (rf.min || rf.max) parts.push(`Nacimiento: ${fmtRange(rf)}`)
      }
    }
    return parts
  }, [query, colFilters])

  const thProps = {
    sortKey,
    sortDir,
    onSort,
    onFilterChange: setColFilter,
    openFilter,
    setOpenFilter: setOpenFilt,
  }

  const displayData = data.slice((page - 1) * pageSize, page * pageSize)

  const allPageUuids = displayData.map((r) => r._uuid)
  const allSelectedOnPage =
    allPageUuids.length > 0 && allPageUuids.every((uuid) => selectedIds.has(uuid))
  const someSelectedOnPage = allPageUuids.some((uuid) => selectedIds.has(uuid))
  const headerIndeterminate = someSelectedOnPage && !allSelectedOnPage

  useEffect(() => {
    if (headerCheckRef.current) headerCheckRef.current.indeterminate = headerIndeterminate
  }, [headerIndeterminate])

  const toggleSelectAll = () => {
    if (selectedIds.size > 0) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(displayData.map((r) => r._uuid)))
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
      const result = await bulkDeleteAnimalesHook(ids)
      setSelectedIds(new Set())
      setModal(null)
      setRefreshTrigger((n) => n + 1)
      // Online, the server's own count and message (queued offline, there is
      // none yet: fall back to what was requested).
      showToast(
        result?.message ??
          `${ids.length} ${ids.length === 1 ? 'animal eliminado' : 'animales eliminados'}`,
      )
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Error al eliminar', 'error')
      // A 403 does not change by asking again (the token says admin, the
      // server says otherwise): close the confirmation and drop the selection
      // instead of leaving a button that can only fail the same way. Any other
      // failure keeps both, so it can be retried.
      if (e instanceof ApiError && e.status === 403) {
        setSelectedIds(new Set())
        setModal(null)
      }
    } finally {
      setBulkDeleting(false)
    }
  }

  const openNoteEditor = (r: Animal) => {
    setNoteModal({ _uuid: r._uuid, id: r.id, nombre: r.nombre, currentNote: r.note ?? '' })
    setEditNoteText(r.note ?? '')
    setNoteError(null)
  }

  const saveNote = async () => {
    if (!noteModal) return
    setSavingNote(true)
    setNoteError(null)
    try {
      await patchAnimalNote(noteModal._uuid, editNoteText)
      refetch()
      setNoteModal(null)
      showToast('Nota guardada')
    } catch (e) {
      setNoteError(e instanceof Error ? e.message : 'Error al guardar')
    } finally {
      setSavingNote(false)
    }
  }

  if (loading)
    return (
      <div className="p-4 lg:p-6 space-y-4 lg:space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Animales</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Registro y seguimiento del ganado de tu finca.
          </p>
        </div>
        <AnimalsSummaryCards animalsLoading refreshTrigger={refreshTrigger} animals={[]} />
      </div>
    )
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  return (
    <div className="p-4 lg:p-6 space-y-4 lg:space-y-6">
      {/* Filter popover backdrop */}
      {openFilter && <div className="fixed inset-0 z-30" onClick={() => setOpenFilt(null)} />}

      {/* ── Page header ─────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Animales</h1>
            {selectedIds.size > 0 && (
              <span className="bg-blue-100 text-blue-700 rounded-full px-2.5 py-1 text-xs font-semibold">
                {selectedIds.size} {selectedIds.size === 1 ? 'seleccionado' : 'seleccionados'}
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            Registro y seguimiento del ganado de tu finca.
          </p>
        </div>
        <ScopeBadge />
      </div>

      {/* ── Summary cards ───────────────────────────────────────────────── */}
      <AnimalsSummaryCards
        totalAnimals={total}
        animalsLoading={loading}
        refreshTrigger={refreshTrigger}
        filterQuery={buildQueryString(query, colFilters, null, 'asc', newMonthFilter)}
        animals={data}
      />

      {/* ── Sticky search + table ──────────────────────────────────────── */}
      <div className="flex flex-col gap-4">
        {/* ── Search + actions ────────────────────────────────────────────── */}
        <div className="flex flex-col gap-2 min-[900px]:flex-row min-[900px]:items-center min-[900px]:justify-between w-full">
          <div className="flex-1 min-w-0 min-[900px]:min-w-[240px] min-[900px]:max-w-[600px]">
            <Input
              iconLeft={<Icon name="search" size={16} />}
              placeholder="Buscar nombre, ID o raza…"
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
                  Eliminar {selectedIds.size} {selectedIds.size === 1 ? 'animal' : 'animales'}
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
                disabled={total === 0 || exportBusy}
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
                        `animales_${new Date().toISOString().slice(0, 10)}.csv`,
                        toCSV(data),
                      )
                      showToast(`Exportadas ${data.length} filas a CSV`)
                      logCsvActivity('exportacion', 'animales', data.length)
                    } finally {
                      setExportBusy(false)
                    }
                  }
                  // Same request/check/consume flow for every role, admin
                  // included: building the CSV straight from Dexie here
                  // without it meant an admin's export never touched the
                  // backend at all (audit 2.13).
                  setExportBusy(true)
                  const { approved, id } = await checkExportApproval('animales')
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
                <span className="hidden sm:inline">Nuevo animal</span>
              </Button>
            )}
          </div>
        </div>
        {/* ── Mobile filters (< lg) ───────────────────────────────────────── */}
        <div className="lg:hidden space-y-2">
          <div className="flex flex-wrap gap-1.5 items-center">
            <span className="text-xs text-primary font-bold mr-0.5">Tipo:</span>
            {TIPOS.map((t) => {
              const active = (colFilters.tipo as string[] | undefined)?.includes(t) ?? false
              return (
                <button
                  key={t}
                  onClick={() => {
                    const cur = (colFilters.tipo as string[]) ?? []
                    setColFilter('tipo', active ? cur.filter((x) => x !== t) : [...cur, t])
                  }}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-xs font-medium border transition-colors duration-[120ms]',
                    active
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-muted text-muted-foreground border-border hover:border-primary/50',
                  )}
                >
                  {t}
                </button>
              )
            })}
          </div>
          <div className="flex flex-wrap gap-1.5 items-center">
            <span className="text-xs text-primary font-bold mr-0.5">Salud:</span>
            {SALUDES.map((s) => {
              const active = (colFilters.salud as string[] | undefined)?.includes(s) ?? false
              return (
                <button
                  key={s}
                  onClick={() => {
                    const cur = (colFilters.salud as string[]) ?? []
                    setColFilter('salud', active ? cur.filter((x) => x !== s) : [...cur, s])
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
              <span className="text-xs text-primary font-bold mr-0.5">Ordenar por nombre:</span>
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
              <span className="text-xs text-primary font-bold mr-0.5">Peso:</span>
              <button
                onClick={() => {
                  if (sortKey === 'peso' && sortDir === 'desc') {
                    setSortKey(null)
                    setSortDir('asc')
                  } else onSort('peso')
                }}
                className={cn(
                  'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors duration-[120ms]',
                  sortKey === 'peso'
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-muted text-muted-foreground border-border hover:border-primary/50',
                )}
              >
                <Icon name="arrow-up-down" size={12} />
                {sortKey === 'peso'
                  ? sortDir === 'asc'
                    ? 'Menor → Mayor'
                    : 'Mayor → Menor'
                  : 'Sin orden'}
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-primary font-bold mr-0.5">Fecha:</span>
              <button
                onClick={() => {
                  if (sortKey === 'nacimiento' && sortDir === 'desc') {
                    setSortKey(null)
                    setSortDir('asc')
                  } else onSort('nacimiento')
                }}
                className={cn(
                  'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors duration-[120ms]',
                  sortKey === 'nacimiento'
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-muted text-muted-foreground border-border hover:border-primary/50',
                )}
              >
                <Icon name="calendar" size={12} />
                {sortKey === 'nacimiento'
                  ? sortDir === 'asc'
                    ? 'Ant. → Rec.'
                    : 'Rec. → Ant.'
                  : 'Sin orden'}
              </button>
            </div>
          </div>
        </div>

        {/* ── Mobile card list (< lg) ──────────────────────────────────────── */}
        <div className="lg:hidden space-y-3">
          {data.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground flex flex-col items-center gap-1.5">
              {total === 0 && !hasActiveFilter ? (
                <>
                  <p className="text-base font-semibold text-foreground">
                    Sin animales registrados
                  </p>
                  <p>Agrega tu primer animal para comenzar.</p>
                  {canWrite && (
                    <Button
                      variant="primary"
                      size="md"
                      iconLeft={<Icon name="plus" size={15} />}
                      className="mt-2"
                      onClick={() => guard(() => setModal({ kind: 'new' }))}
                    >
                      Nuevo animal
                    </Button>
                  )}
                </>
              ) : (
                <>
                  <p className="text-base font-semibold text-foreground">Sin resultados</p>
                  {filterSummary.length > 0 && (
                    <p className="text-xs max-w-[260px]">{filterSummary.join(' · ')}</p>
                  )}
                  <Button variant="ghost" size="sm" className="mt-1" onClick={clearAll}>
                    Limpiar filtros
                  </Button>
                </>
              )}
            </div>
          ) : (
            <>
              {displayData.map((r) => (
                <AnimalCard
                  key={r.id}
                  r={r}
                  onEdit={() => guard(() => setModal({ kind: 'edit', row: r }))}
                  onDelete={() => guard(() => setModal({ kind: 'delete', row: r }))}
                  onDetail={() => setModal({ kind: 'detail', row: r })}
                  canWrite={canWrite}
                  canDelete={canDelete}
                />
              ))}
              <Pagination
                total={total}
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

        {/* ── Desktop table (lg+) ─────────────────────────────────────────── */}
        <div className="hidden lg:block bg-card border border-border rounded-lg shadow-xs overflow-hidden">
          {data.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-2 p-8 text-center text-sm text-muted-foreground">
              {total === 0 && !hasActiveFilter ? (
                <>
                  <Icon name="rabbit" size={36} className="text-muted-foreground/40 mb-1" />
                  <p className="text-base font-semibold text-foreground">
                    Sin animales registrados
                  </p>
                  <p>Agrega tu primer animal para comenzar.</p>
                  {canWrite && (
                    <Button
                      variant="primary"
                      size="md"
                      iconLeft={<Icon name="plus" size={15} />}
                      className="mt-2"
                      onClick={() => guard(() => setModal({ kind: 'new' }))}
                    >
                      Nuevo animal
                    </Button>
                  )}
                </>
              ) : (
                <>
                  <Icon name="search-x" size={36} className="text-muted-foreground/40 mb-1" />
                  <p className="text-base font-semibold text-foreground">Sin resultados</p>
                  {filterSummary.length > 0 && (
                    <p className="text-xs max-w-sm leading-relaxed">{filterSummary.join(' · ')}</p>
                  )}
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
                      col="tipo"
                      label="Tipo"
                      {...thProps}
                      filterKind="multi"
                      filterOpts={TIPOS}
                      filterValue={colFilters['tipo'] ?? null}
                    />
                    <ThSortable
                      col="raza"
                      label="Raza"
                      {...thProps}
                      filterKind="multi"
                      filterOpts={razas}
                      filterValue={colFilters['raza'] ?? null}
                    />
                    <ThSortable
                      col="nacimiento"
                      label="Nacimiento"
                      {...thProps}
                      filterKind="daterange"
                      filterValue={colFilters['nacimiento'] ?? null}
                      className="hidden lg:table-cell"
                    />
                    <ThSortable
                      col="peso"
                      label="Peso"
                      {...thProps}
                      filterKind="range"
                      filterValue={colFilters['peso'] ?? null}
                      numeric
                      className="hidden lg:table-cell"
                    />
                    <ThSortable
                      col="purchase_price"
                      label="Precio adq."
                      {...thProps}
                      filterKind="range"
                      filterValue={colFilters['purchase_price'] ?? null}
                      numeric
                      className="hidden lg:table-cell"
                    />
                    <ThSortable
                      col="salud"
                      label="Salud"
                      {...thProps}
                      filterKind="multi"
                      filterOpts={SALUDES}
                      filterValue={colFilters['salud'] ?? null}
                    />
                    <ThSortable
                      col="ubicacion"
                      label="Ubicación"
                      {...thProps}
                      filterKind="multi"
                      filterOpts={ubicaciones}
                      filterValue={colFilters['ubicacion'] ?? null}
                      className="hidden lg:table-cell"
                    />
                    <th className="hidden lg:table-cell bg-muted border-b border-border px-4 py-3.5 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">
                      Sede
                    </th>
                    <th className="bg-muted border-b border-border px-4 py-3.5 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">
                      Notas
                    </th>
                    {hasActions && (
                      <th className="bg-muted border-b border-border text-right px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                        Acciones
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {displayData.map((r) => (
                    <tr
                      key={r.id}
                      className={cn(
                        'border-b border-border last:border-0 hover:bg-muted/50 transition-colors duration-[120ms]',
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
                      <td className="px-4 py-4 font-mono text-[12.5px] text-muted-foreground whitespace-nowrap">
                        {r.id}
                      </td>
                      <td className="px-4 py-4 font-semibold text-foreground">
                        <span className="flex items-center gap-0">
                          <button
                            type="button"
                            onClick={() => setModal({ kind: 'detail', row: r })}
                            className="hover:text-primary hover:underline underline-offset-2 cursor-pointer transition-colors duration-[120ms] text-left"
                          >
                            {r.nombre}
                          </button>
                          <DirtyIndicator isDirty={r._dirty} />
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="text-sm text-foreground capitalize">{r.tipo}</span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="text-sm text-muted-foreground">{r.raza || '—'}</span>
                      </td>
                      <td className="hidden lg:table-cell px-4 py-4 text-sm whitespace-nowrap">
                        {fmtDate(r.nacimiento)}
                      </td>
                      <td className="hidden lg:table-cell px-4 py-4 text-sm text-right tabular-nums whitespace-nowrap">
                        {r.peso} kg
                      </td>
                      <td className="hidden lg:table-cell px-4 py-4 text-sm text-right tabular-nums text-muted-foreground whitespace-nowrap">
                        {fmtCOP(r.purchase_price)}
                      </td>
                      <td className="px-4 py-4">
                        <HealthBadge value={r.salud} />
                      </td>
                      <td className="hidden lg:table-cell px-4 py-4 text-sm">{r.ubicacion}</td>
                      <td className="hidden lg:table-cell px-4 py-4 text-sm text-muted-foreground">
                        {r.facility ? (facilityNameById.get(r.facility) ?? '—') : '—'}
                      </td>
                      <td className="px-4 py-3.5 max-w-[200px]">
                        <ExpandableNote
                          note={r.note ?? null}
                          onEdit={() => openNoteEditor(r)}
                          canWrite={canWrite}
                        />
                      </td>
                      {hasActions && (
                        <td className="px-4 py-4 text-right whitespace-nowrap">
                          {canWrite && (
                            <button
                              title={isBlocked ? 'Compra un plan para continuar' : 'Editar'}
                              onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                              className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer"
                            >
                              <Icon name="pencil" size={15} />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              title={isBlocked ? 'Compra un plan para continuar' : 'Eliminar'}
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

          {/* Table footer */}
          {total > 0 && (
            <Pagination
              total={total}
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

      {/* ── Modals ──────────────────────────────────────────────────────── */}
      {modal &&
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
                    // Rows with no facility of their own (no "Sede" column, or
                    // a blank cell) are born into the facility on screen, same
                    // as a manual create in useAnimales.create.
                    const stamped = facilityId
                      ? rows.map((r) => ({ ...r, facility: r.facility ?? facilityId }))
                      : rows
                    const result = await importAnimales(stamped)
                    if (result.status === 'VALIDATION_FAILED') return result
                    setModal(null)
                    refetch()
                    setRefreshTrigger((n) => n + 1)
                    showToast(
                      `${result.created} ${result.created === 1 ? 'animal importado' : 'animales importados'}`,
                    )
                    logCsvActivity('importacion', 'animales', result.created)
                    return result
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : 'Error al importar', 'error')
                    return { status: 'OK' as const, created: 0, message: '' }
                  }
                }}
              />
            )}

            {modal.kind !== 'import' && (
              <div
                className="bg-card rounded-xl shadow-xl w-full max-w-[560px] max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden animate-tc-fade-up"
                onClick={(e) => e.stopPropagation()}
              >
                {(modal.kind === 'new' || modal.kind === 'edit') && (
                  <AnimalForm
                    title={modal.kind === 'new' ? 'Nuevo animal' : `Editar ${modal.row.nombre}`}
                    sub={
                      modal.kind === 'new'
                        ? 'Completa los datos del animal a registrar.'
                        : 'Modifica los campos y guarda los cambios.'
                    }
                    initial={modal.kind === 'edit' ? modal.row : undefined}
                    existingAnimals={modal.kind === 'new' ? data : undefined}
                    ubicaciones={ubicaciones}
                    razas={razas}
                    facilities={facilities}
                    onCancel={() => setModal(null)}
                    onSave={async (row) => {
                      if (modal.kind === 'new') {
                        try {
                          await create(row)
                          setModal(null)
                          setRefreshTrigger((n) => n + 1)
                          showToast(`${row.nombre} agregado`)
                        } catch (e) {
                          showToast(e instanceof Error ? e.message : String(e), 'error')
                        }
                      } else {
                        try {
                          await update(row)
                          setModal(null)
                          showToast(`${row.nombre} actualizado`)
                        } catch (e) {
                          showToast(e instanceof Error ? e.message : String(e), 'error')
                        }
                      }
                    }}
                  />
                )}

                {modal.kind === 'delete' && (
                  <>
                    <div className="px-6 py-5 border-b border-border shrink-0">
                      <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
                        Eliminar animal
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        Esta acción no se puede deshacer.
                      </p>
                    </div>
                    <div className="px-6 py-5 flex-1">
                      <p className="text-sm">
                        ¿Seguro que quieres eliminar <strong>{modal.row.nombre}</strong> (
                        {modal.row.id}) del registro?
                      </p>
                    </div>
                    <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
                      <Button variant="secondary" onClick={() => setModal(null)}>
                        Cancelar
                      </Button>
                      <Button
                        variant="danger"
                        iconLeft={<Icon name="trash-2" size={15} />}
                        onClick={async () => {
                          try {
                            await remove(modal.row._uuid)
                            setModal(null)
                            setRefreshTrigger((n) => n + 1)
                            showToast(`${modal.row.nombre} eliminado`)
                          } catch (e) {
                            showToast(e instanceof Error ? e.message : String(e), 'error')
                          }
                        }}
                      >
                        Eliminar
                      </Button>
                    </div>
                  </>
                )}

                {modal.kind === 'bulk-delete' && (
                  <>
                    <div className="px-6 py-5 border-b border-border shrink-0">
                      <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
                        Eliminar {selectedIds.size} {selectedIds.size === 1 ? 'animal' : 'animales'}
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        Esta acción no se puede deshacer.
                      </p>
                    </div>
                    <div className="px-6 py-5 flex-1">
                      <p className="text-sm">
                        ¿Seguro que quieres eliminar <strong>{selectedIds.size}</strong>{' '}
                        {selectedIds.size === 1 ? 'animal' : 'animales'} del registro?
                      </p>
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
              </div>
            )}
          </div>,
          document.body,
        )}

      {modal?.kind === 'detail' && (
        <AnimalDetailModal
          animal={modal.row}
          isOpen
          onClose={() => setModal(null)}
          onEdit={(row: Animal) => {
            setModal({ kind: 'edit', row })
          }}
          onDelete={(uuid: string) => {
            const row = data.find((a) => a._uuid === uuid)
            if (row) setModal({ kind: 'delete', row })
          }}
        />
      )}

      {noteModal &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-primary-900/40"
            onClick={() => setNoteModal(null)}
          >
            <div
              className="bg-card rounded-xl shadow-xl w-full max-w-[480px] flex flex-col overflow-hidden animate-tc-fade-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 py-5 border-b border-border shrink-0">
                <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">Notas</h2>
                <p className="text-sm text-muted-foreground">
                  {noteModal.id} · {noteModal.nombre}
                </p>
              </div>
              <div className="px-6 py-5 flex-1 flex flex-col gap-2">
                <textarea
                  autoFocus
                  maxLength={500}
                  value={editNoteText}
                  onChange={(e) => {
                    setEditNoteText(e.target.value)
                    setNoteError(null)
                  }}
                  rows={1}
                  className="w-full px-3 py-2 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring resize-none field-sizing-content min-h-9.5"
                  placeholder="Escribe una nota sobre este animal…"
                />
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">{editNoteText.length}/500</span>
                  {noteError && <span className="text-xs text-destructive">{noteError}</span>}
                </div>
              </div>
              <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
                <Button variant="secondary" onClick={() => setNoteModal(null)}>
                  Cancelar
                </Button>
                <Button variant="primary" disabled={savingNote} onClick={saveNote}>
                  {savingNote ? 'Guardando…' : 'Guardar'}
                </Button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}
      {pastDueModal && <PastDueModal onClose={() => setPastDueModal(false)} />}
      {showExportReq && (
        <ExportRequestModal
          module="animales"
          rowCount={total}
          onClose={() => setShowExportReq(false)}
        />
      )}

      {/* ── Toast ───────────────────────────────────────────────────────── */}
      {toast && (
        <div className="fixed right-4 top-4 sm:right-6 sm:top-6 z-[200] pointer-events-none">
          <div
            className={cn(
              'flex items-center gap-2.5 px-4 py-3 rounded-md shadow-lg text-sm text-white animate-tc-fade-up',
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
export function AnimalesPage() {
  return (
    <AppLayout activeNav="animales">
      <AnimalesContent />
    </AppLayout>
  )
}
