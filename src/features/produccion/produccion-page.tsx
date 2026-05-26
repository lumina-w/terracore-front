import React, { useState, useMemo, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import type { LoteProd, SupplyItem } from '@/features/produccion/types'
import { Pagination } from '@/components/shared/Pagination'
import { importLotes } from '@/features/produccion/produccionService'
import { useProduccion } from '@/hooks/useProduccion'
import { getUsuarios } from '@/features/usuarios/usuariosService'
import type { Usuario } from '@/features/usuarios/types'
import { useRole } from '@/hooks/useRole'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { AppLayout } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'

// ── Types ──────────────────────────────────────────────────────────────────────
interface BarBucket {
  label: string
  segments: Record<string, number>
  total: number
}

interface DonutSlice {
  label: string
  value: number
}

interface MvmRow {
  producto: string
  actual: number
  anterior: number
  delta: number
}

type RangeFilter = { min: string; max: string }
type DateRangeFilter = { from: string; to: string }
type ColFilterVal = string | string[] | DateRangeFilter | RangeFilter | null
type FilterKind = 'text' | 'multi' | 'daterange' | 'range'

type ModalState =
  | { kind: 'new' }
  | { kind: 'edit'; row: LoteProd }
  | { kind: 'delete'; row: LoteProd }
  | { kind: 'import' }

type LoteDraft = {
  id: string; fecha: string; producto: string; cantidad: string
  unidad: string; supplies: Array<{ name: string; quantity: string; unit: string }>; responsable: string
  horas: string; costo: string; sale_price: string; notas: string
}

// ── Constants ──────────────────────────────────────────────────────────────────
const TODAY = new Date().toISOString().split('T')[0]
const PRODUCTOS_BASE = [
  'Leche', 'Huevos', 'Cultivo', 'Carne', 'Queso',
  'Miel', 'Lana', 'Frutas', 'Hortalizas', 'Café',
]

const UNIDADES_PROD = ['L', 'kg', 'unidades', 'saco', 'caja', 'g', 'ml', 'docena']

const UNIDAD_DEFAULT: Record<string, string> = {
  Leche: 'L', Huevos: 'unidades', Cultivo: 'kg', Carne: 'kg',
  Queso: 'kg', Miel: 'kg', Lana: 'kg', Frutas: 'kg', Hortalizas: 'kg', Café: 'kg',
}

// Chart colors — product-specific, cannot be expressed as static Tailwind classes
const PROD_COLORS: Record<string, string> = {
  Leche: '#2196F3', Huevos: '#FFC107', Cultivo: '#4CAF50', Carne: '#C62828',
  Queso: '#F4A752', Miel: '#D97706', Lana: '#A6ACA6', Frutas: '#7E57C2',
  Hortalizas: '#5C9A78', Café: '#5D4037',
}

const CSV_HEADERS = [
  'Lote', 'Fecha', 'Producto', 'Cantidad', 'Unidad',
  'Insumos', 'Responsable', 'Horas', 'Costo', 'Notas',
]

// ── Helpers ────────────────────────────────────────────────────────────────────
function startOfWeekISO(iso: string) {
  const d = new Date(iso + 'T00:00:00')
  const day = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - day)
  return d.toISOString().slice(0, 10)
}

function startOfMonthISO(iso: string) {
  return iso.slice(0, 7) + '-01'
}

function fmtMonthShort(iso: string) {
  const m = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
  const d = new Date(iso + 'T00:00:00')
  return m[d.getMonth()] + ' ' + String(d.getFullYear()).slice(2)
}

function fmtWeekShort(iso: string) {
  const d = new Date(iso + 'T00:00:00')
  return d.getDate() + '/' + String(d.getMonth() + 1).padStart(2, '0')
}

function buildBuckets(fromISO: string, toISO: string, granularity: 'week' | 'month') {
  const buckets: { key: string; label: string }[] = []
  if (!fromISO || !toISO) return buckets
  const seen = new Set<string>()
  const f = new Date(fromISO + 'T00:00:00')
  const t = new Date(toISO + 'T00:00:00')
  const cur = new Date(f)
  while (cur <= t) {
    const iso = cur.toISOString().slice(0, 10)
    const key = granularity === 'week' ? startOfWeekISO(iso) : startOfMonthISO(iso)
    const label = granularity === 'week' ? fmtWeekShort(key) : fmtMonthShort(key)
    if (!seen.has(key)) { seen.add(key); buckets.push({ key, label }) }
    cur.setDate(cur.getDate() + 1)
  }
  return buckets
}

function prodColorFor(producto: string): string {
  if (PROD_COLORS[producto]) return PROD_COLORS[producto]
  let h = 0
  for (let i = 0; i < producto.length; i++) h = (h * 31 + producto.charCodeAt(i)) % 360
  return `oklch(0.65 0.13 ${h})`
}

function fmtFecha(iso: string) {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-')
  if (!y || !m || !d) return '—'
  return `${d}/${m}/${y}`
}

function fmtMoney(v: number | null | undefined) {
  if (v == null) return '—'
  return '$' + v.toLocaleString('es-CO')
}

function fmtQty(v: number) {
  if (!isFinite(v)) return '0'
  return v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k' : Math.round(v).toLocaleString('es-CO')
}

function csvEscape(v: unknown) {
  const s = v == null ? '' : String(v)
  return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function rowsToCSV(rows: LoteProd[]) {
  const head = CSV_HEADERS.join(',')
  const body = rows.map(r => [
    r.id, r.fecha, r.producto, r.cantidad, r.unidad,
    formatSupplies(r.suppliesUsed), r.responsable || '',
    r.horas != null ? r.horas : '',
    r.costo != null ? r.costo : '',
    r.notas || '',
  ].map(csvEscape).join(',')).join('\n')
  return head + '\n' + body
}

function parseCSV(text: string): string[][] {
  const rows: string[][] = []
  let cur: string[] = [], field = '', inQ = false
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

function downloadFile(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a); a.click(); document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function formatSupplies(supplies: SupplyItem[]): string {
  if (!supplies || supplies.length === 0) return '—'
  return supplies.map(s => `${s.name} ${s.quantity} ${s.unit}`).join(', ')
}

// ── BarChart (SVG) ─────────────────────────────────────────────────────────────
function BarChart({ data, productos, mode = 'stacked', height = 240 }: {
  data: BarBucket[]
  productos: string[]
  mode?: 'stacked' | 'lines'
  height?: number
}) {
  const W = 760, H = height
  const PAD_L = 44, PAD_R = 16, PAD_T = 16, PAD_B = 32
  const innerW = W - PAD_L - PAD_R
  const innerH = H - PAD_T - PAD_B

  const [hover, setHover] = useState<{ i: number; x: number; y: number; data: BarBucket } | null>(null)

  const max = Math.max(1, ...data.map(d => d.total))
  const niceMax = (() => {
    if (max <= 10) return Math.ceil(max)
    const pow = Math.pow(10, Math.floor(Math.log10(max)))
    const n = max / pow
    if (n <= 1.5) return 1.5 * pow
    if (n <= 2) return 2 * pow
    if (n <= 3) return 3 * pow
    if (n <= 5) return 5 * pow
    if (n <= 7.5) return 7.5 * pow
    return 10 * pow
  })()
  const yTicks = Array.from({ length: 5 }, (_, i) => (niceMax * i) / 4)

  const n = data.length
  const groupW = innerW / Math.max(1, n)
  const barW = Math.min(36, groupW * 0.62)

  const xAt = (i: number) => PAD_L + groupW * i + groupW / 2
  const yAt = (v: number) => PAD_T + innerH * (1 - v / niceMax)
  const fmt = (v: number) => v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k' : Math.round(v).toString()
  const labelEvery = n > 24 ? Math.ceil(n / 12) : n > 12 ? 2 : 1

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
        {/* Grid lines */}
        {yTicks.map((t, i) => (
          <line key={i} x1={PAD_L} x2={W - PAD_R} y1={yAt(t)} y2={yAt(t)}
            stroke="var(--color-border)" strokeDasharray="2 4" />
        ))}
        {/* Y axis labels */}
        {yTicks.map((t, i) => (
          <text key={i} x={PAD_L - 8} y={yAt(t)} textAnchor="end" dominantBaseline="middle"
            fontSize={10.5} fill="var(--color-muted-foreground)" fontFamily="var(--font-sans)">
            {fmt(t)}
          </text>
        ))}
        {/* X axis labels */}
        {data.map((d, i) => i % labelEvery === 0 && (
          <text key={i} x={xAt(i)} y={H - PAD_B + 16} textAnchor="middle"
            fontSize={10.5} fill="var(--color-muted-foreground)" fontFamily="var(--font-sans)">
            {d.label}
          </text>
        ))}

        {/* Stacked bars */}
        {mode === 'stacked' && data.map((d, i) => {
          let acc = 0
          const x = xAt(i) - barW / 2
          return (
            <g key={i}
              onMouseEnter={() => setHover({ i, x: xAt(i), y: yAt(d.total), data: d })}
              onMouseLeave={() => setHover(null)}>
              {productos.map(p => {
                const v = d.segments[p] || 0
                if (v <= 0) return null
                const y = yAt(acc + v)
                const h = Math.max(0, yAt(acc) - yAt(acc + v))
                acc += v
                return <rect key={p} x={x} y={y} width={barW} height={h} fill={prodColorFor(p)} rx={1} />
              })}
              <rect x={xAt(i) - groupW / 2} y={PAD_T} width={groupW} height={innerH} fill="transparent" />
            </g>
          )
        })}

        {/* Lines per product */}
        {mode === 'lines' && productos.map(p => {
          const pts = data.map((d, i) => `${xAt(i)},${yAt(d.segments[p] || 0)}`).join(' ')
          return (
            <g key={p}>
              <polyline fill="none" stroke={prodColorFor(p)} strokeWidth={2}
                strokeLinejoin="round" strokeLinecap="round" points={pts} />
              {data.map((d, i) => (
                <circle key={i} cx={xAt(i)} cy={yAt(d.segments[p] || 0)} r={2.6} fill={prodColorFor(p)} />
              ))}
            </g>
          )
        })}

        {/* Total trend line over stacked bars */}
        {mode === 'stacked' && n > 1 && (
          <g>
            <polyline fill="none" stroke="var(--color-primary)" strokeOpacity={0.55} strokeWidth={2}
              points={data.map((d, i) => `${xAt(i)},${yAt(d.total)}`).join(' ')} />
            {data.map((d, i) => (
              <circle key={i} cx={xAt(i)} cy={yAt(d.total)} r={3}
                fill="var(--color-card)" stroke="var(--color-primary)" strokeWidth={2} />
            ))}
          </g>
        )}

        {/* Hover tooltip */}
        {hover && (() => {
          const tipW = 170
          const activeProds = productos.filter(p => (hover.data.segments[p] || 0) > 0)
          const tipH = 20 + activeProds.length * 16 + 22
          let tx = hover.x + 10
          if (tx + tipW > W - 4) tx = hover.x - tipW - 10
          let ty = hover.y - tipH - 8
          if (ty < PAD_T) ty = PAD_T + 4
          return (
            <g style={{ pointerEvents: 'none' }}>
              <rect x={tx} y={ty} width={tipW} height={tipH} rx={6} fill="#0F3D2A" opacity={0.96} />
              <text x={tx + 10} y={ty + 16} fontSize={11.5} fontWeight="600" fill="#fff" fontFamily="var(--font-sans)">
                {hover.data.label}
              </text>
              {activeProds.map((p, k) => (
                <g key={p}>
                  <rect x={tx + 10} y={ty + 26 + k * 16} width={8} height={8} rx={1.5} fill={prodColorFor(p)} />
                  <text x={tx + 22} y={ty + 33 + k * 16} fontSize={11} fill="#fff" opacity={0.9}
                    fontFamily="var(--font-sans)">{p}</text>
                  <text x={tx + tipW - 10} y={ty + 33 + k * 16} fontSize={11} textAnchor="end"
                    fill="#fff" fontWeight="600" fontFamily="var(--font-sans)">
                    {fmt(hover.data.segments[p] || 0)}
                  </text>
                </g>
              ))}
              <line x1={tx + 8} x2={tx + tipW - 8} y1={ty + tipH - 22} y2={ty + tipH - 22}
                stroke="#fff" opacity={0.18} />
              <text x={tx + 10} y={ty + tipH - 8} fontSize={11} fill="#fff" opacity={0.9}
                fontFamily="var(--font-sans)">Total</text>
              <text x={tx + tipW - 10} y={ty + tipH - 8} fontSize={11.5} textAnchor="end"
                fill="#fff" fontWeight="700" fontFamily="var(--font-sans)">
                {fmt(hover.data.total)}
              </text>
            </g>
          )
        })()}
      </svg>
    </div>
  )
}

// ── DonutChart (SVG) ───────────────────────────────────────────────────────────
function DonutChart({ data, totalLabel = 'UNIDADES' }: { data: DonutSlice[]; totalLabel?: string }) {
  const size = 168, cx = size / 2, cy = size / 2, r = 64, r2 = 44
  const total = data.reduce((s, d) => s + d.value, 0) || 1
  const fmt = (v: number) => v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v).toString()

  const arc = (startA: number, endA: number) => {
    const [x1, y1] = [cx + r * Math.cos(startA), cy + r * Math.sin(startA)]
    const [x2, y2] = [cx + r * Math.cos(endA),   cy + r * Math.sin(endA)]
    const [x3, y3] = [cx + r2 * Math.cos(endA),  cy + r2 * Math.sin(endA)]
    const [x4, y4] = [cx + r2 * Math.cos(startA),cy + r2 * Math.sin(startA)]
    const large = endA - startA > Math.PI ? 1 : 0
    return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} L ${x3} ${y3} A ${r2} ${r2} 0 ${large} 0 ${x4} ${y4} Z`
  }

  let acc = 0
  const slices = data.map((d, i) => {
    if (d.value <= 0) return null
    const start = (acc / total) * Math.PI * 2 - Math.PI / 2
    acc += d.value
    const end = (acc / total) * Math.PI * 2 - Math.PI / 2
    if (end - start < 0.001) return null
    return <path key={i} d={arc(start, end)} fill={prodColorFor(d.label)} />
  })

  return (
    <div className="flex items-center gap-4 mt-1">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
        {data.length === 0
          ? <circle cx={cx} cy={cy} r={(r + r2) / 2} fill="none" stroke="var(--color-border)" strokeWidth={r - r2} />
          : slices}
        <g textAnchor="middle">
          <text x={cx} y={cy - 4} fontSize={22} fontWeight="700" fill="var(--color-foreground)"
            fontFamily="var(--font-sans)">
            {fmt(data.reduce((s, d) => s + d.value, 0))}
          </text>
          <text x={cx} y={cy + 14} fontSize={10} fill="var(--color-muted-foreground)"
            fontFamily="var(--font-sans)">
            {totalLabel}
          </text>
        </g>
      </svg>
      <div className="flex-1 flex flex-col gap-1.5 min-w-0">
        {data.length === 0
          ? <span className="text-sm text-muted-foreground">Sin datos en el período.</span>
          : data.map(d => (
            <div key={d.label} className="flex items-center gap-2 text-[12.5px] text-foreground">
              <span className="w-[10px] h-[10px] rounded-[2px] shrink-0" style={{ background: prodColorFor(d.label) }} />
              <span className="flex-1 min-w-0 truncate">{d.label}</span>
              <span className="font-semibold tabular-nums">{fmt(d.value)}</span>
              <span className="text-xs text-muted-foreground tabular-nums w-[38px] text-right">
                {Math.round((d.value / total) * 100)}%
              </span>
            </div>
          ))}
      </div>
    </div>
  )
}

// ── MesVsMes ───────────────────────────────────────────────────────────────────
function MesVsMes({ rows }: { rows: MvmRow[] }) {
  const fmt = (v: number) => v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v).toString()
  return (
    <div className="mt-4 border-t border-border pt-3.5">
      <div className="grid grid-cols-[1.4fr_1fr_1fr_0.8fr] text-[10.5px] uppercase tracking-[0.06em] text-muted-foreground font-semibold px-1 pb-2">
        <div>Producto</div>
        <div className="text-right">Mes ant.</div>
        <div className="text-right">Este mes</div>
        <div className="text-right">Δ</div>
      </div>
      {rows.length === 0 && (
        <p className="text-sm text-muted-foreground py-4">Sin datos para comparar.</p>
      )}
      {rows.map(r => {
        const deltaClass = r.delta > 0.5 ? 'text-success-foreground' : r.delta < -0.5 ? 'text-destructive-900' : 'text-muted-foreground'
        const sign = r.delta > 0 ? '+' : ''
        return (
          <div key={r.producto}
            className="grid grid-cols-[1.4fr_1fr_1fr_0.8fr] items-center text-[13px] px-1 py-2 border-t border-border tabular-nums">
            <div className="flex items-center gap-2 font-medium text-foreground">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: prodColorFor(r.producto) }} />
              {r.producto}
            </div>
            <div className="text-right text-muted-foreground">{fmt(r.anterior)}</div>
            <div className="text-right text-foreground">{fmt(r.actual)}</div>
            <div className={cn('text-right font-semibold text-xs', deltaClass)}>
              {r.anterior === 0 && r.actual === 0 ? '—' : r.anterior === 0 ? 'Nuevo' : sign + r.delta.toFixed(0) + '%'}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── ProductoPill ───────────────────────────────────────────────────────────────
function ProductoPill({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 px-[10px] py-[3px] rounded-full border border-border text-xs font-medium text-muted-foreground bg-card whitespace-nowrap">
      <span className="w-[7px] h-[7px] rounded-full shrink-0" style={{ background: prodColorFor(value) }} />
      {value}
    </span>
  )
}

// ── PeriodBar ──────────────────────────────────────────────────────────────────
function PeriodBar({ period, setPeriod, customFrom, customTo, setCustomFrom, setCustomTo }: {
  period: string; setPeriod: (p: string) => void
  customFrom: string; customTo: string
  setCustomFrom: (v: string) => void; setCustomTo: (v: string) => void
}) {
  const opts = [
    { id: '7d', label: '7d' }, { id: '30d', label: '30d' },
    { id: '90d', label: '90d' }, { id: 'year', label: 'Año' },
    { id: 'custom', label: 'Personalizado' },
  ]
  const dateCls = 'text-sm px-[10px] py-[6px] border border-border rounded-sm bg-card text-foreground focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring transition-[border-color,box-shadow] duration-[120ms]'
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <div className="inline-flex border border-border rounded-lg p-[3px] bg-muted gap-[2px]">
        {opts.map(o => (
          <button key={o.id} type="button" onClick={() => setPeriod(o.id)}
            className={cn(
              'text-sm font-medium px-3 py-1.5 rounded-md cursor-pointer transition-[background-color,color] duration-[120ms]',
              period === o.id ? 'bg-card text-foreground font-semibold shadow-xs' : 'text-muted-foreground hover:text-foreground',
            )}>
            {o.label}
          </button>
        ))}
      </div>
      {period === 'custom' && (
        <div className="inline-flex items-center gap-2">
          <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} className={dateCls} />
          <span className="text-sm text-muted-foreground">→</span>
          <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} className={dateCls} />
        </div>
      )}
    </div>
  )
}

// ── SelectNative ───────────────────────────────────────────────────────────────
function SelectNative({ value, onChange, options, className }: {
  value: string; onChange: (v: string) => void
  options: Array<{ label: string; value: string }>; className?: string
}) {
  return (
    <div className="relative">
      <select value={value} onChange={e => onChange(e.target.value)}
        className={cn(
          'appearance-none w-full pl-3 pr-8 border border-border rounded-lg text-sm text-foreground bg-card cursor-pointer',
          'focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring',
          'transition-[border-color,box-shadow] duration-[120ms]',
          className,
        )}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
        <Icon name="chevron-down" size={14} />
      </span>
    </div>
  )
}

// ── FilterPopover ──────────────────────────────────────────────────────────────
const inputCls = 'w-full h-8 px-2.5 text-xs border border-border rounded-md focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring transition-[border-color,box-shadow] duration-[120ms]'

function FilterPopover({ colLabel, kind, options = [], value, onChange, onClose }: {
  colLabel: string; kind: FilterKind; options?: string[]
  value: ColFilterVal; onChange: (v: ColFilterVal) => void; onClose: () => void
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
  const box = 'absolute top-full left-0 mt-1.5 z-40 min-w-[220px] bg-card border border-border rounded-md shadow-lg p-2.5 flex flex-col gap-1.5'
  const ttl = 'text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground px-1.5 pt-1 pb-0.5'

  if (kind === 'text') return (
    <div className={box}>
      <p className={ttl}>Contiene</p>
      <input autoFocus placeholder="Filtrar…" value={(value as string) || ''}
        onChange={e => onChange(e.target.value)} className={inputCls} />
      {foot(() => onChange(''))}
    </div>
  )

  if (kind === 'range') {
    const v = (value as RangeFilter) || { min: '', max: '' }
    return (
      <div className={box}>
        <p className={ttl}>Rango</p>
        <div className="flex flex-col gap-1.5">
          <input type="number" placeholder="Mín" value={v.min}
            onChange={e => onChange({ ...v, min: e.target.value })} className={inputCls} />
          <input type="number" placeholder="Máx" value={v.max}
            onChange={e => onChange({ ...v, max: e.target.value })} className={inputCls} />
        </div>
        {foot(() => onChange({ min: '', max: '' }))}
      </div>
    )
  }

  if (kind === 'daterange') {
    const v = (value as DateRangeFilter) || { from: '', to: '' }
    return (
      <div className={box}>
        <p className={ttl}>Rango de fechas</p>
        <div className="flex flex-col gap-1.5">
          <input type="date" value={v.from} onChange={e => onChange({ ...v, from: e.target.value })} className={inputCls} />
          <input type="date" value={v.to} onChange={e => onChange({ ...v, to: e.target.value })} className={inputCls} />
        </div>
        {foot(() => onChange({ from: '', to: '' }))}
      </div>
    )
  }

  // multi
  const sel = Array.isArray(value) ? value : []
  const toggle = (opt: string) => onChange(sel.includes(opt) ? sel.filter(s => s !== opt) : [...sel, opt])
  return (
    <div className={box}>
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

// ── ThSortable ─────────────────────────────────────────────────────────────────
interface ThSortableProps {
  col: string; label: string
  sortKey: string | null; sortDir: 'asc' | 'desc'; onSort: (k: string) => void
  filterKind?: FilterKind; filterOpts?: string[]
  filterValue: ColFilterVal; onFilterChange: (col: string, v: ColFilterVal) => void
  openFilter: string | null; setOpenFilter: (k: string | null) => void
  numeric?: boolean; className?: string
}

function ThSortable({ col, label, sortKey, sortDir, onSort, filterKind, filterOpts, filterValue, onFilterChange, openFilter, setOpenFilter, numeric, className }: ThSortableProps) {
  const isActive = sortKey === col
  const open = openFilter === col
  const hasFilter = filterKind && (
    (filterKind === 'text' && !!filterValue) ||
    (filterKind === 'multi' && Array.isArray(filterValue) && filterValue.length > 0) ||
    (filterKind === 'daterange' && filterValue != null && ((filterValue as DateRangeFilter).from || (filterValue as DateRangeFilter).to)) ||
    (filterKind === 'range' && filterValue != null && ((filterValue as RangeFilter).min || (filterValue as RangeFilter).max))
  )

  return (
    <th className={cn('bg-muted border-b border-border', numeric ? 'text-right' : 'text-left', className)}>
      <div className="relative inline-flex items-center gap-1 px-4 py-3.5">
        <button onClick={() => onSort(col)}
          className={cn(
            'inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors duration-[120ms]',
            isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
          )}>
          {label}
          <span className="inline-flex flex-col text-[9px] leading-[1]">
            <span className={isActive && sortDir === 'asc' ? 'opacity-100' : 'opacity-40'}>▲</span>
            <span className={isActive && sortDir === 'desc' ? 'opacity-100' : 'opacity-40'}>▼</span>
          </span>
        </button>
        {filterKind && (
          <button onClick={e => { e.stopPropagation(); setOpenFilter(open ? null : col) }}
            aria-label={`Filtrar ${label}`}
            className={cn(
              'w-5 h-5 rounded inline-flex items-center justify-center cursor-pointer transition-colors duration-[120ms]',
              hasFilter ? 'text-accent bg-accent-100' : 'text-muted-foreground hover:bg-border hover:text-foreground',
            )}>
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

// ── LoteForm ───────────────────────────────────────────────────────────────────
function LoteForm({ initial, onCancel, onSave, title, sub, productosCustom, teamUsers }: {
  initial?: LoteProd; onCancel: () => void; onSave: (l: LoteProd) => void
  title: string; sub: string; productosCustom: string[]; teamUsers: Usuario[]
}) {
  const today = new Date().toISOString().slice(0, 10)
  const [draft, setDraft] = useState<LoteDraft>(() => initial
    ? {
        id: initial.id, fecha: initial.fecha, producto: initial.producto,
        cantidad: String(initial.cantidad), unidad: initial.unidad,
        supplies: initial.suppliesUsed.map(s => ({
          name: s.name,
          quantity: String(s.quantity),
          unit: s.unit,
        })),
        responsable: initial.responsable,
        horas: initial.horas != null ? String(initial.horas) : '',
        costo: initial.costo != null ? String(initial.costo) : '',
        sale_price: initial.sale_price != null ? String(initial.sale_price) : '',
        notas: initial.notas,
      }
    : { id: '', fecha: today, producto: 'Leche', cantidad: '', unidad: 'L', supplies: [], responsable: '', horas: '', costo: '', sale_price: '', notas: '' })
  const initialRef = useRef(draft)

  const [showCustomProd, setShowCustomProd] = useState(
    () => initial ? !PRODUCTOS_BASE.includes(initial.producto) : false
  )

  const set = (k: keyof LoteDraft, v: string) => setDraft(d => ({ ...d, [k]: v }))

  const allProductos = useMemo(() => {
    const s = new Set([...PRODUCTOS_BASE, ...productosCustom])
    return Array.from(s)
  }, [productosCustom])

  const onProdChange = (v: string) => {
    if (v === '__custom__') {
      setShowCustomProd(true); set('producto', '')
    } else {
      setShowCustomProd(false); set('producto', v)
      if (UNIDAD_DEFAULT[v] && !initial) set('unidad', UNIDAD_DEFAULT[v])
    }
  }

  // Auto-suggest lote ID
  React.useEffect(() => {
    if (!initial && !draft.id && draft.producto && draft.fecha) {
      const prefix = draft.producto.normalize('NFD').replace(/[̀-ͯ]/g, '').slice(0, 3).toUpperCase() || 'LOT'
      set('id', `${prefix}-${draft.fecha}`)
    }
  }, [draft.producto, draft.fecha]) // eslint-disable-line react-hooks/exhaustive-deps

  const isDirty = JSON.stringify(draft) !== JSON.stringify(initialRef.current)
  const valid = draft.id.trim() && draft.fecha && draft.producto.trim() && draft.cantidad !== '' && draft.unidad
  const fldCls = 'w-full h-[38px] px-3 border border-border rounded-md text-sm text-foreground bg-card transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring'
  const lblCls = 'text-xs font-semibold text-muted-foreground'
  const row = (lbl: string, children: React.ReactNode) => (
    <div className="flex flex-col gap-1.5"><label className={lblCls}>{lbl}</label>{children}</div>
  )

  return (
    <>
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">{title}</h2>
        <p className="text-sm text-muted-foreground">{sub}</p>
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
          {row('Lote (ID)',
            <input className={fldCls} placeholder="Ej. LCH-2026-04-12"
              value={draft.id} onChange={e => set('id', e.target.value.toUpperCase())} />
          )}
          {row('Fecha',
            <input className={fldCls} type="date" max={TODAY} value={draft.fecha} onChange={e => set('fecha', e.target.value)} />
          )}
          {row('Producto',
            <div className="relative">
              <select value={showCustomProd ? '__custom__' : draft.producto}
                onChange={e => onProdChange(e.target.value)}
                className={cn(fldCls, 'appearance-none pr-8 cursor-pointer')}>
                {allProductos.map(p => <option key={p} value={p}>{p}</option>)}
                <option value="__custom__">+ Otro / personalizado…</option>
              </select>
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                <Icon name="chevron-down" size={14} />
              </span>
            </div>
          )}
          {showCustomProd && row('Nombre del producto',
            <input className={fldCls} placeholder="Ej. Chocolate, Banano…"
              value={draft.producto} onChange={e => set('producto', e.target.value)} />
          )}
          {row('Cantidad',
            <input className={fldCls} type="number" min="0" step="0.01" placeholder="0"
              value={draft.cantidad} onChange={e => set('cantidad', e.target.value)} />
          )}
          {row('Unidad',
            <div className="relative">
              <select value={draft.unidad} onChange={e => set('unidad', e.target.value)}
                className={cn(fldCls, 'appearance-none pr-8 cursor-pointer')}>
                {UNIDADES_PROD.map(u => <option key={u}>{u}</option>)}
              </select>
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                <Icon name="chevron-down" size={14} />
              </span>
            </div>
          )}
          {/* TODO: reemplazar por selector desde GET /api/v1/inventory/supplies/ */}
          <div className="col-span-2 flex flex-col gap-1.5">
            <label className={lblCls}>Insumos consumidos</label>
            <div className="flex flex-col gap-2">
              {draft.supplies.map((s, i) => (
                <div key={i} className="flex gap-2 items-center">
                  <input
                    className={cn(fldCls, 'flex-1')}
                    placeholder="Nombre del insumo"
                    value={s.name}
                    onChange={e => {
                      const next = [...draft.supplies]
                      next[i] = { ...next[i], name: e.target.value }
                      set('supplies', next as unknown as string)
                    }}
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className={cn(fldCls, 'w-24')}
                    placeholder="Cant."
                    value={s.quantity}
                    onChange={e => {
                      const next = [...draft.supplies]
                      next[i] = { ...next[i], quantity: e.target.value }
                      set('supplies', next as unknown as string)
                    }}
                  />
                  <input
                    className={cn(fldCls, 'w-20')}
                    placeholder="Und."
                    value={s.unit}
                    onChange={e => {
                      const next = [...draft.supplies]
                      next[i] = { ...next[i], unit: e.target.value }
                      set('supplies', next as unknown as string)
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      set('supplies', draft.supplies.filter((_, j) => j !== i) as unknown as string)
                    }}
                    className="w-[30px] h-[30px] shrink-0 rounded-md inline-flex items-center justify-center text-destructive hover:bg-destructive-100 transition-colors duration-[120ms] cursor-pointer"
                  >
                    <Icon name="x" size={14} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => set('supplies', [...draft.supplies, { name: '', quantity: '', unit: '' }] as unknown as string)}
                className="self-start inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline cursor-pointer"
              >
                <Icon name="plus" size={13} /> Agregar insumo
              </button>
            </div>
          </div>
          {row('Responsable',
            <div className="relative">
              <select
                value={draft.responsable}
                onChange={e => set('responsable', e.target.value)}
                className={cn(fldCls, 'appearance-none pr-8 cursor-pointer')}
              >
                <option value="">— Seleccionar responsable —</option>
                {teamUsers.map(u => (
                  <option key={u._uuid} value={u.nombre}>{u.nombre}</option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                <Icon name="chevron-down" size={14} />
              </span>
            </div>
          )}
          {row('Horas de trabajo',
            <input className={fldCls} type="number" min="0" step="0.5" placeholder="0"
              value={draft.horas} onChange={e => set('horas', e.target.value)} />
          )}
          {row('Costo asociado (COP)',
            <input className={fldCls} type="number" min="0" step="100" placeholder="0"
              value={draft.costo} onChange={e => set('costo', e.target.value)} />
          )}
          {row('Precio de venta / unidad (COP)',
            <input className={fldCls} type="number" min="0" step="100" placeholder="Ej. 1800"
              value={draft.sale_price} onChange={e => set('sale_price', e.target.value)} />
          )}
          <div className="col-span-2">
            {row('Notas',
              <input className={fldCls} placeholder="Observaciones, lote, condiciones…"
                value={draft.notas} onChange={e => set('notas', e.target.value)} />
            )}
          </div>
        </div>
      </div>
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
        <Button variant="secondary" onClick={onCancel}>Cancelar</Button>
        <Button variant="primary" disabled={!valid || (!!initial && !isDirty)}
          onClick={() => valid && onSave({
            _uuid: initial?._uuid ?? '',
            id: draft.id.trim(), fecha: draft.fecha, producto: draft.producto.trim(),
            cantidad: Number(draft.cantidad) || 0, unidad: draft.unidad,
            suppliesUsed: draft.supplies
              .filter(s => s.name.trim())
              .map(s => ({
                name: s.name.trim(),
                quantity: Number(s.quantity) || 0,
                unit: s.unit.trim() || 'unidad',
              })),
            responsable: draft.responsable,
            horas: draft.horas === '' ? null : Number(draft.horas),
            costo: draft.costo === '' ? null : Number(draft.costo),
            sale_price: draft.sale_price === '' ? null : Number(draft.sale_price),
            notas: draft.notas,
          })}>
          Guardar
        </Button>
      </div>
    </>
  )
}

// ── ImportProdModal ────────────────────────────────────────────────────────────
function ImportProdModal({ existingIds, onCancel, onImport }: {
  existingIds: string[]; onCancel: () => void; onImport: (rows: LoteProd[]) => void
}) {
  const [stage, setStage] = useState<'drop' | 'preview'>('drop')
  const [parsed, setParsed] = useState<{
    filename: string; valid: LoteProd[]
    invalid: Array<LoteProd & { _ok: false; _error: string; _line: number }>; errors: string[]
  } | null>(null)
  const [drag, setDrag] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const handleFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result || '')
      const rows = parseCSV(text)
      if (rows.length < 2) {
        setParsed({ filename: file.name, valid: [], invalid: [], errors: ['El archivo está vacío o sin datos.'] })
        setStage('preview'); return
      }
      const norm = (s: string) => s.trim().toLowerCase()
        .replace(/[áéíóú]/g, (m: string) => ({ á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u' } as Record<string, string>)[m] || m)
      const hdr = rows[0].map(norm)
      const idx = (n: string) => hdr.indexOf(norm(n))
      const cId = idx('lote'), cFecha = idx('fecha'), cProd = idx('producto'), cCant = idx('cantidad')
      const cUni = idx('unidad'), cResp = idx('responsable')
      const cHor = idx('horas'), cCos = idx('costo'), cNot = idx('notas')

      const errors: string[] = []
      if (cId < 0) errors.push("Falta columna 'Lote'.")
      if (cFecha < 0) errors.push("Falta columna 'Fecha'.")
      if (cProd < 0) errors.push("Falta columna 'Producto'.")
      if (cCant < 0) errors.push("Falta columna 'Cantidad'.")

      const seen = new Set(existingIds)
      const valid: LoteProd[] = []
      const invalid: Array<LoteProd & { _ok: false; _error: string; _line: number }> = []

      rows.slice(1).forEach((r, i) => {
        const id = (r[cId] || '').trim()
        const fecha = (r[cFecha] || '').trim()
        const producto = cProd >= 0 ? (r[cProd] || '').trim() : ''
        const cantidad = cCant >= 0 ? Number((r[cCant] || '').replace(/[^\d.-]/g, '')) || 0 : 0
        const unidad = cUni >= 0 ? (r[cUni] || 'unidades').trim() : 'unidades'
        const responsable = cResp >= 0 ? (r[cResp] || '').trim() : ''
        const horas = cHor >= 0 && r[cHor] !== '' ? Number(r[cHor]) || 0 : null
        const costo = cCos >= 0 && r[cCos] !== '' ? Number(r[cCos]) || 0 : null
        const notas = cNot >= 0 ? (r[cNot] || '').trim() : ''
        const row: LoteProd = { _uuid: '', id, fecha, producto, cantidad, unidad, suppliesUsed: [], responsable, horas, costo, notas }

        if (!id || !fecha || !producto) invalid.push({ ...row, _ok: false, _error: 'Faltan campos requeridos', _line: i + 2 })
        else if (seen.has(id)) invalid.push({ ...row, _ok: false, _error: 'Lote duplicado', _line: i + 2 })
        else if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) invalid.push({ ...row, _ok: false, _error: 'Fecha debe ser YYYY-MM-DD', _line: i + 2 })
        else { seen.add(id); valid.push(row) }
      })
      setParsed({ filename: file.name, valid, invalid, errors })
      setStage('preview')
    }
    reader.readAsText(file)
  }

  const template = CSV_HEADERS.join(',') + '\n' +
    'LCH-2026-05-01,2026-05-01,Leche,180,L,Concentrado 44kg,Hernán Quintero,4.5,90000,Ordeño matutino'

  return (
    <div className="bg-card shadow-xl w-full h-full md:rounded-xl md:max-w-2xl md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden"
      onClick={e => e.stopPropagation()}>
      <div className="px-6 py-5 border-b border-border shrink-0">
        <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">Importar lotes desde CSV</h2>
        <p className="text-sm text-muted-foreground">
          Columnas requeridas: Lote, Fecha (YYYY-MM-DD), Producto, Cantidad.{' '}
          <button onClick={() => downloadFile('plantilla_produccion.csv', template)}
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
            )}>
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
            <div className="bg-accent-50 border border-accent-100 rounded-md px-3.5 py-3 text-xs text-muted-foreground mb-3.5">
              Archivo: <strong className="text-foreground">{parsed.filename}</strong>{' '}
              · <strong className="text-foreground">{parsed.valid.length}</strong> filas listas{' '}
              · <strong className="text-foreground">{parsed.invalid.length}</strong> con errores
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
                  {([
                    ...parsed.valid.map(r => ({ ...r, _ok: true as const, _error: '', _line: 0 })),
                    ...parsed.invalid,
                  ]).slice(0, 50).map((r, i) => (
                    <tr key={i} className={cn('border-b border-border last:border-0', !r._ok && 'bg-destructive-100 text-destructive-900')}>
                      <td className="px-2.5 py-1.5">{r._line || (i + 2)}</td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">{r._ok ? '✓ OK' : `✗ ${r._error}`}</td>
                      <td className="px-2.5 py-1.5 font-mono">{r.id}</td>
                      <td className="px-2.5 py-1.5">{r.fecha}</td>
                      <td className="px-2.5 py-1.5">{r.producto}</td>
                      <td className="px-2.5 py-1.5">{r.cantidad}</td>
                      <td className="px-2.5 py-1.5">{r.unidad}</td>
                      <td className="px-2.5 py-1.5">{formatSupplies(r.suppliesUsed)}</td>
                      <td className="px-2.5 py-1.5">{r.responsable}</td>
                      <td className="px-2.5 py-1.5">{r.horas ?? ''}</td>
                      <td className="px-2.5 py-1.5">{r.costo ?? ''}</td>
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
        <Button variant="secondary" onClick={onCancel}>Cancelar</Button>
        {stage === 'preview' && parsed && parsed.valid.length > 0 && (
          <Button variant="primary" onClick={() => onImport(parsed.valid)}>
            Importar {parsed.valid.length} {parsed.valid.length === 1 ? 'lote' : 'lotes'}
          </Button>
        )}
      </div>
    </div>
  )
}

// ── ProduccionContent ──────────────────────────────────────────────────────────
const fmtCOP = (v?: number | null) =>
  v != null ? `$${Number(v).toLocaleString('es-CO')}` : '—';

function ProduccionContent() {
  const { canWrite, canDelete, canExport } = useRole()
  const { isBlocked } = useTrialGuard()
  const [blockModal, setBlockModal] = useState(false)
  const guard = (action: () => void) => { if (isBlocked) { setBlockModal(true); return } action() }
  const hasActions = canWrite || canDelete
  const { lotes: data, loading, error: fetchError, create, update, remove, refetch } = useProduccion()
  const [teamUsers, setTeamUsers] = useState<Usuario[]>([])
  useEffect(() => {
    getUsuarios()
      .then(users => setTeamUsers(users))
      .catch(() => {})
  }, [])
  useEffect(() => {
    const p = searchParams.get('period')
    if (p === '6m') {
      const sixMonthsAgo = new Date()
      sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6)
      setCustomFrom(sixMonthsAgo.toISOString().slice(0, 10))
      setCustomTo(new Date().toISOString().slice(0, 10))
      setPeriod('custom')
    } else if (p) {
      setPeriod(p)
    }
  }, [])
  const [query, setQuery]           = useState('')
  const [prodFilter, setProdFilter] = useState('all')
  const [costoMin, setCostoMin]     = useState('')
  const [costoMax, setCostoMax]     = useState('')
  const [page, setPage]             = useState(1)
  const [pageSize, setPageSize]     = useState(25)
  const [colFilters, setColFilters] = useState<Record<string, ColFilterVal>>({})
  const [openFilter, setOpenFilter] = useState<string | null>(null)
  const [sortKey, setSortKey]       = useState<string | null>('fecha')
  const [sortDir, setSortDir]       = useState<'asc' | 'desc'>('desc')
  const [modal, setModal]           = useState<ModalState | null>(null)
  const [toast, setToast]             = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [chartMode, setChartMode]     = useState<'stacked' | 'lines'>('stacked')
  const [granularity, setGranularity] = useState<'week' | 'month'>('week')
  const [searchParams] = useSearchParams()
  const [period, setPeriod]         = useState('30d')
  const [customFrom, setCustomFrom] = useState('2026-01-01')
  const [customTo, setCustomTo]     = useState('2026-04-28')

  const showToast = (text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ text, kind }); setTimeout(() => setToast(null), 2400)
  }

  useEffect(() => { setPage(1) }, [query, prodFilter, costoMin, costoMax])

  const setColFilter = (col: string, val: ColFilterVal) => setColFilters(f => ({ ...f, [col]: val }))
  const clearAll = () => { setColFilters({}); setQuery(''); setProdFilter('all'); setCostoMin(''); setCostoMax('') }

  // "Today" = most recent record date
  const todayISO = useMemo(() =>
    data.reduce((m, r) => r.fecha > m ? r.fecha : m, '1970-01-01') || new Date().toISOString().slice(0, 10)
  , [data])

  // Products (base + custom from data)
  const productosDisponibles = useMemo(() => {
    const s = new Set([...PRODUCTOS_BASE])
    data.forEach(r => s.add(r.producto))
    return Array.from(s)
  }, [data])

  // Period range
  const range = useMemo(() => {
    const today = new Date(todayISO + 'T00:00:00')
    if (period === 'custom') return { from: customFrom, to: customTo }
    let days = 30
    if (period === '7d') days = 7
    else if (period === '90d') days = 90
    else if (period === 'year') days = 365
    const from = new Date(today)
    from.setDate(from.getDate() - (days - 1))
    return { from: from.toISOString().slice(0, 10), to: today.toISOString().slice(0, 10) }
  }, [period, customFrom, customTo, todayISO])

  React.useEffect(() => {
    setGranularity(period === '7d' || period === '30d' ? 'week' : 'month')
  }, [period])

  const inRange = useMemo(() => data.filter(r => r.fecha >= range.from && r.fecha <= range.to), [data, range])

  // Table filtering + sorting
  const filtered = useMemo(() => {
    let rows = data.slice()
    const q = query.trim().toLowerCase()
    if (q) rows = rows.filter(r =>
      [r.id, r.producto, r.unidad, formatSupplies(r.suppliesUsed), r.responsable, r.notas,
       String(r.cantidad), String(r.horas), String(r.costo), fmtFecha(r.fecha)]
        .some(v => String(v || '').toLowerCase().includes(q))
    )
    if (prodFilter !== 'all') rows = rows.filter(r => r.producto === prodFilter)

    Object.entries(colFilters).forEach(([col, val]) => {
      if (val == null || val === '' || (Array.isArray(val) && !val.length)) return
      if (['id', 'insumos', 'responsable', 'notas'].includes(col)) {
        const v = String(val).toLowerCase()
        rows = rows.filter(r => String((r as Record<string, unknown>)[col] || '').toLowerCase().includes(v))
      } else if (col === 'producto') {
        if (Array.isArray(val) && val.length) rows = rows.filter(r => val.includes(r.producto))
      } else if (['cantidad', 'horas', 'costo'].includes(col)) {
        const rf = val as RangeFilter
        const min = rf.min !== '' ? Number(rf.min) : -Infinity
        const max = rf.max !== '' ? Number(rf.max) : Infinity
        rows = rows.filter(r => {
          const num = (r as Record<string, unknown>)[col]
          const n = num == null ? 0 : Number(num)
          return n >= min && n <= max
        })
      } else if (col === 'fecha') {
        const df = val as DateRangeFilter
        rows = rows.filter(r => {
          if (df.from && r.fecha < df.from) return false
          if (df.to && r.fecha > df.to) return false
          return true
        })
      }
    })

    if (sortKey) {
      rows = [...rows].sort((a, b) => {
        const av = (a as Record<string, unknown>)[sortKey]
        const bv = (b as Record<string, unknown>)[sortKey]
        if (['cantidad', 'horas', 'costo', 'sale_price'].includes(sortKey)) {
          const an = av == null ? -Infinity : Number(av)
          const bn = bv == null ? -Infinity : Number(bv)
          return sortDir === 'asc' ? an - bn : bn - an
        }
        const as_ = String(av || '').toLowerCase()
        const bs_ = String(bv || '').toLowerCase()
        if (as_ < bs_) return sortDir === 'asc' ? -1 : 1
        if (as_ > bs_) return sortDir === 'asc' ? 1 : -1
        return 0
      })
    }
    if (costoMin !== '') rows = rows.filter(r => (r.sale_price ?? 0) >= Number(costoMin))
    if (costoMax !== '') rows = rows.filter(r => (r.sale_price ?? 0) <= Number(costoMax))
    return rows
  }, [data, query, prodFilter, colFilters, sortKey, sortDir, costoMin, costoMax])

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)

  const onSort = (key: string) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir(['fecha', 'cantidad', 'costo'].includes(key) ? 'desc' : 'asc') }
  }

  // Chart data
  const productosEnRango = useMemo(() => {
    const s = new Set<string>()
    inRange.forEach(r => s.add(r.producto))
    const totals: Record<string, number> = {}
    inRange.forEach(r => { totals[r.producto] = (totals[r.producto] || 0) + r.cantidad })
    return Array.from(s).sort((a, b) => (totals[b] || 0) - (totals[a] || 0))
  }, [inRange])

  const barData = useMemo((): BarBucket[] => {
    const buckets = buildBuckets(range.from, range.to, granularity)
    const byKey: Record<string, BarBucket> = {}
    buckets.forEach(b => { byKey[b.key] = { label: b.label, segments: {}, total: 0 } })
    inRange.forEach(r => {
      const key = granularity === 'week' ? startOfWeekISO(r.fecha) : startOfMonthISO(r.fecha)
      if (!byKey[key]) return
      byKey[key].segments[r.producto] = (byKey[key].segments[r.producto] || 0) + r.cantidad
      byKey[key].total += r.cantidad
    })
    return buckets.map(b => byKey[b.key])
  }, [inRange, range, granularity])

  const donutData = useMemo((): DonutSlice[] => {
    const m: Record<string, number> = {}
    inRange.forEach(r => { m[r.producto] = (m[r.producto] || 0) + r.cantidad })
    return Object.entries(m).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value)
  }, [inRange])

  // KPIs
  const monthCurrent = todayISO.slice(0, 7)
  const prevMonthDate = useMemo(() => {
    const d = new Date(todayISO + 'T00:00:00')
    d.setDate(1); d.setMonth(d.getMonth() - 1)
    return d.toISOString().slice(0, 7)
  }, [todayISO])

  const totalCurrentMonth = useMemo(() =>
    data.filter(r => r.fecha.slice(0, 7) === monthCurrent).reduce((s, r) => s + r.cantidad, 0)
  , [data, monthCurrent])

  const totalPrevMonth = useMemo(() =>
    data.filter(r => r.fecha.slice(0, 7) === prevMonthDate).reduce((s, r) => s + r.cantidad, 0)
  , [data, prevMonthDate])

  const variationPct = totalPrevMonth === 0
    ? (totalCurrentMonth > 0 ? null : 0)
    : ((totalCurrentMonth - totalPrevMonth) / totalPrevMonth) * 100

  const totalRange = inRange.reduce((s, r) => s + r.cantidad, 0)
  const days = Math.max(1, Math.round(
    (new Date(range.to + 'T00:00:00').getTime() - new Date(range.from + 'T00:00:00').getTime())
    / (1000 * 60 * 60 * 24)
  ) + 1)
  const avgDaily = totalRange / days

  const bestDay = useMemo<{ fecha: string; total: number } | null>(() => {
    const m: Record<string, number> = {}
    inRange.forEach(r => { m[r.fecha] = (m[r.fecha] || 0) + r.cantidad })
    let best: { fecha: string; total: number } | null = null
    Object.entries(m).forEach(([fecha, total]) => { if (!best || total > best.total) best = { fecha, total } })
    return best
  }, [inRange])

  // Mes vs Mes
  const mvmRows = useMemo((): MvmRow[] => {
    const cur: Record<string, number> = {}, prev: Record<string, number> = {}
    data.forEach(r => {
      const m = r.fecha.slice(0, 7)
      if (m === monthCurrent) cur[r.producto] = (cur[r.producto] || 0) + r.cantidad
      if (m === prevMonthDate) prev[r.producto] = (prev[r.producto] || 0) + r.cantidad
    })
    const all = new Set([...Object.keys(cur), ...Object.keys(prev)])
    return Array.from(all).map(producto => {
      const actual = cur[producto] || 0
      const anterior = prev[producto] || 0
      const delta = anterior === 0 ? (actual === 0 ? 0 : 100) : ((actual - anterior) / anterior) * 100
      return { producto, actual, anterior, delta }
    }).sort((a, b) => b.actual - a.actual)
  }, [data, monthCurrent, prevMonthDate])

  const hasFilter = !!(query || prodFilter !== 'all' || costoMin !== '' || costoMax !== '' || Object.values(colFilters).some(v => {
    if (!v) return false
    if (Array.isArray(v)) return v.length > 0
    if (typeof v === 'object') return Object.values(v).some(Boolean)
    return !!v
  }))

  const thProps = { sortKey, sortDir, onSort, onFilterChange: setColFilter, openFilter, setOpenFilter }

  if (loading) return <div className="p-6 text-sm text-muted-foreground">Cargando producción…</div>
  if (fetchError) return <div className="p-6 text-sm text-destructive">Error al cargar: {fetchError}</div>

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
      {openFilter && <div className="fixed inset-0 z-30" onClick={() => setOpenFilter(null)} />}

      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Producción</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Bitácora de lotes de producción de tu finca.</p>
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
              downloadFile(`produccion_${new Date().toISOString().slice(0, 10)}.csv`, rowsToCSV(filtered))
              showToast(`Exportadas ${filtered.length} filas a CSV`)
            }}>
            Exportar CSV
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
                downloadFile(`produccion_${new Date().toISOString().slice(0, 10)}.csv`, rowsToCSV(filtered))
                showToast(`Exportadas ${filtered.length} filas a CSV`)
              }}>
              Exportar
            </Button>
          </div>
          {canWrite && (
          <Button variant="primary" size="md" iconLeft={<Icon name="plus" size={15} />}
            className="w-full justify-center sm:w-auto"
            onClick={() => guard(() => setModal({ kind: 'new' }))}>
            Nuevo lote
          </Button>
          )}
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-card border border-border rounded-lg p-4 flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            Producción este mes
          </span>
          <span className="text-[28px] font-bold text-foreground tabular-nums leading-tight">
            {fmtQty(totalCurrentMonth)}
          </span>
          <span className="text-sm text-muted-foreground">unidades totales</span>
        </div>
        <div className="bg-card border border-border rounded-lg p-4 flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            Mes anterior
          </span>
          <span className="text-[28px] font-bold text-foreground tabular-nums leading-tight">
            {fmtQty(totalPrevMonth)}
          </span>
          <span className="text-sm text-muted-foreground">unidades totales</span>
        </div>
        <div className="bg-card border border-border rounded-lg p-4 flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            Variación
          </span>
          <span className="text-[28px] font-bold tabular-nums leading-tight">
            {variationPct == null ? (
              <span className="text-muted-foreground flex items-center gap-1.5">
                <Icon name="minus" size={18} /> sin datos
              </span>
            ) : variationPct > 0.5 ? (
              <span className="text-success-foreground flex items-center gap-1.5">
                <Icon name="trending-up" size={20} />
                {'+' + variationPct.toFixed(0) + '%'}
              </span>
            ) : variationPct < -0.5 ? (
              <span className="text-destructive-900 flex items-center gap-1.5">
                <Icon name="trending-down" size={20} />
                {variationPct.toFixed(0) + '%'}
              </span>
            ) : (
              <span className="text-muted-foreground flex items-center gap-1.5">
                <Icon name="minus" size={18} />
                {variationPct.toFixed(0) + '%'}
              </span>
            )}
          </span>
          <span className="text-sm text-muted-foreground">vs. mes anterior</span>
        </div>
        <div className="bg-card border border-border rounded-lg p-4 flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            Promedio diario
          </span>
          <span className="text-[28px] font-bold text-foreground tabular-nums leading-tight">
            {fmtQty(avgDaily)}
          </span>
          <span className="text-sm text-muted-foreground">
            {bestDay ? `Mejor día: ${fmtFecha(bestDay.fecha)} · ${fmtQty(bestDay.total)}` : '—'}
          </span>
        </div>
      </div>

      {/* Period selector */}
      <PeriodBar
        period={period} setPeriod={setPeriod}
        customFrom={customFrom} customTo={customTo}
        setCustomFrom={setCustomFrom} setCustomTo={setCustomTo}
      />

      {/* Charts row: 2fr + 1fr on desktop, stacked on mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-4">
        {/* Bar chart */}
        <div className="bg-card border border-border rounded-lg p-5 flex flex-col min-w-0">
          <div className="flex items-start justify-between gap-3 flex-wrap mb-1">
            <div>
              <h3 className="text-[16px] font-semibold text-foreground tracking-tight leading-none mb-1">
                Producción por {granularity === 'week' ? 'semana' : 'mes'}
              </h3>
              <p className="text-xs text-muted-foreground">
                {fmtFecha(range.from)} → {fmtFecha(range.to)} ·{' '}
                {productosEnRango.length} {productosEnRango.length === 1 ? 'producto' : 'productos'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {/* Chart mode toggle */}
              <div className="inline-flex border border-border rounded-sm p-[2px] bg-muted gap-[2px]">
                {(['stacked', 'lines'] as const).map(m => (
                  <button key={m} type="button" onClick={() => setChartMode(m)}
                    className={cn(
                      'text-xs font-medium px-2.5 py-1 rounded-[4px] cursor-pointer transition-[background-color,color] duration-[120ms]',
                      chartMode === m ? 'bg-card text-foreground font-semibold shadow-xs' : 'text-muted-foreground hover:text-foreground',
                    )}>
                    {m === 'stacked' ? 'Barras' : 'Líneas'}
                  </button>
                ))}
              </div>
              {/* Granularity toggle */}
              <div className="inline-flex border border-border rounded-sm p-[2px] bg-muted gap-[2px]">
                {(['week', 'month'] as const).map(g => (
                  <button key={g} type="button" onClick={() => setGranularity(g)}
                    className={cn(
                      'text-xs font-medium px-2.5 py-1 rounded-[4px] cursor-pointer transition-[background-color,color] duration-[120ms]',
                      granularity === g ? 'bg-card text-foreground font-semibold shadow-xs' : 'text-muted-foreground hover:text-foreground',
                    )}>
                    {g === 'week' ? 'Semana' : 'Mes'}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {productosEnRango.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              No hay producción en el período seleccionado.
            </div>
          ) : (
            <>
              <BarChart data={barData} productos={productosEnRango} mode={chartMode} />
              <div className="flex flex-wrap gap-3 mt-2 justify-center">
                {productosEnRango.map(p => (
                  <span key={p} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="w-[10px] h-[10px] rounded-[2px] shrink-0" style={{ background: prodColorFor(p) }} />
                    {p}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Donut + MesVsMes */}
        <div className="bg-card border border-border rounded-lg p-5 flex flex-col min-w-0">
          <div className="mb-2">
            <h3 className="text-[16px] font-semibold text-foreground tracking-tight leading-none mb-1">
              Distribución por producto
            </h3>
            <p className="text-xs text-muted-foreground">
              Período visible · {fmtQty(totalRange)} unidades
            </p>
          </div>
          <DonutChart data={donutData} totalLabel="UNIDADES" />
          <MesVsMes rows={mvmRows} />
        </div>
      </div>

      {/* Filter bar */}
      <div className="space-y-2 md:space-y-0">
        {/* Mobile toggle */}
        <div className="flex items-center justify-between md:hidden">
          <span className="text-sm text-muted-foreground">{filtered.length} lotes</span>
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
          'gap-3.5 md:grid md:grid-cols-[1fr_240px]',
          filtersOpen ? 'grid grid-cols-1' : 'hidden md:grid',
        )}>
          <Input
            iconLeft={<Icon name="search" size={16} />}
            placeholder="Buscar lote, producto, responsable, insumo…"
            value={query}
            onChange={e => setQuery((e.target as HTMLInputElement).value)}
          />
          <SelectNative value={prodFilter} onChange={setProdFilter} className="h-9"
            options={[
              { value: 'all', label: 'Todos los productos' },
              ...productosDisponibles.map(p => ({ value: p, label: p })),
            ]}
          />
        </div>
        <div className="flex items-center gap-2 mt-2 md:mt-2">
          <span className="text-xs text-muted-foreground whitespace-nowrap">Precio/u.:</span>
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
            <p>No hay lotes que coincidan con los filtros actuales.</p>
            {hasFilter && (
              <Button variant="ghost" size="sm" className="mt-3" onClick={clearAll}>
                Limpiar filtros
              </Button>
            )}
          </div>
        )}
        {paginated.map(r => (
          <div key={r._uuid} className="bg-card border border-border rounded-lg p-4">
            <div className="mb-2">
              <p className="font-mono text-xs font-medium text-foreground">{r.id}</p>
              <div className="mt-1.5">
                <ProductoPill value={r.producto} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 mt-3 mb-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Cantidad</p>
                <p className="font-semibold tabular-nums text-foreground text-sm">
                  {r.cantidad.toLocaleString('es-CO')} <span className="text-xs text-muted-foreground font-normal">{r.unidad}</span>
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Fecha</p>
                <p className="text-foreground text-sm">{fmtFecha(r.fecha)}</p>
              </div>
            </div>
            {hasActions && <div className="flex gap-2 border-t border-border pt-3">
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
                <ThSortable col="id" label="Lote" {...thProps} filterKind="text" filterValue={colFilters['id'] ?? null} />
                <ThSortable col="fecha" label="Fecha" {...thProps} filterKind="daterange" filterValue={colFilters['fecha'] ?? null} />
                <ThSortable col="producto" label="Producto" {...thProps} filterKind="multi" filterOpts={productosDisponibles} filterValue={colFilters['producto'] ?? null} />
                <ThSortable col="cantidad" label="Cantidad" {...thProps} numeric filterKind="range" filterValue={colFilters['cantidad'] ?? null} />
                <ThSortable col="insumos" label="Insumos" {...thProps} filterKind="text" filterValue={colFilters['insumos'] ?? null} className="hidden lg:table-cell" />
                <ThSortable col="responsable" label="Responsable" {...thProps} filterKind="text" filterValue={colFilters['responsable'] ?? null} className="hidden lg:table-cell" />
                <ThSortable col="horas" label="Horas" {...thProps} numeric filterKind="range" filterValue={colFilters['horas'] ?? null} className="hidden lg:table-cell" />
                <ThSortable col="costo" label="Costo" {...thProps} numeric filterKind="range" filterValue={colFilters['costo'] ?? null} className="hidden lg:table-cell" />
                <ThSortable col="sale_price" label="Precio/u." {...thProps} numeric className="hidden xl:table-cell" filterValue={null} />
                <th className="bg-muted border-b border-border text-right hidden xl:table-cell px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">Ingreso est.</th>
                {hasActions && <th className="bg-muted border-b border-border text-right px-4 py-3.5 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                  Acciones
                </th>}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9}>
                    <div className="py-16 px-5 text-center text-sm text-muted-foreground">
                      <p className="text-base font-semibold text-muted-foreground mb-1">Sin resultados</p>
                      <p>No hay lotes que coincidan con los filtros actuales.</p>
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
                <tr key={r._uuid} className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors duration-[120ms]">
                  <td className="px-4 py-3.5">
                    <span className="font-mono text-xs font-medium text-foreground">{r.id}</span>
                  </td>
                  <td className="px-4 py-3.5 text-sm whitespace-nowrap">{fmtFecha(r.fecha)}</td>
                  <td className="px-4 py-3.5"><ProductoPill value={r.producto} /></td>
                  <td className="px-4 py-3.5 text-sm text-right tabular-nums">
                    <span className="font-semibold">{r.cantidad.toLocaleString('es-CO')}</span>{' '}
                    <span className="text-xs text-muted-foreground">{r.unidad}</span>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-muted-foreground max-w-[260px] truncate hidden lg:table-cell" title={formatSupplies(r.suppliesUsed)}>
                    {formatSupplies(r.suppliesUsed)}
                  </td>
                  <td className="px-4 py-3.5 text-sm hidden lg:table-cell">{r.responsable || '—'}</td>
                  <td className="px-4 py-3.5 text-sm text-right tabular-nums hidden lg:table-cell">
                    {r.horas == null ? '—' : r.horas}
                  </td>
                  <td className="px-4 py-3.5 text-sm text-right tabular-nums hidden lg:table-cell">{fmtMoney(r.costo)}</td>
                  <td className="hidden xl:table-cell px-4 py-3.5 text-sm text-right tabular-nums text-muted-foreground whitespace-nowrap">
                    {fmtCOP(r.sale_price)}
                  </td>
                  <td className="hidden xl:table-cell px-4 py-3.5 text-sm text-right font-medium text-foreground tabular-nums whitespace-nowrap">
                    {r.sale_price != null ? fmtCOP(r.cantidad * r.sale_price) : '—'}
                  </td>
                  {hasActions && <td className="px-4 py-3.5 text-right whitespace-nowrap">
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
          {modal.kind === 'import' ? (
            <ImportProdModal
              existingIds={data.map(r => r.id)}
              onCancel={() => setModal(null)}
              onImport={async rows => {
                try {
                  const result = await importLotes(rows)
                  setModal(null)
                  refetch()
                  if (result.errors.length > 0) {
                    showToast(`${result.created} importados · ${result.errors.length} con error`, result.created > 0 ? 'ok' : 'error')
                  } else {
                    showToast(`${result.created} ${result.created === 1 ? 'lote importado' : 'lotes importados'}`)
                  }
                } catch (e) {
                  showToast(e instanceof Error ? e.message : 'Error al importar', 'error')
                }
              }}
            />
          ) : (
            <div className="bg-card shadow-xl w-full h-full md:rounded-xl md:max-w-[560px] md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden"
              onClick={e => e.stopPropagation()}>
              {modal.kind === 'new' && (
                <LoteForm
                  title="Nuevo lote de producción"
                  sub="Registra un nuevo lote producido en tu finca."
                  productosCustom={productosDisponibles}
                  teamUsers={teamUsers}
                  onCancel={() => setModal(null)}
                  onSave={async row => {
                    try { await create(row); setModal(null); showToast(`Lote ${row.id || 'nuevo'} agregado`) }
                    catch (e) { showToast(e instanceof Error ? e.message : String(e), 'error') }
                  }}
                />
              )}
              {modal.kind === 'edit' && (
                <LoteForm
                  title={`Editar lote ${modal.row.id}`}
                  sub="Modifica los campos y guarda los cambios."
                  initial={modal.row}
                  productosCustom={productosDisponibles}
                  teamUsers={teamUsers}
                  onCancel={() => setModal(null)}
                  onSave={async row => {
                    try { await update(row); setModal(null); showToast(`Lote ${row.id} actualizado`) }
                    catch (e) { showToast(e instanceof Error ? e.message : String(e), 'error') }
                  }}
                />
              )}
              {modal.kind === 'delete' && (
                <>
                  <div className="px-6 py-5 border-b border-border shrink-0">
                    <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">Eliminar lote</h2>
                    <p className="text-sm text-muted-foreground">Esta acción no se puede deshacer.</p>
                  </div>
                  <div className="px-6 py-5 flex-1">
                    <p className="text-sm">
                      ¿Seguro que quieres eliminar el lote{' '}
                      <strong>{modal.row.id}</strong> ({modal.row.producto}, {fmtFecha(modal.row.fecha)})?
                    </p>
                  </div>
                  <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0">
                    <Button variant="secondary" onClick={() => setModal(null)}>Cancelar</Button>
                    <Button variant="danger" iconLeft={<Icon name="trash-2" size={15} />}
                      onClick={async () => {
                        try { await remove(modal.row._uuid); setModal(null); showToast(`Lote ${modal.row.id} eliminado`) }
                        catch (e) { showToast(e instanceof Error ? e.message : String(e), 'error') }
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

// ── Export ─────────────────────────────────────────────────────────────────────
export function ProduccionPage() {
  return (
    <AppLayout activeNav="produccion">
      <ProduccionContent />
    </AppLayout>
  )
}
