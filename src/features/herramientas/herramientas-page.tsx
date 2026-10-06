import React, { useState, useMemo, useEffect, useRef } from 'react'
import { ImportSpecTable, type ImportColumnSpec } from '@/components/shared/ImportSpecTable'
import { DECIMAL_LIMITS, parseDecimalInput } from '@/features/produccion/numbers'
import { colMinWidth } from '@/lib/tableWidths'
import { TextAction } from '@/components/ui/text-action'
import type { Condicion, Herramienta } from '@/features/herramientas/types'
import { Pagination } from '@/components/shared/Pagination'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { importHerramientas } from '@/features/herramientas/herramientasService'
import { logCsvActivity, logCsvImport } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { syncAfterImport } from '@/lib/afterImport'
import { ExportButton } from '@/components/shared/ExportButton'
import { ImportButton } from '@/components/shared/ImportButton'
import { readImportFile } from '@/lib/importFile'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import { useHerramientas } from '@/hooks/useHerramientas'
import { useActiveFacility } from '@/context/facility-context'
import { useStampImportFacility } from '@/hooks/useWriteFacility'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import { useRole } from '@/hooks/useRole'
import { EXPORT_ROLE_BLOCKED_MSG } from '@/lib/plan'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { AppLayout } from '@/components/layout/AppLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Chip } from '@/components/ui/chip'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { Input } from '@/components/ui/input'
import { NumberInput } from '@/components/ui/number-input'
import { Label } from '@/components/ui/label'
import { EmptyState } from '@/components/molecules/empty-state'
import { InputGroup } from '@/components/molecules/input-group'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { NativeSelect } from '@/components/molecules/native-select'
import { Notice } from '@/components/molecules/notice'
import { PageHeader } from '@/components/molecules/page-header'
import { cn } from '@/lib/utils'
import { ExpandableNote } from '@/components/shared/ExpandableNote'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { resolveFacilityIdCSV } from '@/features/animales/animalesService'
import type { Facility } from '@/features/facilities/types'

// ── Types ──────────────────────────────────────────────────────────────────
interface DateRangeFilter {
  from: string
  to: string
}
type ColFilterVal = string | string[] | DateRangeFilter | null
type FilterKind = 'text' | 'daterange' | 'multi'

type ModalState =
  | { kind: 'new' }
  | { kind: 'edit'; row: Herramienta }
  | { kind: 'delete'; row: Herramienta }
  | { kind: 'import' }

// ── Constants ──────────────────────────────────────────────────────────────
const TODAY = new Date().toISOString().split('T')[0]
const CONDICIONES: Condicion[] = ['Bueno', 'Regular', 'En mantenimiento', 'Fuera de servicio']
const CSV_HEADERS = [
  'ID',
  'Nombre',
  'Condicion',
  'UltimoMantenimiento',
  'CostoCompra',
  'CostoMantenimiento',
  'Notas',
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

function toCSV(rows: Herramienta[]) {
  const head = CSV_HEADERS.join(',')
  const body = rows
    .map((r) =>
      [
        r.id,
        r.nombre,
        r.condicion,
        r.ultimoMantenimiento,
        r.purchase_cost ?? '',
        r.maintenance_cost ?? '',
        r.notas,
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

// ── CondicionBadge ─────────────────────────────────────────────────────────
const CONDICION_META: Record<
  Condicion,
  { badge: 'success' | 'warning' | 'info' | 'error'; icon: string }
> = {
  Bueno: { badge: 'success', icon: 'circle-check' },
  Regular: { badge: 'warning', icon: 'triangle-alert' },
  'En mantenimiento': { badge: 'info', icon: 'settings' },
  'Fuera de servicio': { badge: 'error', icon: 'ban' },
}

function CondicionBadge({ value }: { value: Condicion }) {
  return <Badge tone={CONDICION_META[value].badge}>{value}</Badge>
}

// Design flags a tool as overdue after six months without maintenance.
const STALE_DAYS = 180

function daysSince(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return null
  return Math.floor((Date.now() - new Date(y, m - 1, d).getTime()) / 86_400_000)
}

function MaintenanceDate({ iso, inline }: { iso: string; inline?: boolean }) {
  const days = iso ? daysSince(iso) : null
  const stale = days !== null && days > STALE_DAYS
  return (
    <span className={cn('flex gap-x-2', inline ? 'items-center' : 'flex-col')}>
      <span className="text-sm tabular-nums">{fmtDate(iso)}</span>
      {days !== null && days >= 0 && (
        <span
          className={cn(
            'text-2xs font-semibold',
            stale ? 'text-warning-foreground' : 'text-muted-foreground',
          )}
        >
          hace {days} {days === 1 ? 'día' : 'días'}
        </span>
      )}
    </span>
  )
}

// Mobile: inputs are 48px high with a 12px radius.
const MOBILE_FIELD = 'max-md:h-12 max-md:rounded-xl max-md:text-base'
const TH_TEXT = 'text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground'

// ── FilterPopover ──────────────────────────────────────────────────────────
function FilterPopover({
  colLabel,
  kind,
  options = [],
  value,
  onChange,
  onClose,
}: {
  colLabel: string
  kind: FilterKind
  options?: string[]
  value: ColFilterVal
  onChange: (v: ColFilterVal) => void
  onClose: () => void
}) {
  const foot = (onClear: () => void) => (
    <div className="mt-1 flex justify-between border-t border-border pt-2">
      <Button
        variant="ghost"
        size="sm"
        iconLeft={<Icon name="eraser" size={14} />}
        onClick={onClear}
        className="text-muted-foreground"
      >
        Limpiar
      </Button>
      <Button
        variant="ghost"
        size="sm"
        iconLeft={<Icon name="check" size={14} />}
        onClick={onClose}
        className="text-accent"
      >
        Listo
      </Button>
    </div>
  )
  const baseBox =
    'absolute top-full left-0 mt-1.5 z-40 min-w-[220px] bg-white border border-border rounded-xl shadow-lg p-2.5 flex flex-col gap-1.5 normal-case tracking-normal'
  const ttl = cn(TH_TEXT, 'px-1.5 pt-1 pb-0.5')

  if (kind === 'text')
    return (
      <div className={baseBox}>
        <p className={ttl}>Contiene</p>
        <Input
          className="h-8 text-sm"
          autoFocus
          placeholder="Filtrar…"
          value={(value as string) || ''}
          onChange={(e) => onChange(e.target.value)}
        />
        {foot(() => onChange(''))}
      </div>
    )

  if (kind === 'daterange') {
    const v = (value as DateRangeFilter) || { from: '', to: '' }
    return (
      <div className={baseBox}>
        <p className={ttl}>Rango de fechas</p>
        <div className="flex flex-col gap-1.5">
          <Input
            className="h-8 text-sm"
            type="date"
            value={v.from}
            onChange={(e) => onChange({ ...v, from: e.target.value })}
          />
          <Input
            className="h-8 text-sm"
            type="date"
            value={v.to}
            onChange={(e) => onChange({ ...v, to: e.target.value })}
          />
        </div>
        {foot(() => onChange({ from: '', to: '' }))}
      </div>
    )
  }

  const sel = Array.isArray(value) ? value : []
  const toggle = (opt: string) =>
    onChange(sel.includes(opt) ? sel.filter((s) => s !== opt) : [...sel, opt])
  return (
    <div className={baseBox}>
      <p className={ttl}>{colLabel}</p>
      <div className="flex max-h-60 flex-col overflow-y-auto">
        {options.map((opt) => (
          <Checkbox
            key={opt}
            checked={sel.includes(opt)}
            onCheckedChange={() => toggle(opt)}
            label={opt}
            className="rounded-md px-2 py-1.5 hover:bg-muted"
          />
        ))}
      </div>
      {foot(() => onChange([]))}
    </div>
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
  filterValue: ColFilterVal
  onFilterChange: (col: string, v: ColFilterVal) => void
  openFilter: string | null
  setOpenFilter: (k: string | null) => void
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
  className,
}: ThSortableProps) {
  const isActive = sortKey === col
  const open = openFilter === col
  const hasFilter =
    filterKind &&
    ((filterKind === 'text' && !!filterValue) ||
      (filterKind === 'multi' && Array.isArray(filterValue) && filterValue.length > 0) ||
      (filterKind === 'daterange' &&
        filterValue != null &&
        ((filterValue as DateRangeFilter).from || (filterValue as DateRangeFilter).to)))

  return (
    <th
      className={cn(
        'border-b border-border bg-background text-left',
        colMinWidth(label, { kind: filterKind }),
        className,
      )}
    >
      <div className="relative inline-flex items-center gap-1 px-5 py-2.5">
        <button
          onClick={() => onSort(col)}
          className={cn(
            'inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap',
            TH_TEXT,
            'transition-colors duration-[120ms]',
            isActive ? 'text-primary' : 'hover:text-foreground',
          )}
        >
          {label}
          <span className="inline-flex flex-col text-[8px] leading-none">
            <span className={isActive && sortDir === 'asc' ? 'opacity-100' : 'opacity-40'}>▲</span>
            <span className={isActive && sortDir === 'desc' ? 'opacity-100' : 'opacity-40'}>▼</span>
          </span>
        </button>

        {filterKind && (
          <IconButton
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation()
              setOpenFilter(open ? null : col)
            }}
            aria-label={`Filtrar ${label}`}
            className={cn('size-6 rounded-md', hasFilter && 'bg-accent-100 text-accent')}
          >
            <Icon name="filter" size={13} strokeWidth={1.8} />
          </IconButton>
        )}

        {open && (
          <FilterPopover
            colLabel={label}
            kind={filterKind!}
            options={filterOpts}
            value={filterValue}
            onChange={(v) => onFilterChange(col, v)}
            onClose={() => setOpenFilter(null)}
          />
        )}
      </div>
    </th>
  )
}

// ── ImportCSVModal ─────────────────────────────────────────────────────────
/** Herramientas import columns that may be left empty; every other one is required. */
export const TOOL_OPTIONAL_COLS = ['Notas', 'Sede']

export const TOOL_SPECS: ImportColumnSpec[] = [
  {
    col: 'ID',
    required: !TOOL_OPTIONAL_COLS.includes('ID'),
    type: 'text',
    desc: 'Identificador único de la herramienta',
    ex: 'HER-016',
    note: 'No puede repetirse en el archivo ni existir ya en el sistema',
  },
  {
    col: 'Nombre',
    required: !TOOL_OPTIONAL_COLS.includes('Nombre'),
    type: 'text',
    desc: 'Nombre de la herramienta',
    ex: 'Tractor New Holland',
    note: null,
  },
  {
    col: 'Condicion',
    required: !TOOL_OPTIONAL_COLS.includes('Condicion'),
    type: 'option',
    desc: 'Estado de la herramienta',
    ex: 'Bueno',
    note: `Exactamente uno de: ${CONDICIONES.join(', ')}`,
  },
  {
    col: 'UltimoMantenimiento',
    required: !TOOL_OPTIONAL_COLS.includes('UltimoMantenimiento'),
    type: 'date',
    desc: 'Fecha del último mantenimiento',
    ex: '2026-04-01',
    note: 'Solo YYYY-MM-DD',
  },
  {
    col: 'CostoCompra',
    required: !TOOL_OPTIONAL_COLS.includes('CostoCompra'),
    type: 'number',
    desc: 'Costo de adquisición en COP',
    ex: '85000000',
    note: 'Número mayor o igual a 0, hasta 2 decimales. Escribe 0 si no tuvo costo',
  },
  {
    col: 'CostoMantenimiento',
    required: !TOOL_OPTIONAL_COLS.includes('CostoMantenimiento'),
    type: 'number',
    desc: 'Costo del último mantenimiento en COP',
    ex: '350000',
    note: 'Número mayor o igual a 0, hasta 2 decimales. Escribe 0 si no tuvo costo',
  },
  {
    col: 'Notas',
    required: !TOOL_OPTIONAL_COLS.includes('Notas'),
    type: 'text',
    desc: 'Observaciones sobre la herramienta',
    ex: 'Revisar el hidráulico',
    note: null,
  },
  {
    col: 'Sede',
    required: !TOOL_OPTIONAL_COLS.includes('Sede'),
    type: 'text',
    desc: 'Sede a la que pertenece la herramienta',
    ex: 'Bodega principal',
    note: 'Opcional — nombre exacto de una sede existente; vacía usa la sede activa',
  },
]

function ImportCSVModal({
  existingIds,
  facilities,
  onCancel,
  onImport,
}: {
  existingIds: string[]
  facilities: Pick<Facility, 'id' | 'name'>[]
  onCancel: () => void
  onImport: (rows: Herramienta[]) => Promise<void>
}) {
  const [stage, setStage] = useState<'drop' | 'preview'>('drop')
  const [parsed, setParsed] = useState<{
    filename: string
    valid: Herramienta[]
    invalid: Array<Herramienta & { _error: string; _line: number }>
    errors: string[]
  } | null>(null)
  const [drag, setDrag] = useState(false)
  const [importing, setImporting] = useState(false)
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
      const cId = idx('id')
      const cNom = idx('nombre')
      const cCond = idx('condicion')
      const cMant = idx('ultimomantenimiento')
      const cCompra = idx('costocompra')
      const cCostoMant = idx('costomantenimiento')
      const cNot = idx('notas')
      const cSede = idx('sede')
      const errors: string[] = []
      if (cId < 0) errors.push("Falta columna 'ID'.")
      if (cNom < 0) errors.push("Falta columna 'Nombre'.")
      if (cCond < 0) errors.push("Falta columna 'Condicion'.")
      if (cMant < 0) errors.push("Falta columna 'UltimoMantenimiento'.")
      if (cCompra < 0) errors.push("Falta columna 'CostoCompra'.")
      if (cCostoMant < 0) errors.push("Falta columna 'CostoMantenimiento'.")
      const seen = new Set(existingIds)
      const valid: Herramienta[] = []
      const invalid: Array<Herramienta & { _error: string; _line: number }> = []
      rows.slice(1).forEach((r, i) => {
        const id = (r[cId] || '').trim()
        const nombre = (r[cNom] || '').trim()
        const rawCond = cCond >= 0 ? (r[cCond] || '').trim() : ''
        const condicion = (CONDICIONES.includes(rawCond as Condicion) ? rawCond : '') as Condicion
        const ultimoMantenimiento = cMant >= 0 ? (r[cMant] || '').trim() : ''
        const rawCompra = cCompra >= 0 ? (r[cCompra] || '').trim() : ''
        const rawCostoMant = cCostoMant >= 0 ? (r[cCostoMant] || '').trim() : ''
        const purchaseCost = parseDecimalInput(rawCompra)
        const maintenanceCost = parseDecimalInput(rawCostoMant)
        const sedeRaw = cSede >= 0 ? (r[cSede] || '').trim() : ''
        const facilityId = resolveFacilityIdCSV(sedeRaw, facilities)
        const h: Herramienta = {
          _uuid: '',
          id,
          nombre,
          condicion,
          ultimoMantenimiento,
          purchase_cost: purchaseCost,
          maintenance_cost: maintenanceCost,
          notas: cNot >= 0 ? (r[cNot] || '').trim() : '',
          // Left undefined when the CSV has no "Sede" column or the cell is
          // blank: the caller fills it with the active facility, same as a
          // manual create (see importHerramientas in herramientasService.ts).
          facility: sedeRaw ? (facilityId ?? undefined) : undefined,
        }
        const rowErrors: string[] = []
        if (!id) rowErrors.push('Columna ID: vacío — requerido')
        else if (seen.has(id)) rowErrors.push('ID duplicado')
        if (!nombre) rowErrors.push('Columna Nombre: vacío — requerido')
        if (!rawCond) rowErrors.push('Columna Condicion: vacío — requerido')
        else if (!CONDICIONES.includes(rawCond as Condicion))
          rowErrors.push(
            `Columna Condicion: "${rawCond}" no reconocido — esperado: ${CONDICIONES.join(', ')}`,
          )
        if (!ultimoMantenimiento) rowErrors.push('Columna UltimoMantenimiento: vacío — requerido')
        const costProblem = (col: string, raw: string, n: number | null) => {
          if (!raw) rowErrors.push(`Columna ${col}: vacío — requerido. Escribe 0 si no tuvo costo`)
          else if (n === null || n < 0 || n > DECIMAL_LIMITS.money)
            rowErrors.push(
              `Columna ${col}: "${raw}" debe ser un número mayor o igual a 0, con hasta 2 decimales`,
            )
        }
        costProblem('CostoCompra', rawCompra, purchaseCost)
        costProblem('CostoMantenimiento', rawCostoMant, maintenanceCost)
        if (sedeRaw && facilityId === null)
          rowErrors.push(`Columna Sede: "${sedeRaw}" no coincide con ninguna sede`)
        if (rowErrors.length > 0) invalid.push({ ...h, _error: rowErrors.join('; '), _line: i + 2 })
        else {
          seen.add(id)
          valid.push(h)
        }
      })
      setParsed({ filename: file.name, valid, invalid, errors })
      setStage('preview')
    })
  }

  const template =
    CSV_HEADERS.join(',') +
    ',Sede' +
    '\nHER-016,Tractor New Holland,Bueno,2026-04-01,85000000,350000,,'

  return (
    <ModalFrame
      icon={<Icon name="arrow-down" size={18} />}
      title="Importar herramientas desde CSV o Excel"
      subtitle={
        <>
          Columnas requeridas: ID, Nombre, Condicion, UltimoMantenimiento, CostoCompra,
          CostoMantenimiento (0 si no tuvo costo) · opcional: Notas, Sede (nombre exacto de una sede
          existente; si se deja vacía se usa la sede activa).{' '}
          <TextAction
            icon={<Icon name="download" size={14} />}
            onClick={() => triggerDownload('plantilla_herramientas.csv', template)}
          >
            Descargar plantilla
          </TextAction>
        </>
      }
      onClose={onCancel}
      className="md:max-w-2xl"
      footer={
        <>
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
        </>
      }
    >
      <ImportSpecTable specs={TOOL_SPECS} className="mb-1" />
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
          <p className="mb-0.5 text-md font-semibold">Arrastra tu CSV o Excel aquí</p>
          <p className="text-sm text-muted-foreground">
            o <span className="font-semibold text-accent">selecciona un archivo</span> desde tu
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
          <div className="mb-3.5 rounded-lg border border-accent-100 bg-accent-50 px-3.5 py-3 text-xs text-accent-700">
            Archivo: <strong className="text-accent-600">{parsed.filename}</strong> ·{' '}
            <strong className="text-accent-600">{parsed.valid.length}</strong> filas listas ·{' '}
            <strong className="text-accent-600">{parsed.invalid.length}</strong> con errores
            {parsed.errors.map((e, i) => (
              <div key={i} className="mt-1 flex items-center gap-1 text-destructive-900">
                <Icon name="alert-triangle" size={12} />
                {e}
              </div>
            ))}
          </div>
          <div className="max-h-72 overflow-auto rounded-lg border border-border">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-border bg-background">
                  <th className={cn('px-2.5 py-2 text-left', TH_TEXT)}>#</th>
                  <th className={cn('px-2.5 py-2 text-left', TH_TEXT)}>Estado</th>
                  {CSV_HEADERS.map((h) => (
                    <th key={h} className={cn('whitespace-nowrap px-2.5 py-2 text-left', TH_TEXT)}>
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
                      'border-b border-muted last:border-0',
                      !r._ok && 'bg-destructive-100 text-destructive-900',
                    )}
                  >
                    <td className="px-2.5 py-1.5">{r._line || i + 2}</td>
                    <td className="whitespace-nowrap px-2.5 py-1.5">
                      {r._ok ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-success-foreground">
                          <Icon name="check" size={12} />
                          OK
                        </span>
                      ) : (
                        <span className="text-destructive-700">{r._error}</span>
                      )}
                    </td>
                    <td className="px-2.5 py-1.5 font-mono">{r.id}</td>
                    <td className="px-2.5 py-1.5">{r.nombre}</td>
                    <td className="px-2.5 py-1.5">{r.condicion}</td>
                    <td className="px-2.5 py-1.5">{r.ultimoMantenimiento}</td>
                    <td className="px-2.5 py-1.5 tabular-nums">{r.purchase_cost ?? '—'}</td>
                    <td className="px-2.5 py-1.5 tabular-nums">{r.maintenance_cost ?? '—'}</td>
                    <td className="px-2.5 py-1.5">{r.notas}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </ModalFrame>
  )
}

// ── HerramientaForm ────────────────────────────────────────────────────────
type HerramientaDraft = {
  id: string
  nombre: string
  condicion: Condicion
  ultimoMantenimiento: string
  notas: string
  purchase_cost: string
  maintenance_cost: string
}

function HerramientaForm({
  title,
  sub,
  initial,
  onCancel,
  onSave,
}: {
  title: string
  sub: string
  initial?: Herramienta
  onCancel: () => void
  onSave: (h: Herramienta) => void
}) {
  const [d, setD] = useState<HerramientaDraft>(() =>
    initial
      ? {
          ...initial,
          purchase_cost: String(initial.purchase_cost ?? ''),
          maintenance_cost: String(initial.maintenance_cost ?? ''),
        }
      : {
          id: '',
          nombre: '',
          condicion: 'Bueno',
          ultimoMantenimiento: '',
          notas: '',
          purchase_cost: '',
          maintenance_cost: '',
        },
  )
  const initialRef = useRef(d)
  const set = (k: keyof HerramientaDraft, v: string) => setD((p) => ({ ...p, [k]: v }))
  const valid =
    d.id.trim() &&
    d.nombre.trim() &&
    d.ultimoMantenimiento &&
    d.purchase_cost !== '' &&
    d.maintenance_cost !== ''
  const isDirty = JSON.stringify(d) !== JSON.stringify(initialRef.current)

  return (
    <ModalFrame
      icon={<Icon name="wrench" size={18} />}
      title={title}
      subtitle={sub}
      onClose={onCancel}
      className="md:max-w-[600px]"
      footer={
        <>
          <Button variant="secondary" iconLeft={<Icon name="x" size={15} />} onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            iconLeft={<Icon name="save" size={15} />}
            disabled={!valid || (!!initial && !isDirty)}
            onClick={() =>
              valid &&
              onSave({
                ...d,
                _uuid: initial?._uuid ?? '',
                purchase_cost: d.purchase_cost === '' ? null : Number(d.purchase_cost),
                maintenance_cost: d.maintenance_cost === '' ? null : Number(d.maintenance_cost),
              })
            }
          >
            Guardar
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <InputGroup label="ID" required>
          <Input
            className={cn('font-mono', MOBILE_FIELD)}
            placeholder="HER-016"
            value={d.id}
            onChange={(e) => set('id', e.target.value.toUpperCase())}
          />
        </InputGroup>
        <InputGroup label="Nombre" required>
          <Input
            className={MOBILE_FIELD}
            placeholder="Ej. Tractor John Deere"
            value={d.nombre}
            onChange={(e) => set('nombre', e.target.value)}
          />
        </InputGroup>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tool-condicion" required size="md" className="mb-0">
            Condición
          </Label>
          <NativeSelect
            id="tool-condicion"
            value={d.condicion}
            onChange={(e) => set('condicion', e.target.value as Condicion)}
          >
            {CONDICIONES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </NativeSelect>
        </div>
        <InputGroup label="Último mantenimiento" required>
          <Input
            className={MOBILE_FIELD}
            type="date"
            max={TODAY}
            value={d.ultimoMantenimiento}
            onChange={(e) => set('ultimoMantenimiento', e.target.value)}
          />
        </InputGroup>
        <InputGroup label="Costo de adquisición (COP)" required>
          <NumberInput
            className={MOBILE_FIELD}
            prefix="$"
            placeholder="Ej. 800000 o 800000,50"
            value={d.purchase_cost}
            onValueChange={(nv) => set('purchase_cost', nv)}
          />
        </InputGroup>
        <InputGroup label="Costo último mant. (COP)" required>
          <NumberInput
            className={MOBILE_FIELD}
            prefix="$"
            placeholder="Ej. 50000 o 50000,50"
            value={d.maintenance_cost}
            onValueChange={(nv) => set('maintenance_cost', nv)}
          />
        </InputGroup>
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <Label htmlFor="tool-notas" optional size="md" className="mb-0">
            Notas
          </Label>
          <textarea
            id="tool-notas"
            className={cn(
              'min-h-[76px] w-full resize-none rounded-lg border border-border bg-white px-3 py-2.5 text-md text-foreground',
              'placeholder:text-placeholder max-md:rounded-xl max-md:text-base',
              'transition-[border-color,box-shadow] duration-[120ms]',
              'focus:border-primary focus:outline-none focus:ring-[3px] focus:ring-ring',
            )}
            rows={2}
            placeholder="Observaciones opcionales…"
            value={d.notas}
            onChange={(e) => set('notas', e.target.value)}
          />
        </div>
      </div>
      <p className="mt-3 flex items-center gap-1 text-xs text-muted-foreground">
        <span className="font-medium text-accent">*</span> Los campos marcados con asterisco son
        obligatorios.
      </p>
    </ModalFrame>
  )
}

const fmtCOP = (v?: number | null) => (v != null ? `$${Number(v).toLocaleString('es-CO')}` : '—')

// ── HerramientasContent ────────────────────────────────────────────────────
function HerramientasContent() {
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
    herramientas: data,
    loading,
    error: fetchError,
    create,
    update,
    remove,
    refetch,
  } = useHerramientas()
  const [query, setQuery] = useState('')
  const [condFilter, setCond] = useState('all')
  const [costoMin, setCostoMin] = useState('')
  const [costoMax, setCostoMax] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [colFilters, setCols] = useState<Record<string, ColFilterVal>>({})
  const [openFilter, setOpenFilt] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<string | null>('nombre')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [modal, setModal] = useState<ModalState | null>(null)
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)

  const showToast = (text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ text, kind })
    setTimeout(() => setToast(null), 3000)
  }

  useEffect(() => {
    setPage(1)
  }, [query, condFilter, costoMin, costoMax])

  const setColFilter = (col: string, val: ColFilterVal) => setCols((f) => ({ ...f, [col]: val }))
  const clearAll = () => {
    setCols({})
    setQuery('')
    setCond('all')
    setCostoMin('')
    setCostoMax('')
  }

  const filtered = useMemo(() => {
    let rows = [...data]
    const q = query.trim().toLowerCase()
    if (q)
      rows = rows.filter((r) =>
        [r.id, r.nombre, r.condicion, fmtDate(r.ultimoMantenimiento), r.notas].some((v) =>
          v.toLowerCase().includes(q),
        ),
      )
    if (condFilter !== 'all') rows = rows.filter((r) => r.condicion === condFilter)

    Object.entries(colFilters).forEach(([col, val]) => {
      if (val === null || val === '' || (Array.isArray(val) && !val.length)) return
      if (col === 'nombre') {
        const v = String(val).toLowerCase()
        rows = rows.filter((r) => r.nombre.toLowerCase().includes(v))
      } else if (col === 'condicion') {
        if (Array.isArray(val) && val.length) rows = rows.filter((r) => val.includes(r.condicion))
      } else if (col === 'ultimoMantenimiento') {
        const df = val as DateRangeFilter
        rows = rows.filter((r) => {
          const d = r.ultimoMantenimiento || ''
          if (df.from && d < df.from) return false
          if (df.to && d > df.to) return false
          return true
        })
      }
    })

    if (sortKey) {
      rows = [...rows].sort((a, b) => {
        const r = a as unknown as Record<string, unknown>
        const s = b as unknown as Record<string, unknown>
        const isNum = ['purchase_cost', 'maintenance_cost'].includes(sortKey)
        const av = isNum ? Number(r[sortKey] ?? 0) : String(r[sortKey] || '').toLowerCase()
        const bv = isNum ? Number(s[sortKey] ?? 0) : String(s[sortKey] || '').toLowerCase()
        if (av < bv) return sortDir === 'asc' ? -1 : 1
        if (av > bv) return sortDir === 'asc' ? 1 : -1
        return 0
      })
    }
    if (costoMin !== '') rows = rows.filter((r) => (r.purchase_cost ?? 0) >= Number(costoMin))
    if (costoMax !== '') rows = rows.filter((r) => (r.purchase_cost ?? 0) <= Number(costoMax))
    return rows
  }, [data, query, condFilter, colFilters, sortKey, sortDir, costoMin, costoMax])

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)

  const onSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  const hasFilter = !!(
    query ||
    condFilter !== 'all' ||
    costoMin !== '' ||
    costoMax !== '' ||
    Object.values(colFilters).some(
      (v) =>
        v &&
        (Array.isArray(v)
          ? v.length
          : typeof v === 'object'
            ? (v as DateRangeFilter).from || (v as DateRangeFilter).to
            : v),
    )
  )

  const thProps = {
    sortKey,
    sortDir,
    onSort,
    onFilterChange: setColFilter,
    openFilter,
    setOpenFilter: setOpenFilt,
  }

  if (loading)
    return <div className="p-6 text-sm text-muted-foreground">Cargando herramientas…</div>
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  const countOf = (c: Condicion) => data.filter((r) => r.condicion === c).length
  const toggleCond = (c: Condicion) => setCond(condFilter === c ? 'all' : c)

  const newTool = () => guard(() => setModal({ kind: 'new' }))

  const staleTools = data.filter(
    (r) => r.ultimoMantenimiento && (daysSince(r.ultimoMantenimiento) ?? 0) > STALE_DAYS,
  )
  const totalValue = filtered.reduce((sum, r) => sum + (r.purchase_cost ?? 0), 0)
  const totalMaintenance = filtered.reduce((sum, r) => sum + (r.maintenance_cost ?? 0), 0)
  const facilityName = (id?: string | null) =>
    id ? (facilities.find((f) => f.id === id)?.name ?? null) : null

  const emptyState = (
    <EmptyState
      icon={<Icon name="wrench" size={22} />}
      action={
        hasFilter && (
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
      <p className="text-base font-semibold text-foreground">Sin resultados</p>
      <p>No hay herramientas que coincidan con los filtros actuales.</p>
    </EmptyState>
  )

  return (
    <div className="space-y-4 p-4 md:space-y-6 md:p-6 lg:p-8">
      {openFilter && <div className="fixed inset-0 z-30" onClick={() => setOpenFilt(null)} />}

      <PageHeader
        title="Herramientas"
        subtitle="Gestiona el estado y mantenimiento del equipo agrícola."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ScopeBadge />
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
                        `herramientas_${new Date().toISOString().slice(0, 10)}.csv`,
                        toCSV(filtered),
                      )
                      showToast(`Exportadas ${filtered.length} filas a CSV`)
                      logCsvActivity('exportacion', 'herramientas', filtered.length)
                    } finally {
                      setExportBusy(false)
                    }
                  }
                  // Same request/check/consume flow for every role, admin
                  // included: an admin auto-approving their own request
                  // skipped the backend's actual approval gate (audit 2.13
                  // follow-up).
                  setExportBusy(true)
                  const { approved, id } = await checkExportApproval('herramientas')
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
                iconLeft={<Icon name="plus" size={15} />}
                className="max-md:hidden"
                onClick={newTool}
              >
                Nueva herramienta
              </Button>
            )}
          </div>
        }
      />

      {/* Condition cards act as filters (desktop) */}
      <div className="hidden grid-cols-4 gap-4 md:grid">
        {CONDICIONES.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={condFilter === c}
            onClick={() => toggleCond(c)}
            className={cn(
              'flex cursor-pointer flex-col gap-2.5 rounded-xl border bg-white px-[18px] py-4 text-left',
              'transition-[border-color,box-shadow] duration-[120ms]',
              'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
              condFilter === c
                ? 'border-primary shadow-[0_0_0_3px_rgba(27,67,50,0.12)]'
                : 'border-border hover:border-border-strong',
            )}
          >
            <span className="flex w-full items-center justify-between">
              <Badge tone={CONDICION_META[c].badge}>{c}</Badge>
              <span className="text-muted-foreground">
                <Icon name={CONDICION_META[c].icon} size={18} />
              </span>
            </span>
            <span className="tc-kpi text-foreground">{countOf(c)}</span>
          </button>
        ))}
      </div>

      {/* Condition chips (mobile) */}
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 md:hidden">
        <Chip active={condFilter === 'all'} count={data.length} onClick={() => setCond('all')}>
          Todas
        </Chip>
        {CONDICIONES.map((c) => (
          <Chip key={c} active={condFilter === c} count={countOf(c)} onClick={() => toggleCond(c)}>
            {c}
          </Chip>
        ))}
      </div>

      {staleTools.length > 0 && (
        <Notice tone="warning" icon={<Icon name="clock" size={16} />}>
          <strong>
            {staleTools.length}{' '}
            {staleTools.length === 1 ? 'herramienta lleva' : 'herramientas llevan'}
          </strong>{' '}
          más de 6 meses sin mantenimiento: {staleTools.map((r) => r.nombre).join(', ')}.
        </Notice>
      )}

      <section className="md:overflow-hidden md:rounded-xl md:border md:border-border md:bg-white">
        {/* Totals + search + cost range */}
        <div className="flex flex-col gap-3 pb-4 md:flex-row md:flex-wrap md:items-center md:justify-between md:border-b md:border-border md:p-4">
          <p className="text-sm text-muted-foreground max-md:hidden">
            Valor total del equipo{' '}
            <strong className="font-semibold text-foreground">{fmtCOP(totalValue)}</strong> · costo
            de mantenimiento{' '}
            <strong className="font-semibold text-foreground">{fmtCOP(totalMaintenance)}</strong>
          </p>
          <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
            <div className="min-w-0 md:w-80">
              <Input
                className={MOBILE_FIELD}
                iconLeft={<Icon name="search" size={16} />}
                placeholder="Buscar herramienta, condición o notas…"
                value={query}
                onChange={(e) => setQuery((e.target as HTMLInputElement).value)}
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="whitespace-nowrap text-sm text-muted-foreground">Costo adq.:</span>
              <NumberInput
                className={cn('h-9 w-24 text-sm', MOBILE_FIELD)}
                placeholder="Mín"
                value={costoMin}
                onValueChange={(nv) => {
                  setCostoMin(nv)
                  setPage(1)
                }}
              />
              <span className="text-xs text-muted-foreground">—</span>
              <NumberInput
                className={cn('h-9 w-24 text-sm', MOBILE_FIELD)}
                placeholder="Máx"
                value={costoMax}
                onValueChange={(nv) => {
                  setCostoMax(nv)
                  setPage(1)
                }}
              />
            </div>
            <Button
              variant="secondary"
              iconLeft={<Icon name="x" size={15} />}
              disabled={!hasFilter}
              onClick={clearAll}
            >
              Limpiar filtros
            </Button>
          </div>
        </div>

        {/* Mobile card list */}
        <div className="space-y-3 md:hidden">
          {filtered.length === 0 && emptyState}
          {paginated.map((r) => (
            <div
              key={r._uuid}
              className={cn(
                'rounded-[14px] border border-border bg-white p-4',
                r.condicion === 'Fuera de servicio' &&
                  'border-destructive-300 bg-destructive-100/30',
              )}
            >
              <div className="flex items-start gap-3">
                <span className="flex size-[42px] shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                  <Icon name="wrench" size={18} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="inline-flex items-center gap-0 text-md font-semibold leading-snug text-foreground">
                    {r.nombre}
                    <DirtyIndicator isDirty={r._dirty} />
                  </p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {[r.id, facilityName(r.facility)].filter(Boolean).join(' · ')}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <CondicionBadge value={r.condicion} />
                    <MaintenanceDate iso={r.ultimoMantenimiento} inline />
                  </div>
                </div>
              </div>
              {hasActions && (
                <div className="mt-3 flex gap-2 border-t border-muted pt-3">
                  {canWrite && (
                    <Button
                      variant="secondary"
                      iconLeft={<Icon name="pencil" size={14} />}
                      className="flex-1"
                      onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                    >
                      Editar
                    </Button>
                  )}
                  {canDelete && (
                    <Button
                      variant="danger"
                      iconLeft={<Icon name="trash-2" size={14} />}
                      className="flex-1"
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
        </div>

        {/* Table — hidden on mobile */}
        <div className="hidden md:block">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 z-[35]">
                <tr>
                  <ThSortable
                    col="nombre"
                    label="Herramienta"
                    {...thProps}
                    filterKind="text"
                    filterValue={colFilters['nombre'] ?? null}
                  />
                  <ThSortable
                    col="condicion"
                    label="Condición"
                    {...thProps}
                    filterKind="multi"
                    filterOpts={CONDICIONES}
                    filterValue={colFilters['condicion'] ?? null}
                  />
                  <ThSortable
                    col="ultimoMantenimiento"
                    label="Último mant."
                    {...thProps}
                    filterKind="daterange"
                    filterValue={colFilters['ultimoMantenimiento'] ?? null}
                    className="hidden lg:table-cell"
                  />
                  <ThSortable
                    col="purchase_cost"
                    label="Costo compra"
                    {...thProps}
                    className="hidden lg:table-cell"
                    filterValue={null}
                  />
                  <ThSortable
                    col="maintenance_cost"
                    label="Costo mant."
                    {...thProps}
                    className="hidden xl:table-cell"
                    filterValue={null}
                  />
                  <th
                    className={cn(
                      colMinWidth('Notas'),
                      'hidden border-b border-border bg-background px-5 py-2.5 text-left lg:table-cell',
                      TH_TEXT,
                    )}
                  >
                    Notas
                  </th>
                  {hasActions && (
                    <th
                      className={cn(
                        'whitespace-nowrap border-b border-border bg-background px-5 py-2.5 text-right',
                        TH_TEXT,
                      )}
                    >
                      Acciones
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7}>{emptyState}</td>
                  </tr>
                )}
                {paginated.map((r) => (
                  <tr
                    key={r._uuid}
                    className={cn(
                      'border-b border-muted transition-colors duration-[120ms] last:border-0',
                      r.condicion === 'Fuera de servicio'
                        ? 'bg-destructive-100/30 hover:bg-destructive-100/60'
                        : 'hover:bg-background',
                    )}
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-muted text-muted-foreground">
                          <Icon name="wrench" size={16} />
                        </span>
                        <div className="min-w-0">
                          <p className="inline-flex items-center gap-0 text-sm font-semibold text-foreground">
                            {r.nombre}
                            <DirtyIndicator isDirty={r._dirty} />
                          </p>
                          <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                            {[r.id, facilityName(r.facility)].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <CondicionBadge value={r.condicion} />
                    </td>
                    <td className="hidden whitespace-nowrap px-5 py-3 lg:table-cell">
                      <MaintenanceDate iso={r.ultimoMantenimiento} />
                    </td>
                    <td className="hidden whitespace-nowrap px-5 py-3 text-sm font-medium tabular-nums lg:table-cell">
                      {fmtCOP(r.purchase_cost)}
                    </td>
                    <td className="hidden whitespace-nowrap px-5 py-3 text-sm tabular-nums text-muted-foreground xl:table-cell">
                      {fmtCOP(r.maintenance_cost)}
                    </td>
                    <td className="hidden max-w-[320px] px-5 py-3 lg:table-cell">
                      <ExpandableNote note={r.notas || null} />
                    </td>
                    {hasActions && (
                      <td className="whitespace-nowrap px-5 py-3 text-right">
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
                            onClick={() => guard(() => setModal({ kind: 'delete', row: r }))}
                          >
                            <Icon name="trash-2" size={15} />
                          </IconButton>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
        </div>
      </section>

      {/* Mobile FAB */}
      {canWrite && (
        <Button
          variant="primary"
          size="fab"
          iconLeft={<Icon name="plus" size={20} />}
          className="fixed bottom-[102px] right-4 z-20 md:hidden"
          onClick={newTool}
        >
          Nueva herramienta
        </Button>
      )}

      {/* Modals */}
      {modal?.kind === 'import' && (
        <ImportCSVModal
          existingIds={data.map((r) => r.id)}
          facilities={facilities}
          onCancel={() => setModal(null)}
          onImport={async (rows) => {
            try {
              const result = await importHerramientas(stampFacility(rows), facilityId)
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
                  `${result.created} ${result.created === 1 ? 'herramienta importada' : 'herramientas importadas'}`,
                )
              }
              logCsvImport('herramientas', result)
            } catch (e) {
              showToast(e instanceof Error ? e.message : 'Error al importar', 'error')
            }
          }}
        />
      )}
      {modal?.kind === 'new' && (
        <HerramientaForm
          title="Nueva herramienta"
          sub="Completa los datos de la herramienta a registrar."
          onCancel={() => setModal(null)}
          onSave={async (h) => {
            try {
              await create(h)
              setModal(null)
              showToast(`${h.nombre} agregada`)
            } catch (e) {
              showToast(e instanceof Error ? e.message : String(e), 'error')
            }
          }}
        />
      )}
      {modal?.kind === 'edit' && (
        <HerramientaForm
          title={`Editar — ${modal.row.nombre}`}
          sub="Modifica los campos y guarda los cambios."
          initial={modal.row}
          onCancel={() => setModal(null)}
          onSave={async (h) => {
            try {
              await update(h)
              setModal(null)
              showToast(`${h.nombre} actualizada`)
            } catch (e) {
              showToast(e instanceof Error ? e.message : String(e), 'error')
            }
          }}
        />
      )}
      {modal?.kind === 'delete' && (
        <ModalFrame
          mobile="dialog"
          size="sm"
          icon={<Icon name="trash-2" size={18} />}
          iconTone="danger"
          title="Eliminar herramienta"
          subtitle="Esta acción no se puede deshacer."
          onClose={() => setModal(null)}
          footer={
            <>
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
                onClick={async () => {
                  try {
                    await remove(modal.row._uuid)
                    setModal(null)
                    showToast(`${modal.row.nombre} eliminada`)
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
          <p className="text-md">
            ¿Seguro que quieres eliminar <strong>{modal.row.nombre}</strong> ({modal.row.id}) del
            registro?
          </p>
        </ModalFrame>
      )}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}
      {pastDueModal && <PastDueModal onClose={() => setPastDueModal(false)} />}
      {showExportReq && (
        <ExportRequestModal
          module="herramientas"
          rowCount={filtered.length}
          onClose={() => setShowExportReq(false)}
        />
      )}

      {/* Toast */}
      {toast && (
        <div className="pointer-events-none fixed right-6 top-6 z-[200]">
          <div
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-4 py-3 text-sm text-white shadow-lg',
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
export function HerramientasPage() {
  return (
    <AppLayout activeNav="herramientas">
      <HerramientasContent />
    </AppLayout>
  )
}
