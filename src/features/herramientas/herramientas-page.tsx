import React, { useState, useMemo, useEffect, useRef } from 'react'
import { TextAction } from '@/components/ui/text-action'
import { createPortal } from 'react-dom'
import type { Condicion, Herramienta } from '@/features/herramientas/types'
import { Pagination } from '@/components/shared/Pagination'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { importHerramientas } from '@/features/herramientas/herramientasService'
import { logCsvActivity } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import { useHerramientas } from '@/hooks/useHerramientas'
import { useActiveFacility } from '@/context/facility-context'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import { useRole } from '@/hooks/useRole'
import { exportBlockedMessage } from '@/lib/plan'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { AppLayout } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'
import { ExpandableNote } from '@/components/shared/ExpandableNote'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { sanitizeDecimalTyping } from '@/features/herramientas/numbers'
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
const CSV_HEADERS = ['ID', 'Nombre', 'Condicion', 'UltimoMantenimiento', 'Notas']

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
      [r.id, r.nombre, r.condicion, r.ultimoMantenimiento, r.notas].map(csvEscape).join(','),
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
function CondicionBadge({ value }: { value: Condicion }) {
  const cls: Record<Condicion, string> = {
    Bueno: 'bg-success-100 text-success-foreground border-success-300',
    Regular: 'bg-accent-50 text-accent-900 border-accent-200',
    'En mantenimiento': 'bg-info-100 text-info-foreground border-info-300',
    'Fuera de servicio': 'bg-destructive-100 text-destructive-700 border-destructive-300',
  }
  return (
    <span
      className={cn(
        'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap',
        cls[value],
      )}
    >
      {value}
    </span>
  )
}

// ── SelectNative ───────────────────────────────────────────────────────────
function SelectNative({
  value,
  onChange,
  options,
  className,
}: {
  value: string
  onChange: (v: string) => void
  options: Array<{ label: string; value: string }>
  className?: string
}) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          'appearance-none w-full pl-3 pr-8 border border-border rounded-lg text-sm text-foreground bg-card cursor-pointer',
          'focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring',
          'transition-[border-color,box-shadow] duration-[120ms]',
          className,
        )}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
        <Icon name="chevron-down" size={14} />
      </span>
    </div>
  )
}

// ── FilterPopover ──────────────────────────────────────────────────────────
const inputCls =
  'w-full h-8 px-2.5 text-xs border border-border rounded-md focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'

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
    <div className="flex justify-between border-t border-border pt-2 mt-1">
      <button
        onClick={onClear}
        className="text-xs font-semibold text-muted-foreground px-1.5 py-1 rounded hover:bg-muted cursor-pointer"
      >
        Limpiar
      </button>
      <button
        onClick={onClose}
        className="text-xs font-semibold text-accent px-1.5 py-1 rounded hover:bg-muted cursor-pointer"
      >
        Listo
      </button>
    </div>
  )
  const baseBox =
    'absolute top-full left-0 mt-1.5 z-40 min-w-[220px] bg-card border border-border rounded-md shadow-lg p-2.5 flex flex-col gap-1.5'
  const ttl =
    'text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground px-1.5 pt-1 pb-0.5'

  if (kind === 'text')
    return (
      <div className={baseBox}>
        <p className={ttl}>Contiene</p>
        <input
          autoFocus
          placeholder="Filtrar…"
          value={(value as string) || ''}
          onChange={(e) => onChange(e.target.value)}
          className={inputCls}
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
          <input
            type="date"
            value={v.from}
            onChange={(e) => onChange({ ...v, from: e.target.value })}
            className={inputCls}
          />
          <input
            type="date"
            value={v.to}
            onChange={(e) => onChange({ ...v, to: e.target.value })}
            className={inputCls}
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
      <div className="max-h-60 overflow-y-auto flex flex-col">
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
    <th className={cn('bg-muted border-b border-border text-left', className)}>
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
          <button
            onClick={(e) => {
              e.stopPropagation()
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
      const cId = idx('id')
      const cNom = idx('nombre')
      const cCond = idx('condicion')
      const cMant = idx('ultimomantenimiento')
      const cNot = idx('notas')
      const cSede = idx('sede')
      const errors: string[] = []
      if (cId < 0) errors.push("Falta columna 'ID'.")
      if (cNom < 0) errors.push("Falta columna 'Nombre'.")
      if (cCond < 0) errors.push("Falta columna 'Condicion'.")
      if (cMant < 0) errors.push("Falta columna 'UltimoMantenimiento'.")
      const seen = new Set(existingIds)
      const valid: Herramienta[] = []
      const invalid: Array<Herramienta & { _error: string; _line: number }> = []
      rows.slice(1).forEach((r, i) => {
        const id = (r[cId] || '').trim()
        const nombre = (r[cNom] || '').trim()
        const rawCond = cCond >= 0 ? (r[cCond] || '').trim() : ''
        const condicion = (CONDICIONES.includes(rawCond as Condicion) ? rawCond : '') as Condicion
        const ultimoMantenimiento = cMant >= 0 ? (r[cMant] || '').trim() : ''
        const sedeRaw = cSede >= 0 ? (r[cSede] || '').trim() : ''
        const facilityId = resolveFacilityIdCSV(sedeRaw, facilities)
        const h: Herramienta = {
          _uuid: '',
          id,
          nombre,
          condicion,
          ultimoMantenimiento,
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
    }
    reader.readAsText(file)
  }

  const template =
    CSV_HEADERS.join(',') + ',Sede' + '\nHER-016,Tractor New Holland,Bueno,2026-04-01,,'

  return (
    <div
      className="bg-card shadow-xl w-full h-full md:rounded-xl md:max-w-2xl md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
          Importar herramientas desde CSV
        </h2>
        <p className="text-sm text-muted-foreground">
          Columnas requeridas: ID, Nombre, Condicion, UltimoMantenimiento · opcional: Notas, Sede
          (nombre exacto de una sede existente; si se deja vacía se usa la sede activa).{' '}
          <TextAction onClick={() => triggerDownload('plantilla_herramientas.csv', template)}>
            Descargar plantilla
          </TextAction>
        </p>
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
            <div className="border border-border rounded-md overflow-hidden max-h-72 overflow-y-auto">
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
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        {r._ok ? (
                          <span className="inline-flex items-center gap-1 text-green-700 font-semibold">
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
                      <td className="px-2.5 py-1.5">{r.notas}</td>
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
              className={fldCls}
              placeholder="HER-016"
              value={d.id}
              onChange={(e) => set('id', e.target.value.toUpperCase())}
            />,
            true,
          )}
          {row(
            'Nombre',
            <input
              className={fldCls}
              placeholder="Ej. Tractor John Deere"
              value={d.nombre}
              onChange={(e) => set('nombre', e.target.value)}
            />,
            true,
          )}
          {row(
            'Condición',
            <div className="relative">
              <select
                value={d.condicion}
                onChange={(e) => set('condicion', e.target.value as Condicion)}
                className={cn(fldCls, 'appearance-none pr-8 cursor-pointer')}
              >
                {CONDICIONES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                <Icon name="chevron-down" size={14} />
              </span>
            </div>,
            true,
          )}
          {row(
            'Último mantenimiento',
            <input
              className={fldCls}
              type="date"
              max={TODAY}
              value={d.ultimoMantenimiento}
              onChange={(e) => set('ultimoMantenimiento', e.target.value)}
            />,
            true,
          )}
          {row(
            'Costo de adquisición (COP)',
            <input
              className={fldCls}
              type="text"
              inputMode="decimal"
              placeholder="Ej. 800000 o 800000,50"
              value={d.purchase_cost}
              onChange={(e) => set('purchase_cost', sanitizeDecimalTyping(e.target.value))}
            />,
            true,
          )}
          {row(
            'Costo último mant. (COP)',
            <input
              className={fldCls}
              type="text"
              inputMode="decimal"
              placeholder="Ej. 50000 o 50000,50"
              value={d.maintenance_cost}
              onChange={(e) => set('maintenance_cost', sanitizeDecimalTyping(e.target.value))}
            />,
            true,
          )}
          <div className="col-span-2 flex flex-col gap-1.5">
            <label className={lblCls}>
              Notas <span className="font-normal text-muted-foreground/70">(opcional)</span>
            </label>
            <textarea
              className="w-full px-3 py-2 border border-border rounded-md text-sm text-foreground bg-card resize-none transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring field-sizing-content min-h-9.5"
              rows={1}
              placeholder="Observaciones opcionales…"
              value={d.notas}
              onChange={(e) => set('notas', e.target.value)}
            />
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
              _uuid: initial?._uuid ?? '',
              purchase_cost: d.purchase_cost === '' ? null : Number(d.purchase_cost),
              maintenance_cost: d.maintenance_cost === '' ? null : Number(d.maintenance_cost),
            })
          }
        >
          Guardar
        </Button>
      </div>
    </>
  )
}

const fmtCOP = (v?: number | null) => (v != null ? `$${Number(v).toLocaleString('es-CO')}` : '—')

// ── HerramientasContent ────────────────────────────────────────────────────
function HerramientasContent() {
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

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
      {openFilter && <div className="fixed inset-0 z-30" onClick={() => setOpenFilt(null)} />}

      {/* Page header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Herramientas</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Gestiona el estado y mantenimiento del equipo agrícola.
          </p>
        </div>
        <ScopeBadge />
      </div>

      {/* ── Sticky search + table ──────────────────────────────────────────── */}
      <div className="flex flex-col gap-4">
        {/* Search + actions */}
        <div className="flex flex-col gap-2 min-[900px]:flex-row min-[900px]:items-center min-[900px]:justify-between w-full">
          <div className="flex-1 min-w-0 min-[900px]:min-w-[240px] min-[900px]:max-w-[400px]">
            <Input
              iconLeft={<Icon name="search" size={16} />}
              placeholder="Buscar herramienta, condición o notas…"
              value={query}
              onChange={(e) => setQuery((e.target as HTMLInputElement).value)}
            />
          </div>
          <div className="flex items-center gap-2 flex-wrap flex-shrink-0">
            {canImport && canImportCsv && (
              <Button
                variant="secondary"
                size="md"
                iconLeft={<Icon name="upload" size={15} />}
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
                iconLeft={<Icon name="download" size={15} />}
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
              >
                <span className="hidden sm:inline">Exportar CSV</span>
              </Button>
            )}
            <Button
              variant="secondary"
              size="md"
              iconLeft={<Icon name="x" size={15} />}
              className="flex-1 sm:flex-none justify-center"
              disabled={!hasFilter}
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
                <span className="hidden sm:inline">Nueva herramienta</span>
              </Button>
            )}
          </div>
        </div>
        {/* Condition + cost filters */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-[200px]">
            <SelectNative
              value={condFilter}
              onChange={setCond}
              className="h-9"
              options={[
                { value: 'all', label: 'Todas las condiciones' },
                ...CONDICIONES.map((c) => ({ value: c, label: c })),
              ]}
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground whitespace-nowrap">Costo adq.:</span>
            <input
              type="text"
              inputMode="decimal"
              placeholder="Mín"
              value={costoMin}
              onChange={(e) => {
                setCostoMin(sanitizeDecimalTyping(e.target.value))
                setPage(1)
              }}
              className="w-24 h-9 px-2 border border-border rounded-lg text-sm focus:outline-none focus:border-primary bg-card"
            />
            <span className="text-xs text-muted-foreground">—</span>
            <input
              type="text"
              inputMode="decimal"
              placeholder="Máx"
              value={costoMax}
              onChange={(e) => {
                setCostoMax(sanitizeDecimalTyping(e.target.value))
                setPage(1)
              }}
              className="w-24 h-9 px-2 border border-border rounded-lg text-sm focus:outline-none focus:border-primary bg-card"
            />
          </div>
        </div>

        {/* Mobile card list */}
        <div className="md:hidden space-y-3">
          {filtered.length === 0 && (
            <div className="py-12 px-5 text-center text-sm text-muted-foreground">
              <p className="text-base font-semibold text-muted-foreground mb-1">Sin resultados</p>
              <p>No hay herramientas que coincidan con los filtros actuales.</p>
              {hasFilter && (
                <Button variant="ghost" size="sm" className="mt-3" onClick={clearAll}>
                  Limpiar filtros
                </Button>
              )}
            </div>
          )}
          {paginated.map((r) => (
            <div
              key={r._uuid}
              className={cn(
                'bg-card border border-border rounded-lg p-4',
                r.condicion === 'Fuera de servicio' &&
                  'border-destructive-300 bg-destructive-100/30',
              )}
            >
              <div className="mb-3">
                <p className="font-semibold text-foreground text-sm leading-snug inline-flex items-center gap-0">
                  {r.nombre}
                  <DirtyIndicator isDirty={r._dirty} />
                </p>
                <p className="text-xs text-muted-foreground font-mono mt-0.5">{r.id}</p>
              </div>
              <div className="mb-3">
                <CondicionBadge value={r.condicion} />
              </div>
              {hasActions && (
                <div className="flex gap-2 border-t border-border pt-3">
                  {canWrite && (
                    <button
                      onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                      className="flex-1 h-8 rounded-md inline-flex items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground bg-muted hover:bg-border transition-colors duration-[120ms] cursor-pointer"
                    >
                      <Icon name="pencil" size={14} /> Editar
                    </button>
                  )}
                  {canDelete && (
                    <button
                      onClick={() => guard(() => setModal({ kind: 'delete', row: r }))}
                      className="flex-1 h-8 rounded-md inline-flex items-center justify-center gap-1.5 text-xs font-medium text-destructive bg-destructive-100 hover:bg-destructive-200 transition-colors duration-[120ms] cursor-pointer"
                    >
                      <Icon name="trash-2" size={14} /> Eliminar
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
        </div>

        {/* Table — hidden on mobile */}
        <div className="hidden md:block bg-card border border-border rounded-lg shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 z-[35]">
                <tr>
                  <ThSortable
                    col="nombre"
                    label="Nombre"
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
                    label="Último mantenimiento"
                    {...thProps}
                    filterKind="daterange"
                    filterValue={colFilters['ultimoMantenimiento'] ?? null}
                    className="hidden lg:table-cell"
                  />
                  <th className="bg-muted border-b border-border text-left px-4 py-3.5 text-xs font-semibold text-muted-foreground hidden lg:table-cell">
                    Notas
                  </th>
                  <ThSortable
                    col="purchase_cost"
                    label="Costo adq."
                    {...thProps}
                    className="hidden lg:table-cell"
                    filterValue={null}
                  />
                  <th className="bg-muted border-b border-border text-left px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap hidden xl:table-cell">
                    Sede
                  </th>
                  {hasActions && (
                    <th className="bg-muted border-b border-border text-right px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                      Acciones
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={5}>
                      <div className="py-16 px-5 text-center text-sm text-muted-foreground">
                        <p className="text-base font-semibold text-muted-foreground mb-1">
                          Sin resultados
                        </p>
                        <p>No hay herramientas que coincidan con los filtros actuales.</p>
                        {hasFilter && (
                          <Button variant="ghost" size="sm" className="mt-3" onClick={clearAll}>
                            Limpiar filtros
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
                {paginated.map((r) => (
                  <tr
                    key={r._uuid}
                    className={cn(
                      'border-b border-border last:border-0 transition-colors duration-[120ms]',
                      r.condicion === 'Fuera de servicio'
                        ? 'bg-destructive-100/30 hover:bg-destructive-100/60'
                        : 'hover:bg-muted/50',
                    )}
                  >
                    <td className="px-4 py-3.5">
                      <p className="text-sm font-semibold text-foreground inline-flex items-center gap-0">
                        {r.nombre}
                        <DirtyIndicator isDirty={r._dirty} />
                      </p>
                      <p className="text-xs text-muted-foreground font-mono mt-0.5">{r.id}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <CondicionBadge value={r.condicion} />
                    </td>
                    <td className="px-4 py-3.5 text-sm whitespace-nowrap hidden lg:table-cell">
                      {fmtDate(r.ultimoMantenimiento)}
                    </td>
                    <td className="px-4 py-3.5 max-w-[320px] hidden lg:table-cell">
                      <ExpandableNote note={r.notas || null} />
                    </td>
                    <td className="hidden lg:table-cell px-4 py-3.5 text-sm text-right tabular-nums text-muted-foreground whitespace-nowrap">
                      {fmtCOP(r.purchase_cost)}
                    </td>
                    <td className="hidden xl:table-cell px-4 py-3.5 text-sm text-muted-foreground whitespace-nowrap">
                      {r.facility
                        ? (facilities.find((f) => f.id === r.facility)?.name ?? '—')
                        : '—'}
                    </td>
                    {hasActions && (
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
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
      </div>
      {/* end sticky section */}

      {/* Modals */}
      {modal &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center md:p-6 bg-primary-900/40"
            onClick={() => setModal(null)}
          >
            {modal.kind === 'import' && (
              <ImportCSVModal
                existingIds={data.map((r) => r.id)}
                facilities={facilities}
                onCancel={() => setModal(null)}
                onImport={async (rows) => {
                  try {
                    const result = await importHerramientas(rows, facilityId)
                    setModal(null)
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
                    logCsvActivity('importacion', 'herramientas', result.created)
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : 'Error al importar', 'error')
                  }
                }}
              />
            )}
            {modal.kind !== 'import' && (
              <div
                className="bg-card shadow-xl w-full h-full md:rounded-xl md:max-w-[560px] md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                {modal.kind === 'new' && (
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
                {modal.kind === 'edit' && (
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
                {modal.kind === 'delete' && (
                  <>
                    <div className="px-6 py-5 border-b border-border shrink-0">
                      <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">
                        Eliminar herramienta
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
                            showToast(`${modal.row.nombre} eliminada`)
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
              </div>
            )}
          </div>,
          document.body,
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
export function HerramientasPage() {
  return (
    <AppLayout activeNav="herramientas">
      <HerramientasContent />
    </AppLayout>
  )
}
