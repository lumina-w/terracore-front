import React, { useState, useMemo, useEffect, useRef } from 'react'
import { isMissing } from '@/lib/requiredFields'
import { colMinWidth } from '@/lib/tableWidths'
import { TextAction } from '@/components/ui/text-action'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { Pagination } from '@/components/shared/Pagination'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NumberInput } from '@/components/ui/number-input'
import { Checkbox } from '@/components/ui/checkbox'
import { Chip } from '@/components/ui/chip'
import { Badge } from '@/components/ui/badge'
import { Avatar } from '@/components/ui/avatar'
import { Label } from '@/components/ui/label'
import { IconButton } from '@/components/ui/icon-button'
import { Icon } from '@/components/ui/icon'
import { PageHeader } from '@/components/molecules/page-header'
import { SearchField } from '@/components/molecules/search-field'
import { Notice } from '@/components/molecules/notice'
import { EmptyState } from '@/components/molecules/empty-state'
import { toneChip, type Tone } from '@/components/molecules/tones'
import { HealthBadge } from '@/components/animals/HealthBadge'
import { cn } from '@/lib/utils'
import { todayInBogota } from '@/lib/dates'
import { ApiError } from '@/lib/apiError'
import {
  EXIT_REASON_LABEL,
  isExited,
  type Animal,
  type ExitReason,
} from '@/features/animales/types'
import type { ExitInput } from '@/features/animales/animalesService'
import {
  importAnimales,
  patchAnimalNote,
  fromBackend,
  parsePrecioAdqCSV,
  resolveFacilityIdCSV,
} from '@/features/animales/animalesService'
import { fetchAllPages } from '@/services/auth'
import type { BackendAnimal } from '@/features/animales/types'
import { logCsvActivity, logCsvImport } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { syncAfterImport } from '@/lib/afterImport'
import { ExportButton } from '@/components/shared/ExportButton'
import { ImportButton } from '@/components/shared/ImportButton'
import { readImportFile } from '@/lib/importFile'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import type { ImportResult, ImportValidationError } from '@/features/animales/animalesService'
import { useAnimales } from '@/hooks/useAnimales'
import { useTakenCodes } from '@/hooks/useTakenCodes'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import { useRole } from '@/hooks/useRole'
import { EXPORT_ROLE_BLOCKED_MSG } from '@/lib/plan'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { ExpandableNote } from '@/components/shared/ExpandableNote'
import { AnimalDetailModal } from '@/components/animals/AnimalDetailModal'
import { AnimalsSummaryCards } from '@/components/animals/AnimalsSummaryCards'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { useActiveFacility } from '@/context/facility-context'
import { useStampImportFacility } from '@/hooks/useWriteFacility'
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
  | { kind: 'exit'; row: Animal }
  | { kind: 'revert'; row: Animal }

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

function nextAnimalId(tipo: string, existing: Pick<Animal, 'id'>[]): string {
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
  'Fecha_adq',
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
  showExited = false,
): string {
  const p = new URLSearchParams()
  p.set('page_size', '500')
  // The list is the active herd unless "Dados de baja" is on.
  p.set('exited', showExited ? 'true' : 'false')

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
        r.acquired_at ?? '',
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

// ── ModalShell ─────────────────────────────────────────────────────────────
const MODAL_MAX_W = { sm: 'md:max-w-[460px]', md: 'md:max-w-[640px]', xl: 'md:max-w-5xl' }

/**
 * The look shared by every modal of this page: 18px radius, shadow-xl, header
 * with icon chip, title, subtitle and close button, footer with the actions.
 * `fullScreen` turns it into a full-screen sheet on mobile (forms); the
 * confirmations stay a centered card.
 */
function ModalShell({
  icon,
  tone = 'primary',
  title,
  subtitle,
  onClose,
  footer,
  footerNote,
  size = 'md',
  fullScreen = false,
  children,
}: {
  icon: string
  tone?: Tone
  title: React.ReactNode
  subtitle?: React.ReactNode
  onClose: () => void
  footer: React.ReactNode
  footerNote?: React.ReactNode
  size?: keyof typeof MODAL_MAX_W
  fullScreen?: boolean
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        'bg-card rounded-2xl shadow-xl w-full max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden animate-tc-fade-up',
        MODAL_MAX_W[size],
        fullScreen && 'max-md:h-full max-md:max-h-none max-md:max-w-none max-md:rounded-none',
      )}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-start gap-3.5 px-6 py-5 border-b border-border shrink-0 max-md:px-4">
        <span
          className={cn(
            'size-11 rounded-xl flex items-center justify-center shrink-0',
            toneChip[tone],
          )}
        >
          <Icon name={icon} size={20} />
        </span>
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <h2 className="m-0 text-lg font-bold tracking-tight text-foreground">{title}</h2>
          {subtitle && <p className="m-0 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        <IconButton
          aria-label="Cerrar"
          onClick={onClose}
          className="max-md:size-11 max-md:rounded-xl"
        >
          <Icon name="x" size={16} />
        </IconButton>
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1 max-md:px-4">{children}</div>
      <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-border shrink-0 max-md:px-4 max-md:pb-6">
        {footerNote ? (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground max-md:hidden">
            {footerNote}
          </span>
        ) : (
          <span />
        )}
        <div className="flex gap-2 max-md:w-full max-md:[&>button]:flex-1">{footer}</div>
      </div>
    </div>
  )
}

const INPUT_MOBILE = 'max-md:h-12 max-md:rounded-xl max-md:text-base'
const FIELD_MOBILE = `${INPUT_MOBILE} max-md:px-3.5`

// ── CustomSelect ─────────────────────────────────────────────────────────────
function CustomSelect({
  value,
  options,
  onChange,
  placeholder,
  id,
}: {
  value: string
  options: string[]
  onChange: (v: string) => void
  placeholder?: string
  id?: string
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
        id={id}
        data-cs-trigger=""
        onClick={open ? () => setOpen(false) : openMenu}
        className={cn(
          'w-full h-10 px-3 border border-border rounded-lg text-md text-foreground bg-white text-left flex items-center justify-between',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
          FIELD_MOBILE,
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
            className="bg-white border border-border rounded-lg shadow-lg overflow-hidden animate-tc-fade-up"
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
                      'w-full text-left px-3 py-2 text-md flex items-center gap-2 transition-colors duration-[100ms] cursor-pointer',
                      opt === value
                        ? 'bg-primary-50 text-primary font-semibold'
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
  id,
}: {
  value: string
  options: string[]
  onChange: (v: string) => void
  placeholder?: string
  id?: string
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
    'w-full h-10 px-3 border border-border rounded-lg text-md text-foreground bg-white placeholder:text-placeholder transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'

  return (
    <div className="relative" data-combo-wrap="">
      <input
        ref={inputRef}
        id={id}
        className={cn(baseCls, 'pr-9', FIELD_MOBILE)}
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
        aria-label="Ver opciones"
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
            className="bg-white border border-border rounded-lg shadow-lg overflow-hidden animate-tc-fade-up"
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
                    'w-full text-left px-3 py-2 text-md flex items-center gap-2 transition-colors duration-[100ms] cursor-pointer',
                    opt === value
                      ? 'bg-primary-50 text-primary font-semibold'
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
  min,
  id,
}: {
  value: string
  onChange: (v: string) => void
  max?: string
  min?: string
  id?: string
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const parsed = value ? new Date(value + 'T12:00:00') : null
  const today = new Date()
  const maxDate = max ? new Date(max + 'T12:00:00') : null
  const minDate = min ? new Date(min + 'T12:00:00') : null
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
  const isDisabled = (day: number) =>
    (!!maxDate && new Date(viewYear, viewMonth, day) > maxDate) ||
    (!!minDate && new Date(viewYear, viewMonth, day + 1) <= minDate)

  const display = parsed
    ? `${String(parsed.getDate()).padStart(2, '0')}/${String(parsed.getMonth() + 1).padStart(2, '0')}/${parsed.getFullYear()}`
    : ''

  return (
    <div className="relative">
      <button
        type="button"
        ref={triggerRef}
        id={id}
        data-dp-trigger=""
        onClick={open ? () => setOpen(false) : openPicker}
        className={cn(
          'w-full h-10 px-3 border border-border rounded-lg text-md bg-white text-left flex items-center gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
          FIELD_MOBILE,
        )}
      >
        <Icon name="calendar" size={16} className="text-muted-foreground shrink-0" />
        <span className={display ? 'text-foreground' : 'text-placeholder'}>
          {display || 'DD/MM/AAAA'}
        </span>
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
            className="bg-white border border-border rounded-xl shadow-lg overflow-hidden animate-tc-fade-up"
          >
            <div className="flex items-center justify-between px-3 py-2 border-b border-border">
              <IconButton variant="ghost" size="sm" aria-label="Mes anterior" onClick={prevMonth}>
                <Icon name="chevron-left" size={16} />
              </IconButton>
              <span className="text-sm font-semibold text-foreground select-none">
                {MONTH_NAMES_ES[viewMonth]} {viewYear}
              </span>
              <IconButton variant="ghost" size="sm" aria-label="Mes siguiente" onClick={nextMonth}>
                <Icon name="chevron-right" size={16} />
              </IconButton>
            </div>
            <div className="grid grid-cols-7 px-2 pt-2 pb-0.5">
              {DAY_NAMES_ES.map((d) => (
                <div
                  key={d}
                  className="text-center text-2xs font-semibold text-muted-foreground py-1 select-none"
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
                      'size-8 mx-auto rounded-pill text-sm font-medium flex items-center justify-center transition-colors duration-[100ms] select-none',
                      isSelected(day) && 'bg-primary text-white',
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
  if (kind === 'text') {
    content = (
      <>
        <p className={titleCls}>Contiene</p>
        <Input
          className="h-8 py-1 text-sm"
          autoFocus
          placeholder="Filtrar…"
          value={(pending as string) || ''}
          onChange={(e) => setPending(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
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
            className="h-8 py-1 text-sm"
            decimals={0}
            placeholder="Mín"
            value={v.min}
            onValueChange={(min) => setPending({ ...v, min })}
          />
          <NumberInput
            className="h-8 py-1 text-sm"
            decimals={0}
            placeholder="Máx"
            value={v.max}
            onValueChange={(max) => setPending({ ...v, max })}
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
            <span className="text-xs text-muted-foreground px-0.5">Desde</span>
            <DatePickerInput value={v.min} onChange={(val) => setPending({ ...v, min: val })} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground px-0.5">Hasta</span>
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
  acquired_at: string
  note: string
  facility: string
}

interface AnimalFormProps {
  title: string
  sub: string
  initial?: Animal
  existingAnimals?: Pick<Animal, 'id'>[]
  onCancel: () => void
  onSave: (a: Animal) => void
  ubicaciones?: string[]
  razas?: string[]
  facilities?: (Pick<Facility, 'id' | 'name'> & Partial<Pick<Facility, 'is_active'>>)[]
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
  // A tenant with exactly one active facility (Semilla): a new animal is born
  // there and the field cannot be changed. A record that already had none keeps
  // the "Sin sede" rule.
  const activeFacilities = facilities.filter((f) => f.is_active !== false)
  const onlyFacility = activeFacilities.length === 1 ? activeFacilities[0] : null
  const facilityLocked = !!onlyFacility && (!initial || initial.facility === onlyFacility.id)
  const [d, setD] = useState<AnimalDraft>(() =>
    initial
      ? {
          ...initial,
          peso: String(initial.peso),
          purchase_price: String(initial.purchase_price ?? ''),
          acquired_at: initial.acquired_at ?? '',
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
          acquired_at: '',
          note: '',
          facility: onlyFacility?.id ?? '',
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
    d.purchase_price !== '' &&
    // Required on create; an old animal saved without it stays editable.
    !isMissing(d.acquired_at, initialRef.current.acquired_at, !!initial)
  )
  const acquiredError =
    d.acquired_at && d.acquired_at > TODAY
      ? 'La fecha de adquisición no puede ser futura.'
      : d.acquired_at && d.nacimiento && d.acquired_at < d.nacimiento
        ? 'No puede ser anterior a la fecha de nacimiento.'
        : null
  const valid = requiredFilled && !acquiredError && (initial ? isDirty : true)

  const field = (id: string, lbl: string, children: React.ReactNode, required = false) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} required={required} className="mb-0 max-md:text-sm">
        {lbl}
      </Label>
      {children}
    </div>
  )

  const NO_FACILITY = 'Sin sede'
  const facilityIdToName = new Map(facilities.map((f) => [f.id, f.name]))
  const facilityNameToId = new Map(facilities.map((f) => [f.name, f.id]))
  // A record that has a facility cannot go back to none (the server refuses it);
  // "Sin sede" stays only for a record from before the facility was mandatory.
  const facilityOptions = [
    ...(initial?.facility ? [] : [NO_FACILITY]),
    ...facilities.map((f) => f.name),
  ]

  return (
    <ModalShell
      icon={initial ? 'pencil' : 'beef'}
      title={title}
      subtitle={sub}
      onClose={onCancel}
      fullScreen
      footerNote={
        <>
          <Icon name="cloud" size={14} />
          Se guarda aunque no tengas conexión.
        </>
      }
      footer={
        <>
          <Button variant="secondary" iconLeft={<Icon name="x" size={16} />} onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            iconLeft={<Icon name="save" size={16} />}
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
                acquired_at: d.acquired_at || null,
                facility: d.facility || null,
              })
            }
          >
            {initial ? 'Guardar cambios' : 'Guardar animal'}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-4">
        {field(
          'animal-id',
          'ID',
          <Input
            id="animal-id"
            className={cn('font-mono', INPUT_MOBILE)}
            iconLeft={<Icon name="hash" size={16} />}
            value={d.id}
            readOnly
          />,
          true,
        )}
        {field(
          'animal-nombre',
          'Nombre',
          <Input
            id="animal-nombre"
            className={INPUT_MOBILE}
            placeholder="Ej. Gordo"
            value={d.nombre}
            onChange={(e) => set('nombre', e.target.value)}
          />,
          true,
        )}
        <div className="md:col-span-2">
          {field(
            'animal-tipo',
            'Tipo',
            initial ? (
              <Input id="animal-tipo" className={INPUT_MOBILE} value={d.tipo} readOnly />
            ) : (
              <div id="animal-tipo" className="flex flex-wrap gap-1.5" role="group">
                {TIPOS.map((t) => (
                  <Chip
                    key={t}
                    active={d.tipo === t}
                    className="h-9 px-3.5 max-md:h-10"
                    onClick={() => setTipo(t)}
                  >
                    {d.tipo === t && <Icon name="check" size={14} />}
                    {t}
                  </Chip>
                ))}
              </div>
            ),
            true,
          )}
        </div>
        {field(
          'animal-raza',
          'Raza',
          (RAZAS_BY_TIPO[d.tipo] ?? []).length === 0 ? (
            // "Otro" has no list to pick from: the breed (or cross) is typed.
            <Input
              id="animal-raza"
              className={INPUT_MOBILE}
              placeholder="Ej. Cruce criollo"
              maxLength={100}
              value={d.raza}
              onChange={(e) => set('raza', e.target.value)}
            />
          ) : (
            <CustomSelect
              id="animal-raza"
              value={d.raza}
              options={RAZAS_BY_TIPO[d.tipo] ?? []}
              onChange={(v) => set('raza', v)}
              placeholder="Seleccionar raza…"
            />
          ),
          true,
        )}
        {field(
          'animal-peso',
          'Peso',
          <NumberInput
            id="animal-peso"
            className={INPUT_MOBILE}
            placeholder="120"
            suffix="kg"
            value={d.peso}
            onValueChange={(v) => set('peso', v)}
          />,
          true,
        )}
        {field(
          'animal-nacimiento',
          'Fecha de nacimiento',
          <DatePickerInput
            id="animal-nacimiento"
            value={d.nacimiento}
            onChange={(v) => set('nacimiento', v)}
            max={TODAY}
          />,
          true,
        )}
        {field(
          'animal-salud',
          'Salud',
          <CustomSelect
            id="animal-salud"
            value={d.salud}
            options={SALUDES}
            onChange={(v) => set('salud', v)}
          />,
          true,
        )}
        {field(
          'animal-ubicacion',
          'Ubicación',
          <ComboInput
            id="animal-ubicacion"
            value={d.ubicacion}
            options={ubicaciones}
            onChange={(v) => set('ubicacion', v)}
            placeholder="Seleccionar o escribir ubicación…"
          />,
          true,
        )}
        {field(
          'animal-precio',
          'Precio de adquisición (COP)',
          <NumberInput
            id="animal-precio"
            className={INPUT_MOBILE}
            prefix="$"
            placeholder="Ej. 2.500.000"
            value={d.purchase_price}
            onValueChange={(v) => set('purchase_price', v)}
          />,
          true,
        )}
        {field(
          'animal-adquisicion',
          'Fecha de adquisición',
          <>
            <DatePickerInput
              id="animal-adquisicion"
              value={d.acquired_at}
              onChange={(v) => set('acquired_at', v)}
              max={TODAY}
              min={d.nacimiento || undefined}
            />
            {acquiredError && <span className="text-xs text-destructive">{acquiredError}</span>}
          </>,
          true,
        )}
        {facilityLocked &&
          field(
            'animal-sede',
            'Sede',
            <Input id="animal-sede" value={onlyFacility.name} disabled readOnly />,
          )}
        {!facilityLocked &&
          initial &&
          facilities.length > 0 &&
          field(
            'animal-sede',
            'Sede',
            <CustomSelect
              id="animal-sede"
              value={d.facility ? (facilityIdToName.get(d.facility) ?? NO_FACILITY) : NO_FACILITY}
              options={facilityOptions}
              onChange={(v) =>
                set('facility', v === NO_FACILITY ? '' : (facilityNameToId.get(v) ?? ''))
              }
            />,
          )}
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <Label htmlFor="animal-nota" optional className="mb-0 max-md:text-sm">
            Notas
          </Label>
          <textarea
            id="animal-nota"
            className="w-full px-3 py-2.5 border border-border rounded-lg text-md text-foreground bg-white placeholder:text-placeholder transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring resize-none field-sizing-content min-h-10 max-md:rounded-xl max-md:px-3.5 max-md:text-base"
            rows={1}
            maxLength={500}
            placeholder="Observaciones sobre este animal…"
            value={d.note}
            onChange={(e) => set('note', e.target.value)}
          />
          <span className="text-xs text-muted-foreground text-right">{d.note.length}/500</span>
        </div>
      </div>
      <p className="mt-4 text-xs text-muted-foreground flex items-center gap-1">
        <span className="text-accent font-semibold">*</span> Los campos marcados con asterisco son
        obligatorios.
      </p>
    </ModalShell>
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
const TH =
  'text-left px-2.5 py-2 text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground whitespace-nowrap'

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
        cAdq = idx('fecha_adq'),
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
      if (cAdq < 0) errors.push("Falta columna 'Fecha_adq'.")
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
        const acquired_at = cAdq >= 0 ? (r[cAdq] || '').trim() : ''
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
          acquired_at,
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
        if (!acquired_at) rowErrors.push('Columna Fecha_adq: vacío — requerido')
        else if (!/^\d{4}-\d{2}-\d{2}$/.test(acquired_at))
          rowErrors.push(`Columna Fecha_adq: "${acquired_at}" debe ser YYYY-MM-DD`)
        else if (acquired_at > TODAY)
          rowErrors.push('Columna Fecha_adq: no puede ser una fecha futura')
        else if (nacimiento && acquired_at < nacimiento)
          rowErrors.push('Columna Fecha_adq: no puede ser anterior al nacimiento')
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
    })
  }

  const template =
    CSV_COLS.join(',') +
    ',Sede' +
    '\nBOV-001,Lola,Bovino,Holstein,2024-03-21,445,Saludable,Establo norte,2500000,2024-04-01,Buena producción de leche,' +
    '\nPOR-001,Manchas,Porcino,Duroc,2023-08-10,120,Saludable,Corral 2,800000,2023-09-01,,'

  const pager = (filteredCount: number) => {
    const totalPages = Math.max(1, Math.ceil(filteredCount / IMPORT_PAGE_SIZE))
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
        <p className="text-xs text-muted-foreground">
          Página {page} de {totalPages} ({filteredCount} {filteredCount === 1 ? 'fila' : 'filas'})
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
                  type="button"
                  onClick={() => setPage(tab as number)}
                  className={cn(
                    'size-8 rounded-md text-sm font-semibold tabular-nums cursor-pointer transition-colors duration-[120ms]',
                    tab === page
                      ? 'bg-primary text-white'
                      : 'border border-border bg-white text-foreground hover:bg-muted',
                  )}
                >
                  {tab}
                </button>
              ),
            )}
          </div>
        )}
      </div>
    )
  }

  const onlyErrorsCheck = (count: number) => (
    <Checkbox
      size="sm"
      className="mb-2.5"
      checked={onlyErrors}
      onCheckedChange={(v) => {
        setOnlyErrors(v)
        setPage(1)
      }}
      label={<span className="text-xs text-muted-foreground">Solo errores ({count})</span>}
    />
  )

  return (
    <ModalShell
      icon="arrow-down"
      size="xl"
      fullScreen
      title="Importar animales desde CSV o Excel"
      onClose={onCancel}
      subtitle={
        <>
          Columnas requeridas: todas excepto Notas y Sede · opcional: Notas, Sede (nombre exacto de
          una sede existente; si se deja vacía se usa la sede activa).{' '}
          <TextAction
            icon={<Icon name="download" size={14} />}
            onClick={() => triggerDownload('plantilla_animales.csv', template)}
          >
            Descargar plantilla
          </TextAction>
        </>
      }
      footer={
        <>
          {stage === 'done' && importedRows && importedRows.some((r) => !r.ok) && (
            <Button
              variant="secondary"
              iconLeft={<Icon name="download" size={16} />}
              onClick={downloadImportedErrorCSV}
            >
              Descargar CSV de errores
            </Button>
          )}
          {backendErrors && (
            <Button
              variant="secondary"
              iconLeft={<Icon name="download" size={16} />}
              onClick={downloadErrorCSV}
            >
              Descargar CSV de errores
            </Button>
          )}
          {stage === 'done' && (
            <Button
              variant="secondary"
              iconLeft={<Icon name="arrow-down" size={16} />}
              onClick={handleImportMore}
            >
              Importar más
            </Button>
          )}
          <Button variant="secondary" iconLeft={<Icon name="x" size={16} />} onClick={onCancel}>
            {backendErrors || stage === 'done' ? 'Cerrar' : 'Cancelar'}
          </Button>
          {stage === 'preview' && parsed && parsed.valid.length > 0 && (
            <Button
              variant="primary"
              iconLeft={<Icon name="arrow-down" size={16} />}
              disabled={!!backendErrors || importing}
              title={backendErrors ? 'Corrige los errores para continuar' : undefined}
              onClick={handleImport}
            >
              {importing
                ? 'Importando…'
                : `Importar ${parsed.valid.length} ${parsed.valid.length === 1 ? 'fila' : 'filas'}`}
            </Button>
          )}
        </>
      }
    >
      <TextAction
        onClick={() => setSpecsOpen((v) => !v)}
        icon={
          <Icon
            name="chevron-right"
            size={14}
            className={cn('transition-transform duration-200', specsOpen && 'rotate-90')}
          />
        }
      >
        Ver especificaciones de columnas
      </TextAction>
      <div
        className={cn(
          'grid transition-[grid-template-rows] duration-200 ease-in-out',
          specsOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <div className="overflow-hidden">
          <div className="mt-2 mb-4 border border-border rounded-xl overflow-hidden overflow-x-auto text-xs">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-background border-b border-border">
                  <th className={TH}>
                    Columna <span className="text-accent font-bold">*</span> oblig.
                  </th>
                  <th className={TH}>Tipo</th>
                  <th className={TH}>Descripción · Ejemplo</th>
                  <th className={TH}>Regla / Restricción</th>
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
                          Formato exacto: <span className="font-mono font-bold">PREFIJO-NNN</span>{' '}
                          (3 dígitos). Dejar en blanco = sistema lo genera automáticamente.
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
                          El prefijo debe coincidir con la columna Tipo. Único e irrepetible en el
                          sistema.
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
                    col: 'Fecha_adq',
                    kind: 'exact' as const,
                    desc: 'Fecha en que el animal entró al hato',
                    ex: '2024-04-01',
                    note: 'YYYY-MM-DD. No puede ser futura ni anterior al nacimiento',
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
                ].map(({ col, kind, desc, ex, note }) => (
                  <tr key={col} className="border-b border-muted last:border-0">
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
                        <span className="text-accent-700 font-medium">{note}</span>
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
            'border-[1.5px] border-dashed rounded-xl py-10 px-5 text-center cursor-pointer',
            'transition-[border-color,background-color] duration-[120ms]',
            drag
              ? 'border-primary bg-primary-50'
              : 'border-border bg-background hover:border-primary hover:bg-primary-50',
          )}
        >
          <span
            className={cn(
              'mx-auto mb-3 flex size-12 items-center justify-center rounded-xl',
              toneChip.primary,
            )}
          >
            <Icon name="arrow-down" size={22} />
          </span>
          <p className="font-semibold text-md mb-0.5">Arrastra tu CSV o Excel aquí</p>
          <p className="text-sm text-muted-foreground">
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
          {/* ── Backend validation errors ────────────────────────────── */}
          {backendErrors ? (
            <>
              <Notice
                tone="error"
                icon={<Icon name="circle-x" size={16} className="shrink-0" />}
                className="mb-3.5"
              >
                <span className="block font-semibold">
                  El archivo contiene {backendErrors.error_count}{' '}
                  {backendErrors.error_count === 1 ? 'error' : 'errores'}
                </span>
                <span className="block text-xs">
                  Filas afectadas:{' '}
                  <span className="font-mono">{backendErrors.error_rows.join(', ')}</span>
                </span>
              </Notice>
              <p className="text-xs font-semibold text-foreground mb-2">Errores encontrados:</p>
              <div className="border border-border rounded-xl overflow-hidden overflow-x-auto max-h-64">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-background border-b border-border">
                      <th className={TH}>Fila</th>
                      <th className={TH}>Campo</th>
                      <th className={TH}>Razón del error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {backendErrors.errors.flatMap((e, ei) =>
                      Object.entries(e.fields).map(([field, msgs]) => (
                        <tr
                          key={`${ei}-${field}`}
                          className="border-b border-muted last:border-0 bg-destructive-100 text-destructive-900"
                        >
                          <td className="px-2.5 py-1.5 tabular-nums font-semibold">{e.row}</td>
                          <td className="px-2.5 py-1.5 font-mono">{field}</td>
                          <td className="px-2.5 py-1.5">{msgs.join('; ')}</td>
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
              <Notice
                tone="brand"
                icon={<Icon name="file-text" size={16} className="shrink-0" />}
                className="mb-3.5 text-xs"
              >
                Archivo: <strong>{parsed.filename}</strong> · <strong>{parsed.valid.length}</strong>{' '}
                filas listas · <strong>{parsed.invalid.length}</strong> con errores
                {parsed.errors.map((err, i) => (
                  <span key={i} className="mt-1 flex items-center gap-1 text-destructive-900">
                    <Icon name="alert-triangle" size={12} />
                    {err}
                  </span>
                ))}
              </Notice>
              {parsed.invalid.length > 0 && onlyErrorsCheck(parsed.invalid.length)}
              {(() => {
                const allRows = [
                  ...parsed.valid.map((r) => ({ ...r, _ok: true, _error: '', _line: 0 })),
                  ...parsed.invalid.map((r) => ({ ...r, _ok: false })),
                ]
                const filtered = onlyErrors ? allRows.filter((r) => !r._ok) : allRows
                const pageRows = filtered.slice(
                  (page - 1) * IMPORT_PAGE_SIZE,
                  page * IMPORT_PAGE_SIZE,
                )
                return (
                  <>
                    <div className="border border-border rounded-xl overflow-hidden overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="bg-background border-b border-border">
                            <th className={TH}>#</th>
                            <th className={TH}>Estado</th>
                            {CSV_COLS.map((h) => (
                              <th key={h} className={TH}>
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
                                'border-b border-muted last:border-0',
                                !r._ok && 'bg-destructive-100 text-destructive-900',
                              )}
                            >
                              <td className="px-2.5 py-1.5 tabular-nums text-muted-foreground">
                                {r._line || (page - 1) * IMPORT_PAGE_SIZE + i + 2}
                              </td>
                              <td className="px-2.5 py-1.5 max-w-xs">
                                {r._ok ? (
                                  <Badge tone="success" dot={false}>
                                    <Icon name="check" size={12} />
                                    OK
                                  </Badge>
                                ) : (
                                  <div>
                                    <Badge tone="error" dot={false}>
                                      <Icon name="x" size={12} />
                                      Error
                                    </Badge>
                                    <p className="text-2xs leading-snug mt-0.5 break-words">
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
                              <td className="px-2.5 py-1.5 tabular-nums">{r.acquired_at || '—'}</td>
                              <td className="px-2.5 py-1.5 break-words">{r.note || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {pager(filtered.length)}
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
          const pageRows = filtered.slice((page - 1) * IMPORT_PAGE_SIZE, page * IMPORT_PAGE_SIZE)
          const okCount = importedRows.filter((r) => r.ok).length
          const errCount = importedRows.length - okCount
          return (
            <>
              {errCount === 0 ? (
                <Notice
                  tone="success"
                  icon={<Icon name="check-circle" size={16} className="shrink-0" />}
                  className="mb-3.5 font-semibold"
                >
                  {okCount} {okCount === 1 ? 'fila importada' : 'filas importadas'}
                </Notice>
              ) : (
                <Notice
                  tone="warning"
                  icon={<Icon name="alert-triangle" size={16} className="shrink-0" />}
                  className="mb-3.5 font-semibold"
                >
                  {okCount} importadas · {errCount} con error
                </Notice>
              )}
              {errCount > 0 && onlyErrorsCheck(errCount)}
              <div className="border border-border rounded-xl overflow-hidden overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-background border-b border-border">
                      <th className={TH}>#</th>
                      <th className={TH}>ID</th>
                      <th className={TH}>Nombre</th>
                      <th className={TH}>Tipo</th>
                      <th className={TH}>Salud</th>
                      <th className={TH}>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map(({ animal, index, ok, errorMsg }) => (
                      <tr
                        key={index}
                        className={cn(
                          'border-b border-muted last:border-0',
                          !ok && 'bg-destructive-100',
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
                            <Badge tone="success" dot={false}>
                              <Icon name="check-circle" size={12} />
                              Importado
                            </Badge>
                          ) : (
                            <span title={errorMsg}>
                              <Badge tone="error" dot={false}>
                                <Icon name="circle-x" size={12} />
                                Error
                              </Badge>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {pager(filtered.length)}
            </>
          )
        })()}
    </ModalShell>
  )
}

// ── AnimalCard — mobile view ───────────────────────────────────────────────
// ── ExitAnimalModal ────────────────────────────────────────────────────────
const EXIT_REASONS: ExitReason[] = ['venta', 'muerte', 'otro']

/**
 * "Dar de baja": the animal leaves the herd without being deleted, so its sale
 * stays in the P&L and its history stays. Reason, value and date travel together.
 */
function ExitAnimalModal({
  animal,
  onCancel,
  onConfirm,
}: {
  animal: Animal
  onCancel: () => void
  onConfirm: (exit: ExitInput) => Promise<void>
}) {
  const [reason, setReason] = useState<ExitReason>('venta')
  const [saleValue, setSaleValue] = useState('')
  const [exitedAt, setExitedAt] = useState(TODAY)
  const [busy, setBusy] = useState(false)
  // Not before the animal joined the herd (or was born, for an old record).
  const minDate = animal.acquired_at || animal.nacimiento || undefined
  const dateError = !exitedAt
    ? 'Elige la fecha de la baja.'
    : exitedAt > TODAY
      ? 'La fecha de la baja no puede ser futura.'
      : minDate && exitedAt < minDate
        ? 'No puede ser anterior a la adquisición del animal.'
        : null
  const valueMissing = reason === 'venta' && saleValue === ''
  const valid = !dateError && !valueMissing && !busy

  return (
    <ModalShell
      icon="log-out"
      tone="warning"
      size="sm"
      title={`Dar de baja a ${animal.nombre}`}
      subtitle="Sale del hato activo sin borrar su historial."
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" iconLeft={<Icon name="x" size={16} />} onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            iconLeft={<Icon name="check" size={16} />}
            disabled={!valid}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm({
                  reason,
                  saleValue: reason === 'venta' ? Number(saleValue) || 0 : 0,
                  exitedAt,
                })
              } finally {
                setBusy(false)
              }
            }}
          >
            Dar de baja
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="exit-reason" required className="mb-0">
            Motivo
          </Label>
          <CustomSelect
            id="exit-reason"
            value={EXIT_REASON_LABEL[reason]}
            options={EXIT_REASONS.map((x) => EXIT_REASON_LABEL[x])}
            onChange={(v) => {
              const next = EXIT_REASONS.find((x) => EXIT_REASON_LABEL[x] === v) ?? 'venta'
              setReason(next)
              if (next !== 'venta') setSaleValue('')
            }}
          />
        </div>
        {reason === 'venta' ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="exit-value" required className="mb-0">
              Valor de la venta (COP)
            </Label>
            <NumberInput
              id="exit-value"
              className={INPUT_MOBILE}
              prefix="$"
              placeholder="Ej. 3.000.000"
              value={saleValue}
              onValueChange={setSaleValue}
            />
            <span className="text-xs text-muted-foreground">
              Entra como ingreso del mes de la baja. Escribe 0 si no hubo pago.
            </span>
          </div>
        ) : (
          <p className="m-0 text-xs text-muted-foreground">
            Sin venta: el valor registrado es 0.
            {reason === 'muerte' && ' Se marcará como fallecido.'}
          </p>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="exit-date" required className="mb-0">
            Fecha de la baja
          </Label>
          <DatePickerInput
            id="exit-date"
            value={exitedAt}
            onChange={setExitedAt}
            max={TODAY}
            min={minDate}
          />
          {dateError && <span className="text-xs text-destructive">{dateError}</span>}
        </div>
      </div>
    </ModalShell>
  )
}

function AnimalCard({
  r,
  onEdit,
  onDelete,
  onDetail,
  onExit,
  onRevert,
  canWrite,
  canDelete,
}: {
  r: Animal
  onEdit: () => void
  onDelete: () => void
  onDetail: () => void
  onExit: () => void
  onRevert: () => void
  canWrite?: boolean
  canDelete?: boolean
}) {
  const hasActions = canWrite || canDelete
  return (
    <div className="bg-white border border-border rounded-xl overflow-hidden">
      <button
        type="button"
        onClick={onDetail}
        className="w-full flex items-center gap-3 p-3 text-left cursor-pointer hover:bg-background transition-colors duration-[120ms]"
      >
        <Avatar
          initials={r.nombre.slice(0, 2).toUpperCase()}
          size={40}
          className="size-11 rounded-xl"
        />
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          <span className="flex items-center justify-between gap-2">
            <span className="text-base font-semibold text-foreground truncate">{r.nombre}</span>
            <span className="flex items-center gap-1">
              {r.exit_reason && (
                <Badge tone="neutral" dot={false} className="text-2xs">
                  Baja: {EXIT_REASON_LABEL[r.exit_reason]}
                </Badge>
              )}
              <HealthBadge value={r.salud} className="text-2xs" />
            </span>
          </span>
          <span className="text-xs text-muted-foreground">
            <span className="font-mono">{r.id}</span>
            {r.raza ? ` · ${r.raza}` : ''} · {r.peso} kg
          </span>
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
            <span>{r.tipo}</span>
            <span className="inline-flex items-center gap-1">
              <Icon name="map-pin" size={12} />
              {r.ubicacion}
            </span>
            {r.nacimiento && <span>{fmtDate(r.nacimiento)}</span>}
            {r.purchase_price != null && <span>Adq: {fmtCOP(r.purchase_price)}</span>}
          </span>
        </span>
      </button>
      {hasActions && (
        <div className="flex gap-2 p-3 pt-0">
          {canWrite && (
            <Button
              variant="secondary"
              iconLeft={<Icon name="pencil" size={14} />}
              className="flex-1"
              onClick={onEdit}
            >
              Editar
            </Button>
          )}
          {canWrite && (
            <Button
              variant="secondary"
              iconLeft={<Icon name={isExited(r) ? 'undo-2' : 'log-out'} size={14} />}
              className="flex-1"
              onClick={isExited(r) ? onRevert : onExit}
            >
              {isExited(r) ? 'Revertir baja' : 'Dar de baja'}
            </Button>
          )}
          {canDelete && (
            <Button
              variant="danger"
              iconLeft={<Icon name="trash-2" size={14} />}
              className="flex-1"
              onClick={onDelete}
              title="Solo para un registro cargado por error: quita también su venta del estado de resultados"
            >
              Eliminar (error)
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

const fmtCOP = (v?: number | null) => (v != null ? `$${Number(v).toLocaleString('es-CO')}` : '—')

const TH_STATIC =
  'bg-background border-b border-border px-4 py-2.5 text-left text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground whitespace-nowrap'

const EXCLUDE_DEAD_SALUD = ['Saludable', 'En tratamiento', 'Enfermo', 'Cuarentena'] as const

// ── AnimalesContent ────────────────────────────────────────────────────────
function AnimalesContent() {
  const { canWrite, canDelete, canExport, canImport } = useRole()
  const { csvImport: canImportCsv, csvExport: canExportCsv } = useModuleAccess()
  const { facilityId, facilities } = useActiveFacility()
  const stampFacility = useStampImportFacility()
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
    registerExit,
    revertExit,
    remove,
    refetch,
    bulkDelete: bulkDeleteAnimalesHook,
  } = useAnimales()
  const takenAnimalCodes = useTakenCodes('animals')
  const [searchParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [colFilters, setCols] = useState<Record<string, ColFilterVal>>({})
  const [openFilter, setOpenFilt] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [newMonthFilter, setNewMonthFilter] = useState(false)
  const [showExited, setShowExited] = useState(false)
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
  // The chips count the herd on screen: the active animals, or the ones given de baja.
  const scopeMeta = useMemo(
    () => metaAnimals.filter((a) => (showExited ? isExited(a) : !isExited(a))),
    [metaAnimals, showExited],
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
  }, [query, colFilters, newMonthFilter, showExited])

  useEffect(() => {
    const qs = buildQueryString(query, colFilters, sortKey, sortDir, newMonthFilter, showExited)
    const t = setTimeout(() => load(qs), 300)
    return () => clearTimeout(t)
  }, [query, colFilters, sortKey, sortDir, newMonthFilter, showExited, load])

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
    showExited ||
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
    setShowExited(false)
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
        triggerDownload(`animales_${new Date().toISOString().slice(0, 10)}.csv`, toCSV(data))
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
  }

  const pageHeader = (
    <PageHeader
      title="Animales"
      subtitle="Registro y seguimiento del ganado de tu finca."
      actions={
        loading ? undefined : (
          <div className="flex flex-wrap items-center gap-2 max-md:w-full">
            <ScopeBadge className="max-md:mr-auto" />
            {canImport && canImportCsv && (
              <ImportButton
                className="max-md:flex-1"
                onClick={() => guard(() => setModal({ kind: 'import' }))}
              />
            )}
            {canExportCsv && (
              <ExportButton
                className="max-md:flex-1"
                disabled={total === 0 || exportBusy}
                onClick={onExportClick}
              />
            )}
            {canWrite && (
              <Button
                variant="primary"
                iconLeft={<Icon name="plus" size={16} />}
                className="max-md:hidden"
                onClick={() => guard(() => setModal({ kind: 'new' }))}
              >
                Nuevo animal
              </Button>
            )}
          </div>
        )
      }
    />
  )

  if (loading)
    return (
      <div className="p-4 md:p-6 lg:p-8 flex flex-col gap-4 lg:gap-6">
        {pageHeader}
        <AnimalsSummaryCards animalsLoading refreshTrigger={refreshTrigger} animals={[]} />
      </div>
    )
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  const activeSalud = (colFilters.salud as string[] | undefined) ?? []
  const toggleFilter = (col: 'tipo' | 'salud', value: string) => {
    const cur = (colFilters[col] as string[] | undefined) ?? []
    setColFilter(col, cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value])
  }
  const cycleSort = (key: string) => {
    if (sortKey === key && sortDir === 'desc') {
      setSortKey(null)
      setSortDir('asc')
    } else onSort(key)
  }
  const isFormModal = modal?.kind === 'new' || modal?.kind === 'edit' || modal?.kind === 'import'

  return (
    <div className="p-4 lg:p-6 flex flex-col gap-4 lg:gap-6">
      {/* Filter popover backdrop */}
      {openFilter && <div className="fixed inset-0 z-30" onClick={() => setOpenFilt(null)} />}

      {/* ── Page header ─────────────────────────────────────────────────── */}
      {pageHeader}

      {/* ── Summary cards ───────────────────────────────────────────────── */}
      <AnimalsSummaryCards
        totalAnimals={total}
        animalsLoading={loading}
        refreshTrigger={refreshTrigger}
        filterQuery={buildQueryString(query, colFilters, null, 'asc', newMonthFilter, showExited)}
        animals={data}
      />

      {/* ── Filters + list ──────────────────────────────────────────────── */}
      <section className="flex flex-col gap-3 lg:gap-0 lg:bg-white lg:border lg:border-border lg:rounded-xl lg:overflow-hidden">
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:p-4 lg:border-b lg:border-border">
          <div className="flex flex-wrap items-center gap-2 max-lg:order-first">
            <SearchField
              placeholder="Buscar nombre, ID o raza…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="max-lg:w-full lg:w-[280px] lg:h-10 max-md:h-12 max-md:rounded-xl max-md:px-3.5 max-md:[&_input]:text-base"
            />
            {selectedIds.size > 0 && (
              <Badge tone="info" dot={false}>
                {selectedIds.size} {selectedIds.size === 1 ? 'seleccionado' : 'seleccionados'}
              </Badge>
            )}
            {selectedIds.size > 0 && canDelete && (
              <Button
                variant="danger"
                iconLeft={<Icon name="trash-2" size={16} />}
                onClick={() => setModal({ kind: 'bulk-delete' })}
              >
                Eliminar {selectedIds.size} {selectedIds.size === 1 ? 'animal' : 'animales'}
              </Button>
            )}
            <Button
              variant="secondary"
              iconLeft={<Icon name="x" size={16} />}
              disabled={!hasActiveFilter}
              onClick={clearAll}
            >
              Limpiar filtros
            </Button>
          </div>

          <div className="flex gap-1.5 overflow-x-auto max-lg:-mx-4 max-lg:px-4 lg:flex-wrap [scrollbar-width:none]">
            <Chip
              active={activeSalud.length === 0}
              count={scopeMeta.length}
              className="shrink-0 max-md:h-9"
              onClick={() => setColFilter('salud', [])}
            >
              Todos
            </Chip>
            {SALUDES.map((sal) => (
              <Chip
                key={sal}
                active={activeSalud.includes(sal)}
                count={scopeMeta.filter((a) => a.salud === sal).length}
                className="shrink-0 max-md:h-9"
                onClick={() => toggleFilter('salud', sal)}
              >
                {sal}
              </Chip>
            ))}
            <Chip
              active={showExited}
              count={metaAnimals.filter(isExited).length}
              className="shrink-0 max-md:h-9"
              onClick={() => setShowExited((v) => !v)}
            >
              Dados de baja
            </Chip>
          </div>
        </div>

        {/* ── Mobile filters (< lg): tipo + sorting ───────────────────────── */}
        <div className="lg:hidden flex flex-col gap-2">
          <div className="flex gap-1.5 items-center overflow-x-auto max-lg:-mx-4 max-lg:px-4 [scrollbar-width:none]">
            <span className="shrink-0 text-xs font-semibold text-muted-foreground mr-0.5">
              Tipo:
            </span>
            {TIPOS.map((t) => (
              <Chip
                key={t}
                active={(colFilters.tipo as string[] | undefined)?.includes(t) ?? false}
                className="shrink-0 max-md:h-9"
                onClick={() => toggleFilter('tipo', t)}
              >
                {t}
              </Chip>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2 items-center">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-muted-foreground">
                Ordenar por nombre:
              </span>
              <Chip
                active={sortKey === 'nombre'}
                className="max-md:h-9"
                onClick={() => cycleSort('nombre')}
              >
                <Icon name="arrow-up-down" size={12} />
                {sortKey === 'nombre' ? (sortDir === 'asc' ? 'A → Z' : 'Z → A') : 'Sin orden'}
              </Chip>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-muted-foreground">Peso:</span>
              <Chip
                active={sortKey === 'peso'}
                className="max-md:h-9"
                onClick={() => cycleSort('peso')}
              >
                <Icon name="arrow-up-down" size={12} />
                {sortKey === 'peso'
                  ? sortDir === 'asc'
                    ? 'Menor → Mayor'
                    : 'Mayor → Menor'
                  : 'Sin orden'}
              </Chip>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-muted-foreground">Fecha:</span>
              <Chip
                active={sortKey === 'nacimiento'}
                className="max-md:h-9"
                onClick={() => cycleSort('nacimiento')}
              >
                <Icon name="calendar" size={12} />
                {sortKey === 'nacimiento'
                  ? sortDir === 'asc'
                    ? 'Ant. → Rec.'
                    : 'Rec. → Ant.'
                  : 'Sin orden'}
              </Chip>
            </div>
          </div>
        </div>

        {data.length === 0 && (
          <EmptyState
            icon={
              <Icon
                name={total === 0 && !hasActiveFilter ? 'rabbit' : 'search-x'}
                size={36}
                className="text-muted-foreground/40"
              />
            }
            className="text-center"
            action={
              total === 0 && !hasActiveFilter ? (
                canWrite && (
                  <Button
                    variant="primary"
                    iconLeft={<Icon name="plus" size={16} />}
                    className="mt-2"
                    onClick={() => guard(() => setModal({ kind: 'new' }))}
                  >
                    Nuevo animal
                  </Button>
                )
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  iconLeft={<Icon name="x" size={14} />}
                  className="mt-1"
                  onClick={clearAll}
                >
                  Limpiar filtros
                </Button>
              )
            }
          >
            {total === 0 && !hasActiveFilter ? (
              <>
                <span className="text-base font-semibold text-foreground">
                  Sin animales registrados
                </span>
                <span>Agrega tu primer animal para comenzar.</span>
              </>
            ) : (
              <>
                <span className="text-base font-semibold text-foreground">Sin resultados</span>
                {filterSummary.length > 0 && (
                  <span className="text-xs max-w-sm leading-relaxed">
                    {filterSummary.join(' · ')}
                  </span>
                )}
              </>
            )}
          </EmptyState>
        )}

        {/* ── Mobile card list (< lg) ──────────────────────────────────────── */}
        {data.length > 0 && (
          <div className="lg:hidden flex flex-col gap-2">
            {displayData.map((r) => (
              <AnimalCard
                key={r.id}
                r={r}
                onEdit={() => guard(() => setModal({ kind: 'edit', row: r }))}
                onDelete={() => guard(() => setModal({ kind: 'delete', row: r }))}
                onExit={() => guard(() => setModal({ kind: 'exit', row: r }))}
                onRevert={() => guard(() => setModal({ kind: 'revert', row: r }))}
                onDetail={() => setModal({ kind: 'detail', row: r })}
                canWrite={canWrite}
                canDelete={canDelete}
              />
            ))}
          </div>
        )}

        {/* ── Desktop table (lg+) ─────────────────────────────────────────── */}
        {data.length > 0 && (
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 z-[35]">
                <tr>
                  {canDelete && (
                    <th className="bg-background border-b border-border px-4 py-2.5 w-11">
                      <input
                        ref={headerCheckRef}
                        type="checkbox"
                        aria-label="Seleccionar todos"
                        className="size-[18px] cursor-pointer accent-primary align-middle"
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
                  />
                  <ThSortable
                    col="peso"
                    label="Peso"
                    {...thProps}
                    filterKind="range"
                    filterValue={colFilters['peso'] ?? null}
                    numeric
                  />
                  <ThSortable
                    col="purchase_price"
                    label="Precio adq."
                    {...thProps}
                    filterKind="range"
                    filterValue={colFilters['purchase_price'] ?? null}
                    numeric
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
                  />
                  <th className={cn(TH_STATIC, colMinWidth('Sede'))}>Sede</th>
                  <th className={cn(TH_STATIC, colMinWidth('Notas'))}>Notas</th>
                  {hasActions && (
                    <th className={cn(TH_STATIC, 'text-right', colMinWidth('Acciones'))}>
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
                      'border-b border-muted last:border-0 hover:bg-background transition-colors duration-[120ms]',
                      selectedIds.has(r._uuid) && 'bg-primary-50 hover:bg-primary-50',
                    )}
                  >
                    {canDelete && (
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Seleccionar ${r.nombre}`}
                          className="size-[18px] cursor-pointer accent-primary align-middle"
                          checked={selectedIds.has(r._uuid)}
                          onChange={() => toggleSelect(r._uuid)}
                        />
                      </td>
                    )}
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
                      {r.id}
                    </td>
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-3">
                        <Avatar initials={r.nombre.slice(0, 2).toUpperCase()} />
                        <span className="flex items-center">
                          <button
                            type="button"
                            onClick={() => setModal({ kind: 'detail', row: r })}
                            className="font-semibold text-foreground hover:text-primary hover:underline underline-offset-2 cursor-pointer transition-colors duration-[120ms] text-left"
                          >
                            {r.nombre}
                          </button>
                          <DirtyIndicator isDirty={r._dirty} />
                        </span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-foreground">{r.tipo}</td>
                    <td className="px-4 py-3 text-muted-foreground">{r.raza || '—'}</td>
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                      {fmtDate(r.nacimiento)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums whitespace-nowrap">
                      {r.peso} kg
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground whitespace-nowrap">
                      {fmtCOP(r.purchase_price)}
                    </td>
                    <td className="px-4 py-3">
                      <HealthBadge value={r.salud} />
                      {r.exit_reason && (
                        <Badge tone="neutral" dot={false} className="ml-1.5">
                          Baja: {EXIT_REASON_LABEL[r.exit_reason]}
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <Icon name="map-pin" size={14} className="shrink-0" />
                        {r.ubicacion}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {r.facility ? (facilityNameById.get(r.facility) ?? '—') : '—'}
                    </td>
                    <td className="px-4 py-3 max-w-[200px]">
                      <ExpandableNote
                        note={r.note ?? null}
                        onEdit={() => openNoteEditor(r)}
                        canWrite={canWrite}
                      />
                    </td>
                    {hasActions && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {canWrite && (
                          <IconButton
                            variant="ghost"
                            size="sm"
                            aria-label={`Editar ${r.nombre}`}
                            title={isBlocked ? 'Compra un plan para continuar' : 'Editar'}
                            onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                          >
                            <Icon name="pencil" size={16} />
                          </IconButton>
                        )}
                        {canWrite && (
                          <IconButton
                            variant="ghost"
                            size="sm"
                            aria-label={`${isExited(r) ? 'Revertir baja de' : 'Dar de baja a'} ${r.nombre}`}
                            title={
                              isBlocked
                                ? 'Compra un plan para continuar'
                                : isExited(r)
                                  ? 'Revertir baja'
                                  : 'Dar de baja'
                            }
                            onClick={() =>
                              guard(() =>
                                setModal({ kind: isExited(r) ? 'revert' : 'exit', row: r }),
                              )
                            }
                          >
                            <Icon name={isExited(r) ? 'undo-2' : 'log-out'} size={16} />
                          </IconButton>
                        )}
                        {canDelete && (
                          <IconButton
                            variant="ghost"
                            size="sm"
                            aria-label={`Eliminar ${r.nombre}`}
                            title={
                              isBlocked
                                ? 'Compra un plan para continuar'
                                : 'Eliminar (solo para un registro cargado por error)'
                            }
                            className="text-destructive-900 enabled:hover:bg-destructive-100 enabled:hover:text-destructive-900"
                            onClick={() => guard(() => setModal({ kind: 'delete', row: r }))}
                          >
                            <Icon name="trash-2" size={16} />
                          </IconButton>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer */}
        {total > 0 && (
          <div className="max-lg:rounded-xl max-lg:border max-lg:border-border max-lg:overflow-hidden">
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
          </div>
        )}
      </section>

      {/* ── Mobile FAB ──────────────────────────────────────────────────── */}
      {canWrite && (
        <Button
          size="fab"
          iconLeft={<Icon name="plus" size={20} />}
          className="md:hidden fixed right-4 bottom-[102px] z-20"
          onClick={() => guard(() => setModal({ kind: 'new' }))}
        >
          Nuevo animal
        </Button>
      )}

      {/* ── Modals ──────────────────────────────────────────────────────── */}
      {modal &&
        createPortal(
          <div
            className={cn(
              'fixed inset-0 z-50 flex items-center justify-center p-4 md:p-6 bg-primary-900/40',
              isFormModal && 'max-md:p-0',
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
                    // Rows with no facility of their own (no "Sede" column, or
                    // a blank cell) are born into the facility on screen, same
                    // as a manual create in useAnimales.create. With no facility
                    // at all the import is refused before it starts.
                    const stamped = stampFacility(rows)
                    const result = await importAnimales(stamped)
                    if (result.status === 'VALIDATION_FAILED') return result
                    setModal(null)
                    await syncAfterImport()
                    refetch()
                    setRefreshTrigger((n) => n + 1)
                    showToast(
                      `${result.created} ${result.created === 1 ? 'animal importado' : 'animales importados'}`,
                    )
                    logCsvImport('animales', result)
                    return result
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : 'Error al importar', 'error')
                    return { status: 'OK' as const, created: 0, message: '' }
                  }
                }}
              />
            )}

            {(modal.kind === 'new' || modal.kind === 'edit') && (
              <AnimalForm
                title={modal.kind === 'new' ? 'Nuevo animal' : `Editar ${modal.row.nombre}`}
                sub={
                  modal.kind === 'new'
                    ? 'Completa los datos del animal a registrar.'
                    : 'Modifica los campos y guarda los cambios.'
                }
                initial={modal.kind === 'edit' ? modal.row : undefined}
                existingAnimals={
                  modal.kind === 'new' ? takenAnimalCodes.map((id) => ({ id })) : undefined
                }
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
              <ModalShell
                icon="trash-2"
                tone="danger"
                size="sm"
                title="Eliminar animal"
                subtitle="Solo para un registro cargado por error. No se puede deshacer."
                onClose={() => setModal(null)}
                footer={
                  <>
                    <Button
                      variant="secondary"
                      iconLeft={<Icon name="x" size={16} />}
                      onClick={() => setModal(null)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      variant="danger"
                      iconLeft={<Icon name="trash-2" size={16} />}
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
                  </>
                }
              >
                <p className="m-0 text-md text-foreground">
                  ¿Seguro que quieres eliminar <strong>{modal.row.nombre}</strong> ({modal.row.id})
                  del registro? Úsalo solo si lo cargaste por error: también quita su venta del
                  estado de resultados. Si el animal salió del hato, usa «Dar de baja».
                </p>
              </ModalShell>
            )}

            {modal.kind === 'exit' && (
              <ExitAnimalModal
                animal={modal.row}
                onCancel={() => setModal(null)}
                onConfirm={async (exit) => {
                  try {
                    await registerExit(modal.row._uuid, exit)
                    setModal(null)
                    setRefreshTrigger((n) => n + 1)
                    showToast(`${modal.row.nombre} dado de baja`)
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : String(e), 'error')
                  }
                }}
              />
            )}

            {modal.kind === 'revert' && (
              <ModalShell
                icon="undo-2"
                tone="warning"
                size="sm"
                title="Revertir baja"
                subtitle="Vuelve al hato activo."
                onClose={() => setModal(null)}
                footer={
                  <>
                    <Button
                      variant="secondary"
                      iconLeft={<Icon name="x" size={16} />}
                      onClick={() => setModal(null)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      variant="primary"
                      iconLeft={<Icon name="check" size={16} />}
                      onClick={async () => {
                        try {
                          await revertExit(modal.row._uuid)
                          setModal(null)
                          setRefreshTrigger((n) => n + 1)
                          showToast(`Baja de ${modal.row.nombre} revertida`)
                        } catch (e) {
                          showToast(e instanceof Error ? e.message : String(e), 'error')
                        }
                      }}
                    >
                      Revertir baja
                    </Button>
                  </>
                }
              >
                <p className="m-0 text-md text-foreground">
                  ¿Revertir la baja de <strong>{modal.row.nombre}</strong> ({modal.row.id})? Se
                  borran el motivo, el valor de la venta y la fecha de la baja.
                </p>
              </ModalShell>
            )}

            {modal.kind === 'bulk-delete' && (
              <ModalShell
                icon="trash-2"
                tone="danger"
                size="sm"
                title={`Eliminar ${selectedIds.size} ${selectedIds.size === 1 ? 'animal' : 'animales'}`}
                subtitle="Esta acción no se puede deshacer."
                onClose={() => setModal(null)}
                footer={
                  <>
                    <Button
                      variant="secondary"
                      iconLeft={<Icon name="x" size={16} />}
                      onClick={() => setModal(null)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      variant="danger"
                      iconLeft={<Icon name="trash-2" size={16} />}
                      disabled={bulkDeleting}
                      onClick={confirmBulkDelete}
                    >
                      {bulkDeleting ? 'Eliminando…' : 'Eliminar'}
                    </Button>
                  </>
                }
              >
                <p className="m-0 text-md text-foreground">
                  ¿Seguro que quieres eliminar <strong>{selectedIds.size}</strong>{' '}
                  {selectedIds.size === 1 ? 'animal' : 'animales'} del registro?
                </p>
              </ModalShell>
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
            className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-6 bg-primary-900/40"
            onClick={() => setNoteModal(null)}
          >
            <ModalShell
              icon="sticky-note"
              size="sm"
              title="Notas"
              subtitle={`${noteModal.id} · ${noteModal.nombre}`}
              onClose={() => setNoteModal(null)}
              footer={
                <>
                  <Button
                    variant="secondary"
                    iconLeft={<Icon name="x" size={16} />}
                    onClick={() => setNoteModal(null)}
                  >
                    Cancelar
                  </Button>
                  <Button
                    variant="primary"
                    iconLeft={<Icon name="save" size={16} />}
                    disabled={savingNote}
                    onClick={saveNote}
                  >
                    {savingNote ? 'Guardando…' : 'Guardar'}
                  </Button>
                </>
              }
            >
              <div className="flex flex-col gap-2">
                <textarea
                  autoFocus
                  maxLength={500}
                  value={editNoteText}
                  onChange={(e) => {
                    setEditNoteText(e.target.value)
                    setNoteError(null)
                  }}
                  rows={1}
                  aria-label="Nota del animal"
                  className="w-full px-3 py-2.5 border border-border rounded-lg text-md text-foreground bg-white placeholder:text-placeholder transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring resize-none field-sizing-content min-h-10 max-md:rounded-xl max-md:px-3.5 max-md:text-base"
                  placeholder="Escribe una nota sobre este animal…"
                />
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">{editNoteText.length}/500</span>
                  {noteError && (
                    <span className="flex items-center gap-1 text-xs font-medium text-destructive-900">
                      <Icon name="circle-alert" size={14} />
                      {noteError}
                    </span>
                  )}
                </div>
              </div>
            </ModalShell>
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
        <div className="fixed right-4 top-4 md:right-6 md:top-6 z-[200] pointer-events-none">
          <div
            className={cn(
              'flex items-center gap-2.5 px-4 py-3 rounded-lg shadow-lg text-md font-medium text-white animate-tc-fade-up',
              toast.kind === 'error' ? 'bg-destructive-900' : 'bg-primary',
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
