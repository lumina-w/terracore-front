import React, { useState, useMemo, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { Pagination } from '@/components/shared/Pagination'
import { AppLayout } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { Segmented, Segment } from '@/components/molecules/segmented'
import { cn } from '@/lib/utils'
import type { Insumo } from '@/features/insumos/types'
import { importInsumos } from '@/features/insumos/insumosService'
import { useInsumos } from '@/hooks/useInsumos'
import { useRole } from '@/hooks/useRole'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'

type StockLevel = 'OK' | 'Bajo' | 'Crítico'
type InsumoRow  = Insumo & { _stock: StockLevel }

interface RangeFilter     { min: string; max: string }
interface DateRangeFilter { from: string; to: string }
type ColFilterVal = string | string[] | RangeFilter | DateRangeFilter | null
type FilterKind   = 'text' | 'range' | 'daterange' | 'multi'

type ModalState =
  | { kind: 'new' }
  | { kind: 'edit';   row: Insumo }
  | { kind: 'delete'; row: Insumo }
  | { kind: 'stock';  row: Insumo }
  | { kind: 'import' }

// ── Constants ──────────────────────────────────────────────────────────────
const TODAY = new Date().toISOString().split('T')[0]
const CATEGORIAS    = ['Alimento', 'Medicamento', 'Vacuna', 'Fertilizante', 'Pesticida', 'Combustible', 'Forraje', 'Semillas', 'Limpieza', 'Suplementos', 'Otro']
const UNIDADES      = ['L', 'kg', 'unidad', 'saco', 'caja', 'g', 'ml']
const STOCK_LEVELS: StockLevel[] = ['Crítico', 'Bajo', 'OK']
const CSV_HEADERS   = ['ID', 'Nombre', 'Categoria', 'Cantidad', 'Minimo', 'Unidad', 'Proveedor', 'UltimaCompra']

function getStockLevel(cantidad: number, minimo: number): StockLevel {
  const c = Number(cantidad) || 0
  const m = Number(minimo)  || 0
  if (m <= 0) return c <= 0 ? 'Crítico' : 'OK'
  if (c <= m)       return 'Crítico'
  if (c <= m * 1.5) return 'Bajo'
  return 'OK'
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

function toCSV(rows: Insumo[]) {
  const head = CSV_HEADERS.join(',')
  const body = rows.map(r =>
    [r.id, r.nombre, r.categoria, r.cantidad, r.minimo, r.unidad, r.proveedor, r.ultimaCompra]
      .map(csvEscape).join(','),
  ).join('\n')
  return head + '\n' + body
}

function triggerDownload(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a); a.click(); document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function parseCSV(text: string): string[][] {
  const rows: string[][] = []; let cur: string[] = [], field = '', inQ = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++ } else inQ = false }
      else field += c
    } else {
      if (c === '"') inQ = true
      else if (c === ',') { cur.push(field); field = '' }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++
        cur.push(field); rows.push(cur); cur = []; field = ''
      } else field += c
    }
  }
  if (field.length || cur.length) { cur.push(field); rows.push(cur) }
  return rows.filter(r => r.some(x => x.trim()))
}

// ── CategoryPill ───────────────────────────────────────────────────────────
function CategoryPill({ value }: { value: string }) {
  const cls: Record<string, string> = {
    'Alimento':     'bg-primary-50 text-primary-700 border-primary-200',
    'Medicamento':  'bg-info-100 text-info-foreground border-info-300',
    'Vacuna':       'bg-blue-100 text-blue-700 border-blue-300',
    'Fertilizante': 'bg-success-100 text-success-foreground border-success-300',
    'Pesticida':    'bg-orange-100 text-orange-700 border-orange-300',
    'Combustible':  'bg-accent-50 text-accent-700 border-accent-200',
    'Forraje':      'bg-primary-50 text-primary-700 border-primary-200',
    'Semillas':     'bg-warning-100 text-warning-foreground border-warning-300',
    'Limpieza':     'bg-primary-100 text-primary-800 border-primary-200',
    'Suplementos':  'bg-muted text-muted-foreground border-border',
    'Otro':         'bg-muted text-muted-foreground border-border',
  }
  return (
    <span className={cn(
      'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap',
      cls[value] ?? 'bg-muted text-muted-foreground border-border',
    )}>
      {value}
    </span>
  )
}

// ── StockPill ──────────────────────────────────────────────────────────────
function StockPill({ level }: { level: StockLevel }) {
  return (
    <span className={cn(
      'inline-flex items-center px-1.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap',
      level === 'OK'      && 'bg-success-100 text-success-foreground border-success-300',
      level === 'Bajo'    && 'bg-warning-100 text-warning-foreground border-warning-300',
      level === 'Crítico' && 'bg-destructive-100 text-destructive-900 border-destructive-300',
    )}>
      {level}
    </span>
  )
}

// ── SelectNative ───────────────────────────────────────────────────────────
function SelectNative({ value, onChange, options, className }: {
  value: string
  onChange: (v: string) => void
  options: Array<{ label: string; value: string }>
  className?: string
}) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className={cn(
          'appearance-none w-full pl-3 pr-8 border border-border rounded-lg text-sm text-foreground bg-card cursor-pointer',
          'focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring',
          'transition-[border-color,box-shadow] duration-[120ms]',
          className,
        )}
      >
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
        <Icon name="chevron-down" size={14} />
      </span>
    </div>
  )
}

// ── FilterPopover ──────────────────────────────────────────────────────────
const inputCls = 'w-full h-8 px-2.5 text-xs border border-border rounded-md focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'

function FilterPopover({ colLabel, kind, options = [], value, onChange, onClose }: {
  colLabel: string
  kind: FilterKind
  options?: string[]
  value: ColFilterVal
  onChange: (v: ColFilterVal) => void
  onClose: () => void
}) {
  const foot = (onClear: () => void) => (
    <div className="flex justify-between border-t border-border pt-2 mt-1">
      <button onClick={onClear} className="text-xs font-semibold text-muted-foreground px-1.5 py-1 rounded hover:bg-muted cursor-pointer">
        Limpiar
      </button>
      <button onClick={onClose} className="text-xs font-semibold text-accent px-1.5 py-1 rounded hover:bg-muted cursor-pointer">
        Listo
      </button>
    </div>
  )
  const baseBox = 'absolute top-full left-0 mt-1.5 z-40 min-w-[220px] bg-card border border-border rounded-md shadow-lg p-2.5 flex flex-col gap-1.5'
  const ttl     = 'text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground px-1.5 pt-1 pb-0.5'

  if (kind === 'text') return (
    <div className={baseBox}>
      <p className={ttl}>Contiene</p>
      <input autoFocus placeholder="Filtrar…" value={(value as string) || ''}
        onChange={e => onChange(e.target.value)} className={inputCls} />
      {foot(() => onChange(''))}
    </div>
  )

  if (kind === 'range') {
    const v = (value as RangeFilter) || { min: '', max: '' }
    return (
      <div className={baseBox}>
        <p className={ttl}>Rango</p>
        <div className="flex gap-2">
          <input type="number" placeholder="Mín" value={v.min} onChange={e => onChange({ ...v, min: e.target.value })} className={inputCls} />
          <input type="number" placeholder="Máx" value={v.max} onChange={e => onChange({ ...v, max: e.target.value })} className={inputCls} />
        </div>
        {foot(() => onChange({ min: '', max: '' }))}
      </div>
    )
  }

  if (kind === 'daterange') {
    const v = (value as DateRangeFilter) || { from: '', to: '' }
    return (
      <div className={baseBox}>
        <p className={ttl}>Rango de fechas</p>
        <div className="flex flex-col gap-1.5">
          <input type="date" value={v.from} onChange={e => onChange({ ...v, from: e.target.value })} className={inputCls} />
          <input type="date" value={v.to}   onChange={e => onChange({ ...v, to: e.target.value })}   className={inputCls} />
        </div>
        {foot(() => onChange({ from: '', to: '' }))}
      </div>
    )
  }

  const sel    = Array.isArray(value) ? value : []
  const toggle = (opt: string) => onChange(sel.includes(opt) ? sel.filter(s => s !== opt) : [...sel, opt])
  return (
    <div className={baseBox}>
      <p className={ttl}>{colLabel}</p>
      <div className="max-h-60 overflow-y-auto flex flex-col">
        {options.map(opt => (
          <Checkbox key={opt} checked={sel.includes(opt)} onCheckedChange={() => toggle(opt)}
            label={opt} className="px-2 py-1.5 rounded-md hover:bg-muted" />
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
  numeric?: boolean
  className?: string
}

function ThSortable({
  col, label, sortKey, sortDir, onSort,
  filterKind, filterOpts, filterValue,
  onFilterChange, openFilter, setOpenFilter, numeric, className,
}: ThSortableProps) {
  const isActive = sortKey === col
  const open     = openFilter === col
  const hasFilter = filterKind && (
    (filterKind === 'text'      && !!filterValue) ||
    (filterKind === 'multi'     && Array.isArray(filterValue) && filterValue.length > 0) ||
    (filterKind === 'range'     && filterValue != null && ((filterValue as RangeFilter).min     || (filterValue as RangeFilter).max)) ||
    (filterKind === 'daterange' && filterValue != null && ((filterValue as DateRangeFilter).from || (filterValue as DateRangeFilter).to))
  )

  return (
    <th className={cn('bg-muted border-b border-border', numeric ? 'text-right' : 'text-left', className)}>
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
            <span className={isActive && sortDir === 'asc'  ? 'opacity-100' : 'opacity-40'}>▲</span>
            <span className={isActive && sortDir === 'desc' ? 'opacity-100' : 'opacity-40'}>▼</span>
          </span>
        </button>

        {filterKind && (
          <button
            onClick={e => { e.stopPropagation(); setOpenFilter(open ? null : col) }}
            aria-label={`Filtrar ${label}`}
            className={cn(
              'w-5 h-5 rounded inline-flex items-center justify-center cursor-pointer transition-colors duration-[120ms]',
              hasFilter ? 'text-accent bg-accent-100' : 'text-muted-foreground hover:bg-border hover:text-foreground',
            )}
          >
            <Icon name="filter" size={13} strokeWidth={1.8} />
          </button>
        )}

        {open && (
          <FilterPopover colLabel={label} kind={filterKind!} options={filterOpts}
            value={filterValue} onChange={v => onFilterChange(col, v)} onClose={() => setOpenFilter(null)} />
        )}
      </div>
    </th>
  )
}

// ── InsumoForm ─────────────────────────────────────────────────────────────
type InsumoDraft = {
  _uuid: string; id: string; nombre: string; categoria: string; cantidad: string; minimo: string
  unidad: string; proveedor: string; ultimaCompra: string; unit_cost: string
}

function InsumoForm({ title, sub, initial, onCancel, onSave }: {
  title: string; sub: string; initial?: Insumo
  onCancel: () => void; onSave: (a: Insumo) => void
}) {
  const [d, setD] = useState<InsumoDraft>(() =>
    initial
      ? { ...initial, cantidad: String(initial.cantidad), minimo: String(initial.minimo), unit_cost: String(initial.unit_cost ?? '') }
      : { _uuid: '', id: '', nombre: '', categoria: 'Forraje', cantidad: '', minimo: '', unidad: 'kg', proveedor: '', ultimaCompra: '', unit_cost: '' },
  )
  const initialRef = useRef(d)
  const set   = (k: keyof InsumoDraft, v: string) => setD(p => ({ ...p, [k]: v }))
  const valid = d.id.trim() && d.nombre.trim() && d.categoria && d.unidad && d.cantidad !== '' && d.minimo !== ''
  const isDirty = JSON.stringify(d) !== JSON.stringify(initialRef.current)

  const fldCls  = 'w-full h-[38px] px-3 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'
  const lblCls  = 'text-xs font-semibold text-muted-foreground'
  const row     = (lbl: string, children: React.ReactNode) => (
    <div className="flex flex-col gap-1.5"><label className={lblCls}>{lbl}</label>{children}</div>
  )
  const sel = (key: keyof InsumoDraft, opts: string[]) => (
    <div className="relative">
      <select value={d[key]} onChange={e => set(key, e.target.value)}
        className={cn(fldCls, 'appearance-none pr-8 cursor-pointer')}>
        {opts.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
        <Icon name="chevron-down" size={14} />
      </span>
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
          {row('ID',              <input className={fldCls} placeholder="INS-016" value={d.id}           onChange={e => set('id', e.target.value.toUpperCase())} />)}
          {row('Nombre',          <input className={fldCls} placeholder="Ej. Concentrado 18%" value={d.nombre}    onChange={e => set('nombre', e.target.value)} />)}
          {row('Categoría',       sel('categoria', CATEGORIAS))}
          {row('Unidad',          sel('unidad', UNIDADES))}
          {row('Cantidad',        <input className={fldCls} type="number" min="0" placeholder="100" value={d.cantidad}  onChange={e => set('cantidad', e.target.value)} />)}
          {row('Mínimo (alerta)', <input className={fldCls} type="number" min="0" placeholder="20"  value={d.minimo}    onChange={e => set('minimo', e.target.value)} />)}
          {row('Proveedor',       <input className={fldCls} placeholder="Ej. Solla" value={d.proveedor}  onChange={e => set('proveedor', e.target.value)} />)}
          {row('Última compra',   <input className={fldCls} type="date" max={TODAY} value={d.ultimaCompra}           onChange={e => set('ultimaCompra', e.target.value)} />)}
          {row('Costo unitario (COP)', <input className={fldCls} type="number" min="0" step="100" placeholder="Ej. 15000" value={d.unit_cost} onChange={e => set('unit_cost', e.target.value)} />)}
        </div>
      </div>
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>Cancelar</Button>
        <Button variant="primary" disabled={!valid || (!!initial && !isDirty)}
          onClick={() => valid && onSave({ ...d, categoria: d.categoria as Insumo['categoria'], cantidad: Number(d.cantidad) || 0, minimo: Number(d.minimo) || 0, unit_cost: d.unit_cost === '' ? null : Number(d.unit_cost) })}>
          Guardar
        </Button>
      </div>
    </>
  )
}

// ── StockAdjustForm ────────────────────────────────────────────────────────
function StockAdjustForm({ row, onCancel, onSave }: {
  row: Insumo
  onCancel: () => void
  onSave: (updated: Insumo, mov: { tipo: string; cant: number; nota: string }) => void
}) {
  const [tipo, setTipo] = useState<'entrada' | 'salida'>('entrada')
  const [cant, setCant] = useState('')
  const [nota, setNota] = useState('')
  const n          = Number(cant) || 0
  const newCantidad = tipo === 'entrada' ? row.cantidad + n : row.cantidad - n
  const valid      = n > 0 && newCantidad >= 0

  const fldCls = 'w-full h-[38px] px-3 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'
  const lblCls = 'text-xs font-semibold text-muted-foreground'

  return (
    <>
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">Ajustar stock — {row.nombre}</h2>
        <p className="text-sm text-muted-foreground">
          Stock actual: <strong>{row.cantidad} {row.unidad}</strong> · Mínimo: {row.minimo} {row.unidad}
        </p>
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
          <div className="col-span-2 flex flex-col gap-1.5">
            <label className={lblCls}>Tipo de movimiento</label>
            <Segmented value={tipo} onValueChange={v => setTipo(v as 'entrada' | 'salida')}>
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
            <label className={lblCls}>Cantidad ({row.unidad})</label>
            <input className={fldCls} type="number" min="0" placeholder="0"
              value={cant} onChange={e => setCant(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={lblCls}>Resultado</label>
            <input className={cn(fldCls, 'bg-muted cursor-not-allowed')} disabled
              value={newCantidad < 0 ? '—' : `${newCantidad} ${row.unidad}`} />
          </div>
          <div className="col-span-2 flex flex-col gap-1.5">
            <label className={lblCls}>Nota (opcional)</label>
            <input className={fldCls} placeholder="Ej. Compra a Solla, factura #1234"
              value={nota} onChange={e => setNota(e.target.value)} />
          </div>
        </div>
        {n > 0 && newCantidad < 0 && (
          <div className="mt-3 flex items-center gap-2 text-sm text-warning-foreground bg-warning-100 border border-warning-300 rounded-md px-3 py-2.5">
            <Icon name="triangle-alert" size={14} />
            La salida supera el stock disponible.
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>Cancelar</Button>
        <Button variant="primary" disabled={!valid}
          onClick={() => valid && onSave(
            { ...row, cantidad: newCantidad, ultimaCompra: tipo === 'entrada' ? new Date().toISOString().slice(0, 10) : row.ultimaCompra },
            { tipo, cant: n, nota },
          )}>
          Confirmar {tipo}
        </Button>
      </div>
    </>
  )
}

// ── ImportCSVModal ─────────────────────────────────────────────────────────
function ImportCSVModal({ existingIds, onCancel, onImport }: {
  existingIds: string[]
  onCancel: () => void
  onImport: (rows: Insumo[]) => void
}) {
  const [stage, setStage] = useState<'drop' | 'preview'>('drop')
  const [parsed, setParsed] = useState<{
    filename: string
    valid: Insumo[]
    invalid: Array<Insumo & { _error: string; _line: number }>
    errors: string[]
  } | null>(null)
  const [drag, setDrag] = useState(false)
  const fileRef = React.useRef<HTMLInputElement>(null)

  const handleFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result || '')
      const rows = parseCSV(text)
      if (rows.length < 2) {
        setParsed({ filename: file.name, valid: [], invalid: [], errors: ['El archivo está vacío o sin datos.'] })
        setStage('preview'); return
      }
      const norm = (s: string) => s.trim().toLowerCase().replace(/[áéíóú]/g, (m: string) => ({ á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u' } as Record<string, string>)[m] || m)
      const hdr  = rows[0].map(norm)
      const idx  = (n: string) => hdr.indexOf(norm(n))
      const cId  = idx('id'),    cNom = idx('nombre'),      cCat  = idx('categoria')
      const cCant = idx('cantidad'), cMin = idx('minimo'), cUni = idx('unidad')
      const cProv = idx('proveedor'), cFecha = idx('ultimacompra')
      const errors: string[] = []
      if (cId  < 0) errors.push("Falta columna 'ID'.")
      if (cNom < 0) errors.push("Falta columna 'Nombre'.")
      if (cCat < 0) errors.push("Falta columna 'Categoria'.")
      const seen = new Set(existingIds)
      const valid: Insumo[] = []
      const invalid: Array<Insumo & { _error: string; _line: number }> = []
      rows.slice(1).forEach((r, i) => {
        const id        = (r[cId]  || '').trim()
        const nombre    = (r[cNom] || '').trim()
        const categoria = cCat  >= 0 ? (r[cCat]   || '').trim() : ''
        const insumo: Insumo = {
          _uuid: '', id, nombre, categoria: categoria as Insumo['categoria'],
          cantidad:     cCant  >= 0 ? Number(String(r[cCant]  || '').replace(/[^\d.-]/g, '')) || 0 : 0,
          minimo:       cMin   >= 0 ? Number(String(r[cMin]   || '').replace(/[^\d.-]/g, '')) || 0 : 0,
          unidad:       cUni   >= 0 ? (r[cUni]   || 'unidad').trim() : 'unidad',
          proveedor:    cProv  >= 0 ? (r[cProv]  || '').trim() : '',
          ultimaCompra: cFecha >= 0 ? (r[cFecha] || '').trim() : '',
        }
        if (!id || !nombre || !categoria) invalid.push({ ...insumo, _error: 'Faltan campos requeridos', _line: i + 2 })
        else if (seen.has(id))            invalid.push({ ...insumo, _error: 'ID duplicado',              _line: i + 2 })
        else { seen.add(id); valid.push(insumo) }
      })
      setParsed({ filename: file.name, valid, invalid, errors })
      setStage('preview')
    }
    reader.readAsText(file)
  }

  const template = CSV_HEADERS.join(',') + '\nINS-100,Concentrado lechero 18%,Forraje,1500,500,kg,Solla,2026-04-07'

  return (
    <div className="bg-card shadow-xl w-full h-full md:rounded-xl md:max-w-2xl md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden"
      onClick={e => e.stopPropagation()}>
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">Importar insumos desde CSV</h2>
        <p className="text-sm text-muted-foreground">
          Columnas requeridas: {CSV_HEADERS.join(', ')}.{' '}
          <button onClick={() => triggerDownload('plantilla_insumos.csv', template)}
            className="text-accent font-semibold hover:underline cursor-pointer">
            Descargar plantilla
          </button>
        </p>
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1">
        {stage === 'drop' && (
          <div
            onClick={() => fileRef.current?.click()}
            onDragOver={e => { e.preventDefault(); setDrag(true) }}
            onDragLeave={() => setDrag(false)}
            onDrop={e => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) handleFile(f) }}
            className={cn(
              'border-[1.5px] border-dashed rounded-md py-10 px-5 text-center cursor-pointer',
              'transition-[border-color,background-color] duration-[120ms]',
              drag ? 'border-primary bg-primary-50' : 'border-border bg-muted hover:border-primary hover:bg-primary-50',
            )}
          >
            <Icon name="upload" size={28} className="mx-auto mb-2 text-muted-foreground" />
            <p className="font-semibold text-sm mb-0.5">Arrastra tu CSV aquí</p>
            <p className="text-xs text-muted-foreground">
              o <span className="text-accent font-semibold">selecciona un archivo</span> desde tu equipo
            </p>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f) }} />
          </div>
        )}
        {stage === 'preview' && parsed && (
          <>
            <div className="bg-accent-50 border border-accent-100 rounded-md px-3.5 py-3 text-xs text-accent-700 mb-3.5">
              Archivo: <strong className="text-accent-600">{parsed.filename}</strong>{' '}
              · <strong className="text-accent-600">{parsed.valid.length}</strong> filas listas{' '}
              · <strong className="text-accent-600">{parsed.invalid.length}</strong> con errores
              {parsed.errors.map((e, i) => <div key={i} className="mt-1 text-destructive-900">⚠ {e}</div>)}
            </div>
            <div className="border border-border rounded-md overflow-hidden max-h-72 overflow-y-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-muted border-b border-border">
                    <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold">#</th>
                    <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold">Estado</th>
                    {CSV_HEADERS.map(h => (
                      <th key={h} className="text-left px-2.5 py-2 text-muted-foreground font-semibold whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[
                    ...parsed.valid.map(r => ({ ...r, _ok: true,  _error: '', _line: 0 })),
                    ...parsed.invalid.map(r => ({ ...r, _ok: false })),
                  ].slice(0, 50).map((r, i) => (
                    <tr key={i} className={cn('border-b border-border last:border-0', !r._ok && 'bg-destructive-100 text-destructive-900')}>
                      <td className="px-2.5 py-1.5">{r._line || (i + 2)}</td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">{r._ok ? '✓ OK' : `✗ ${r._error}`}</td>
                      <td className="px-2.5 py-1.5 font-mono">{r.id}</td>
                      <td className="px-2.5 py-1.5">{r.nombre}</td>
                      <td className="px-2.5 py-1.5">{r.categoria}</td>
                      <td className="px-2.5 py-1.5">{r.cantidad}</td>
                      <td className="px-2.5 py-1.5">{r.minimo}</td>
                      <td className="px-2.5 py-1.5">{r.unidad}</td>
                      <td className="px-2.5 py-1.5">{r.proveedor}</td>
                      <td className="px-2.5 py-1.5">{r.ultimaCompra}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>Cancelar</Button>
        {stage === 'preview' && parsed && parsed.valid.length > 0 && (
          <Button variant="primary" onClick={() => onImport(parsed.valid)}>
            Importar {parsed.valid.length} {parsed.valid.length === 1 ? 'fila' : 'filas'}
          </Button>
        )}
      </div>
    </div>
  )
}

// ── InsumosContent ─────────────────────────────────────────────────────────
const fmtCOP = (v?: number | null) =>
  v != null ? `$${Number(v).toLocaleString('es-CO')}` : '—';

function InsumosContent() {
  const { canWrite, canDelete, canExport } = useRole()
  const { isBlocked } = useTrialGuard()
  const [blockModal, setBlockModal] = useState(false)
  const guard = (action: () => void) => { if (isBlocked) { setBlockModal(true); return } action() }
  const hasActions = canWrite || canDelete
  const { insumos: data, loading, error: fetchError, create, update, remove, refetch } = useInsumos()
  const [searchParams] = useSearchParams()
  const [query, setQuery]             = useState('')
  const [catFilter, setCat]           = useState('all')
  const [stockFilter, setStock]       = useState('all')
  const [costoMin, setCostoMin]       = useState('')
  const [costoMax, setCostoMax]       = useState('')
  const [page, setPage]               = useState(1)
  const [pageSize, setPageSize]       = useState(25)

  useEffect(() => {
    const f = searchParams.get('filter')
    if (f === 'stock_bajo') setStock('Bajo')
    else if (f === 'stock_low' || f === 'critico') setStock('Crítico')
  }, [])

  useEffect(() => { setPage(1) }, [query, catFilter, stockFilter, costoMin, costoMax])
  const [colFilters, setCols]         = useState<Record<string, ColFilterVal>>({})
  const [openFilter, setOpenFilt]     = useState<string | null>(null)
  const [sortKey, setSortKey]         = useState<string | null>('nombre')
  const [sortDir, setSortDir]         = useState<'asc' | 'desc'>('asc')
  const [modal, setModal]             = useState<ModalState | null>(null)
  const [toast, setToast]             = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)

  const showToast = (text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ text, kind }); setTimeout(() => setToast(null), 2400)
  }

  const setColFilter = (col: string, val: ColFilterVal) => setCols(f => ({ ...f, [col]: val }))
  const clearAll     = () => { setCols({}); setQuery(''); setCat('all'); setStock('all'); setCostoMin(''); setCostoMax('') }

  const kpis = useMemo(() => {
    const lvs = data.map(r => getStockLevel(r.cantidad, r.minimo))
    return {
      total:   data.length,
      ok:      lvs.filter(s => s === 'OK').length,
      bajo:    lvs.filter(s => s === 'Bajo').length,
      critico: lvs.filter(s => s === 'Crítico').length,
    }
  }, [data])

  const filtered = useMemo(() => {
    let rows: InsumoRow[] = data.map(r => ({ ...r, _stock: getStockLevel(r.cantidad, r.minimo) }))
    const q = query.trim().toLowerCase()
    if (q) rows = rows.filter(r =>
      [r.id, r.nombre, r.categoria, r.proveedor, r.unidad, String(r.cantidad), String(r.minimo), fmtDate(r.ultimaCompra), r._stock]
        .some(v => v.toLowerCase().includes(q)),
    )
    if (catFilter  !== 'all') rows = rows.filter(r => r.categoria === catFilter)
    if (stockFilter !== 'all') rows = rows.filter(r => r._stock   === stockFilter)

    Object.entries(colFilters).forEach(([col, val]) => {
      if (val === null || val === '' || (Array.isArray(val) && !val.length)) return
      if (col === 'nombre' || col === 'proveedor') {
        const v = String(val).toLowerCase()
        rows = rows.filter(r => String((r as unknown as Record<string, unknown>)[col] || '').toLowerCase().includes(v))
      } else if (col === 'categoria') {
        if (Array.isArray(val) && val.length) rows = rows.filter(r => val.includes(r.categoria))
      } else if (col === 'cantidad' || col === 'minimo') {
        const rf = val as RangeFilter
        const lo = rf.min !== '' ? Number(rf.min) : -Infinity
        const hi = rf.max !== '' ? Number(rf.max) :  Infinity
        rows = rows.filter(r => {
          const n = Number((r as unknown as Record<string, unknown>)[col])
          return n >= lo && n <= hi
        })
      } else if (col === 'ultimaCompra') {
        const df = val as DateRangeFilter
        rows = rows.filter(r => {
          const d = r.ultimaCompra || ''
          if (df.from && d < df.from) return false
          if (df.to   && d > df.to)   return false
          return true
        })
      }
    })

    if (sortKey) {
      rows = [...rows].sort((a, b) => {
        const getVal = (r: InsumoRow): number | string => {
          if (['cantidad', 'minimo', 'unit_cost'].includes(sortKey)) return Number((r as unknown as Record<string, unknown>)[sortKey] ?? 0)
          return String((r as unknown as Record<string, unknown>)[sortKey] || '').toLowerCase()
        }
        const av = getVal(a), bv = getVal(b)
        if (av < bv) return sortDir === 'asc' ? -1 : 1
        if (av > bv) return sortDir === 'asc' ?  1 : -1
        return 0
      })
    }
    if (costoMin !== '') rows = rows.filter(r => (r.unit_cost ?? 0) >= Number(costoMin))
    if (costoMax !== '') rows = rows.filter(r => (r.unit_cost ?? 0) <= Number(costoMax))
    return rows
  }, [data, query, catFilter, stockFilter, colFilters, sortKey, sortDir, costoMin, costoMax])

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)

  if (loading) return <div className="p-6 text-sm text-muted-foreground">Cargando insumos…</div>
  if (fetchError) return <div className="p-6 text-sm text-destructive">Error al cargar: {fetchError}</div>

  const onSort = (key: string) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('asc') }
  }

  const hasFilter = !!(query || catFilter !== 'all' || stockFilter !== 'all' || costoMin !== '' || costoMax !== '' ||
    Object.values(colFilters).some(v => v && (
      Array.isArray(v) ? v.length :
      typeof v === 'object'
        ? ((v as RangeFilter).min || (v as RangeFilter).max || (v as DateRangeFilter).from || (v as DateRangeFilter).to)
        : v
    )))

  const thProps = { sortKey, sortDir, onSort, onFilterChange: setColFilter, openFilter, setOpenFilter: setOpenFilt }

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
      {openFilter && <div className="fixed inset-0 z-30" onClick={() => setOpenFilt(null)} />}

      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Insumos</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Gestiona alimentos, medicamentos y suministros.</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-2.5 sm:shrink-0">
          {canWrite && (
          <Button variant="secondary" size="md" iconLeft={<Icon name="upload" size={15} />}
            className="w-full justify-center sm:w-auto"
            onClick={() => guard(() => setModal({ kind: 'import' }))}>
            Importar CSV
          </Button>
          )}
          <Button variant="secondary" size="md" iconLeft={<Icon name="download" size={15} />}
            className="w-full justify-center sm:w-auto"
            onClick={() => {
              if (isBlocked) { setBlockModal(true); return }
              if (!canExport) {
                showToast('Necesitás permiso del administrador para exportar datos.', 'error')
                return
              }
              triggerDownload(`insumos_${new Date().toISOString().slice(0, 10)}.csv`, toCSV(filtered))
              showToast(`Exportadas ${filtered.length} filas a CSV`)
            }}>
            CSV
          </Button>
          {/* Mobile: import + export en 2 columnas */}
          <div className="grid grid-cols-2 gap-2 sm:hidden">
            {canWrite && (
              <Button variant="secondary" size="md" iconLeft={<Icon name="upload" size={15} />}
                className="justify-center"
                onClick={() => guard(() => setModal({ kind: 'import' }))}>
                Importar
              </Button>
            )}
            <Button variant="secondary" size="md" iconLeft={<Icon name="download" size={15} />}
              className={cn('justify-center', !canWrite && 'col-span-2')}
              onClick={() => {
                if (isBlocked) { setBlockModal(true); return }
                if (!canExport) {
                  showToast('Necesitás permiso del administrador para exportar datos.', 'error')
                  return
                }
                triggerDownload(`insumos_${new Date().toISOString().slice(0, 10)}.csv`, toCSV(filtered))
                showToast(`Exportadas ${filtered.length} filas a CSV`)
              }}>
              Exportar
            </Button>
          </div>
          {canWrite && (
          <Button variant="primary" size="md" iconLeft={<Icon name="plus" size={15} />}
            className="w-full justify-center sm:w-auto"
            onClick={() => guard(() => setModal({ kind: 'new' }))}>
            Nuevo insumo
          </Button>
          )}
        </div>
      </div>

      {/* KPI stock strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {([
          { key: 'all',     label: 'Total',      count: kpis.total,   kind: 'neutral' },
          { key: 'OK',      label: 'Stock OK',   count: kpis.ok,      kind: 'ok' },
          { key: 'Bajo',    label: 'Bajo stock', count: kpis.bajo,    kind: 'warn' },
          { key: 'Crítico', label: 'Crítico',    count: kpis.critico, kind: 'bad' },
        ] as const).map(({ key, label, count, kind }) => {
          const on = stockFilter === key
          return (
            <button
              key={key}
              onClick={() => setStock(stockFilter === key && key !== 'all' ? 'all' : key)}
              className={cn(
                'flex flex-col items-center min-w-0 px-3 py-2.5 rounded-lg border text-sm',
                'transition-[background-color,border-color,color] duration-[120ms] cursor-pointer',
                on
                  ? kind === 'ok'   ? 'bg-success-500 border-success-700 text-white'
                  : kind === 'warn' ? 'bg-warning-500 border-warning-700 text-warning-900'
                  : kind === 'bad'  ? 'bg-destructive-500 border-destructive-700 text-white'
                  :                   'bg-primary border-primary-hover text-white'
                  : kind === 'ok'   ? 'bg-success-100 border-success-300 text-success-foreground hover:bg-success-500 hover:border-success-700 hover:text-white'
                  : kind === 'warn' ? 'bg-warning-100 border-warning-300 text-warning-foreground hover:bg-warning-500 hover:border-warning-700 hover:text-warning-900'
                  : kind === 'bad'  ? 'bg-destructive-100 border-destructive-300 text-destructive-900 hover:bg-destructive-500 hover:border-destructive-700 hover:text-white'
                  :                   'bg-card border-border text-foreground hover:bg-muted',
              )}
            >
              <span className="text-xl font-bold leading-tight tabular-nums">{count}</span>
              <span className="text-[11px] font-medium leading-tight">{label}</span>
            </button>
          )
        })}
      </div>

      {/* Filter bar */}
      <div className="space-y-2 md:space-y-0">
        {/* Mobile toggle */}
        <div className="flex items-center justify-between md:hidden">
          <span className="text-sm text-muted-foreground">{filtered.length} insumos</span>
          <button
            onClick={() => setFiltersOpen(f => !f)}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 h-8 rounded-md text-xs font-semibold border transition-colors duration-[120ms] cursor-pointer',
              filtersOpen || hasFilter
                ? 'bg-accent-50 border-accent-200 text-accent-700'
                : 'bg-card border-border text-muted-foreground hover:bg-muted',
            )}
          >
            <Icon name="filter" size={13} />
            Filtros
            {hasFilter && <span className="w-1.5 h-1.5 rounded-full bg-accent" />}
          </button>
        </div>
        {/* Filter inputs */}
        <div className={cn(
          'gap-3.5 md:grid md:grid-cols-[1fr_200px_200px]',
          filtersOpen ? 'grid grid-cols-1' : 'hidden md:grid',
        )}>
          <Input
            iconLeft={<Icon name="search" size={16} />}
            placeholder="Buscar insumo, proveedor o categoría…"
            value={query}
            onChange={e => setQuery((e.target as HTMLInputElement).value)}
          />
          <SelectNative value={catFilter} onChange={setCat} className="h-9"
            options={[{ value: 'all', label: 'Todas las categorías' }, ...CATEGORIAS.map(c => ({ value: c, label: c }))]} />
          <SelectNative value={stockFilter} onChange={setStock} className="h-9"
            options={[{ value: 'all', label: 'Todos los stocks' }, ...STOCK_LEVELS.map(s => ({ value: s, label: s }))]} />
        </div>
        <div className="flex items-center gap-2 mt-2 md:mt-2">
          <span className="text-xs text-muted-foreground whitespace-nowrap">Costo unit.:</span>
          <input
            type="number" min="0" placeholder="Mín"
            value={costoMin}
            onChange={e => { setCostoMin(e.target.value); setPage(1) }}
            className="w-24 h-9 px-2 border border-border rounded-lg text-sm focus:outline-none focus:border-primary bg-card"
          />
          <span className="text-xs text-muted-foreground">—</span>
          <input
            type="number" min="0" placeholder="Máx"
            value={costoMax}
            onChange={e => { setCostoMax(e.target.value); setPage(1) }}
            className="w-24 h-9 px-2 border border-border rounded-lg text-sm focus:outline-none focus:border-primary bg-card"
          />
        </div>
      </div>

      {/* Mobile card list */}
      <div className="md:hidden space-y-3">
        {filtered.length === 0 && (
          <div className="py-12 px-5 text-center text-sm text-muted-foreground">
            <p className="text-base font-semibold text-muted-foreground mb-1">Sin resultados</p>
            <p>No hay insumos que coincidan con los filtros actuales.</p>
            {hasFilter && (
              <Button variant="ghost" size="sm" className="mt-3" onClick={clearAll}>
                Limpiar filtros
              </Button>
            )}
          </div>
        )}
        {paginated.map(r => (
          <div
            key={r._uuid}
            className={cn(
              'bg-card border border-border rounded-lg p-4',
              r._stock === 'Crítico' && 'border-destructive-300 bg-destructive-100/40',
            )}
          >
            <div className="mb-2">
              <p className="font-semibold text-foreground text-sm leading-snug">{r.nombre}</p>
              <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                <CategoryPill value={r.categoria} />
                <StockPill level={r._stock} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 mt-3 mb-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Cantidad</p>
                <p className="font-semibold tabular-nums text-foreground text-sm">
                  {r.cantidad} <span className="text-xs text-muted-foreground font-normal">{r.unidad}</span>
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Mínimo</p>
                <p className="tabular-nums text-foreground text-sm">
                  {r.minimo} <span className="text-xs text-muted-foreground">{r.unidad}</span>
                </p>
              </div>
            </div>
            {hasActions && <div className="flex gap-2 border-t border-border pt-3">
              {canWrite && (
              <button
                onClick={() => guard(() => setModal({ kind: 'stock', row: r }))}
                className="flex-1 h-8 rounded-md inline-flex items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground bg-muted hover:bg-border transition-colors duration-[120ms] cursor-pointer"
              >
                <Icon name="package-open" size={14} /> Ajustar
              </button>
              )}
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
            </div>}
          </div>
        ))}
        <Pagination
          total={filtered.length}
          pageSize={pageSize}
          page={page}
          onPage={setPage}
          onPageSize={setPageSize}
        />
      </div>

      {/* Table — hidden on mobile */}
      <div className="hidden md:block bg-card border border-border rounded-lg shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <ThSortable col="nombre"       label="Nombre"        {...thProps} filterKind="text"      filterValue={colFilters['nombre']       ?? null} />
                <ThSortable col="categoria"    label="Categoría"     {...thProps} filterKind="multi"     filterOpts={CATEGORIAS} filterValue={colFilters['categoria']    ?? null} />
                <ThSortable col="cantidad"     label="Cantidad"      {...thProps} filterKind="range"     filterValue={colFilters['cantidad']     ?? null} numeric />
                <ThSortable col="minimo"       label="Mínimo"        {...thProps} filterKind="range"     filterValue={colFilters['minimo']       ?? null} numeric />
                <ThSortable col="proveedor"    label="Proveedor"     {...thProps} filterKind="text"      filterValue={colFilters['proveedor']    ?? null} className="hidden lg:table-cell" />
                <ThSortable col="ultimaCompra" label="Última compra" {...thProps} filterKind="daterange" filterValue={colFilters['ultimaCompra'] ?? null} className="hidden lg:table-cell" />
                <ThSortable col="unit_cost" label="Costo unit." {...thProps} numeric className="hidden lg:table-cell" filterValue={null} />
                {hasActions && <th className="bg-muted border-b border-border text-right px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                  Acciones
                </th>}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    <div className="py-16 px-5 text-center text-sm text-muted-foreground">
                      <p className="text-base font-semibold text-muted-foreground mb-1">Sin resultados</p>
                      <p>No hay insumos que coincidan con los filtros actuales.</p>
                      {hasFilter && (
                        <Button variant="ghost" size="sm" className="mt-3" onClick={clearAll}>
                          Limpiar filtros
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
              {paginated.map(r => (
                <tr
                  key={r._uuid}
                  className={cn(
                    'border-b border-border last:border-0 transition-colors duration-[120ms]',
                    r._stock === 'Crítico' ? 'bg-destructive-100/40 hover:bg-destructive-100/60' : 'hover:bg-muted/50',
                  )}
                >
                  <td className="px-4 py-3.5">
                    <p className="text-sm font-semibold text-foreground">{r.nombre}</p>
                    {r._stock !== 'OK' && <div className="mt-1"><StockPill level={r._stock} /></div>}
                  </td>
                  <td className="px-4 py-3.5"><CategoryPill value={r.categoria} /></td>
                  <td className="px-4 py-3.5 text-right tabular-nums">
                    <span className="font-semibold text-foreground">{r.cantidad}</span>{' '}
                    <span className="text-xs text-muted-foreground">{r.unidad}</span>
                  </td>
                  <td className="px-4 py-3.5 text-right tabular-nums">
                    <span className="text-foreground">{r.minimo}</span>{' '}
                    <span className="text-xs text-muted-foreground">{r.unidad}</span>
                  </td>
                  <td className="px-4 py-3.5 text-sm hidden lg:table-cell">{r.proveedor || '—'}</td>
                  <td className="px-4 py-3.5 text-sm whitespace-nowrap hidden lg:table-cell">{fmtDate(r.ultimaCompra)}</td>
                  <td className="hidden lg:table-cell px-4 py-3.5 text-sm text-right tabular-nums text-muted-foreground whitespace-nowrap">
                    <div>{fmtCOP(r.unit_cost)}</div>
                    {r.unit_cost != null && (
                      <p className="text-xs text-muted-foreground">Total: {fmtCOP(r.cantidad * r.unit_cost)}</p>
                    )}
                  </td>
                  {hasActions && <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    {canWrite && (
                    <button title="Ajustar stock" onClick={() => guard(() => setModal({ kind: 'stock', row: r }))}
                      className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer">
                      <Icon name="package-open" size={15} />
                    </button>
                    )}
                    {canWrite && (
                    <button title="Editar" onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                      className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer">
                      <Icon name="pencil" size={15} />
                    </button>
                    )}
                    {canDelete && (
                    <button title="Eliminar" onClick={() => guard(() => setModal({ kind: 'delete', row: r }))}
                      className="w-[30px] h-[30px] rounded-md inline-flex items-center justify-center text-destructive hover:bg-destructive-100 hover:text-destructive-900 transition-colors duration-[120ms] cursor-pointer">
                      <Icon name="trash-2" size={15} />
                    </button>
                    )}
                  </td>}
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
          onPageSize={setPageSize}
        />
      </div>

      {/* Modals */}
      {modal && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center md:p-6 bg-primary-900/40"
          onClick={() => setModal(null)}>
          {modal.kind === 'import' && (
            <ImportCSVModal
              existingIds={data.map(r => r.id)}
              onCancel={() => setModal(null)}
              onImport={async rows => {
                try {
                  const result = await importInsumos(rows)
                  setModal(null)
                  refetch()
                  if (result.errors.length > 0) {
                    showToast(`${result.created} importados · ${result.errors.length} con error`, result.created > 0 ? 'ok' : 'error')
                  } else {
                    showToast(`${result.created} ${result.created === 1 ? 'insumo importado' : 'insumos importados'}`)
                  }
                } catch (e) {
                  showToast(e instanceof Error ? e.message : 'Error al importar', 'error')
                }
              }}
            />
          )}
          {modal.kind !== 'import' && (
            <div className="bg-card shadow-xl w-full h-full md:rounded-xl md:max-w-[560px] md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden"
              onClick={e => e.stopPropagation()}>
              {modal.kind === 'new' && (
                <InsumoForm title="Nuevo insumo" sub="Completa los datos del insumo a registrar."
                  onCancel={() => setModal(null)}
                  onSave={async row => {
                    if (data.some(r => r.id === row.id)) { showToast(`El ID ${row.id} ya existe`, 'error'); return }
                    try {
                      await create(row)
                      setModal(null); showToast(`${row.nombre} agregado`)
                    } catch (e) {
                      showToast(e instanceof Error ? e.message : 'Error al crear', 'error')
                    }
                  }} />
              )}
              {modal.kind === 'edit' && (
                <InsumoForm title={`Editar ${modal.row.nombre}`} sub="Modifica los campos y guarda los cambios."
                  initial={modal.row} onCancel={() => setModal(null)}
                  onSave={async row => {
                    if (data.some(r => r.id === row.id && r.id !== modal.row.id)) { showToast(`El ID ${row.id} ya existe`, 'error'); return }
                    try {
                      await update(row)
                      setModal(null); showToast(`${row.nombre} actualizado`)
                    } catch (e) {
                      showToast(e instanceof Error ? e.message : 'Error al actualizar', 'error')
                    }
                  }} />
              )}
              {modal.kind === 'stock' && (
                <StockAdjustForm row={modal.row} onCancel={() => setModal(null)}
                  onSave={async (updated, mov) => {
                    try {
                      await update(updated)
                      setModal(null)
                      showToast(`${mov.tipo === 'entrada' ? 'Entrada' : 'Salida'} de ${mov.cant} ${updated.unidad} en ${updated.nombre}`)
                    } catch (e) {
                      showToast(e instanceof Error ? e.message : 'Error al ajustar stock', 'error')
                    }
                  }} />
              )}
              {modal.kind === 'delete' && (
                <>
                  <div className="px-6 py-5 border-b border-border shrink-0">
                    <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">Eliminar insumo</h2>
                    <p className="text-sm text-muted-foreground">Esta acción no se puede deshacer.</p>
                  </div>
                  <div className="px-6 py-5 flex-1">
                    <p className="text-sm">
                      ¿Seguro que quieres eliminar <strong>{modal.row.nombre}</strong> ({modal.row.id}) del inventario?
                    </p>
                  </div>
                  <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
                    <Button variant="secondary" onClick={() => setModal(null)}>Cancelar</Button>
                    <Button variant="danger" iconLeft={<Icon name="trash-2" size={15} />}
                      onClick={async () => {
                        const { nombre, _uuid } = modal.row
                        try {
                          await remove(_uuid)
                          setModal(null); showToast(`${nombre} eliminado`)
                        } catch (e) {
                          showToast(e instanceof Error ? e.message : 'Error al eliminar', 'error')
                        }
                      }}>
                      Eliminar
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      , document.body)}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}

      {/* Toast */}
      {toast && (
        <div className="fixed right-6 bottom-6 z-[200] pointer-events-none">
          <div className={cn(
            'flex items-center gap-2.5 px-4 py-3 rounded-md shadow-lg text-sm text-white',
            toast.kind === 'error' ? 'bg-destructive-900' : 'bg-primary-800',
          )}>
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
