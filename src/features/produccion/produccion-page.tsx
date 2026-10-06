import React, { useState, useMemo, useRef, useEffect } from 'react'
import {
  fmtQty as fmtQuantity,
  roundQty,
  QTY_DECIMALS,
  QTY_INPUT_HINT,
  QTY_MAX,
  quantityFromClean,
} from '@/lib/quantity'
import { colMinWidth } from '@/lib/tableWidths'
import { isMissing } from '@/lib/requiredFields'
import { TextAction } from '@/components/ui/text-action'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import type { LoteProd, SupplyItem, CategoryGroup } from '@/features/produccion/types'
import {
  CATEGORY_GROUPS,
  CATEGORY_GROUP_LABEL,
  isInCategoryGroup,
} from '@/features/produccion/types'
import { productTypeFromLabel } from '@/features/produccion/produccionService'
import { Pagination } from '@/components/shared/Pagination'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { importLotes } from '@/features/produccion/produccionService'
import {
  IMPORT_HEADERS,
  productLabelsForOperation,
  exampleRowsForOperation,
  formatSupplies,
  parseCSV,
  parseImportRows,
  rowsToCSV,
  type ParsedImport,
} from '@/features/produccion/produccionCsv'
import {
  DECIMAL_INPUT_HINT,
  DECIMAL_LIMITS,
  fmtCOP,
  parseDecimalInput,
} from '@/features/produccion/numbers'
import { logCsvActivity, logCsvImport } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { syncAfterImport } from '@/lib/afterImport'
import { ExportButton } from '@/components/shared/ExportButton'
import { ImportButton } from '@/components/shared/ImportButton'
import { readImportFile } from '@/lib/importFile'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import { useProduccion } from '@/hooks/useProduccion'
import {
  createErrorMessage,
  createdBatchMessage,
  resolveSupply,
  supplyDeltas,
  supplyKey,
} from '@/features/produccion/produccionStock'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import { getUsuarios } from '@/features/usuarios/usuariosService'
import type { Usuario } from '@/features/usuarios/types'
import { adjustStock, StockReason } from '@/features/insumos/insumosService'
import type { Insumo } from '@/features/insumos/types'
import type { Crop } from '@/features/cultivos/types'
import { CROP_TYPE_LABEL } from '@/features/cultivos/types'
import { useActiveFacility } from '@/context/facility-context'
import { useStampImportFacility } from '@/hooks/useWriteFacility'
import { useRole } from '@/hooks/useRole'
import { EXPORT_ROLE_BLOCKED_MSG } from '@/lib/plan'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useTenantStatus } from '@/hooks/useTenantStatus'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { AppLayout } from '@/components/layout/AppLayout'
import { BatchDetailModal } from '@/features/produccion/BatchDetailModal'
import { ExpandableNote } from '@/components/shared/ExpandableNote'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NumberInput } from '@/components/ui/number-input'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { Chip } from '@/components/ui/chip'
import { Label } from '@/components/ui/label'
import { PageHeader } from '@/components/molecules/page-header'
import { KpiCard } from '@/components/molecules/kpi-card'
import { Segmented, Segment } from '@/components/molecules/segmented'
import { Notice } from '@/components/molecules/notice'
import { toneChip, type Tone } from '@/components/molecules/tones'
import { cn } from '@/lib/utils'
import { todayInBogota } from '@/lib/dates'
import { ApiError } from '@/lib/apiError'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'

function getCurrentUserUuid(): string {
  try {
    const t = localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')
    if (!t) return ''
    return JSON.parse(atob(t.split('.')[1])).user_id ?? ''
  } catch {
    return ''
  }
}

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

type SupplyDraft = {
  /** Inventory supply picked; empty for a line that is not linked to one. */
  supplyId: string
  name: string
  quantity: string
  unit: string
}

type LoteDraft = {
  id: string
  fecha: string
  producto: string
  cantidad: string
  unidad: string
  supplies: SupplyDraft[]
  responsable: string
  horas: string
  costo: string
  salePrice: string
  crop: string
  notas: string
}

type ModalState =
  | { kind: 'new' }
  | { kind: 'edit'; row: LoteProd }
  | { kind: 'delete'; row: LoteProd }
  | { kind: 'import' }
  | { kind: 'bulk-delete' }

// ── Constants ──────────────────────────────────────────────────────────────────
// Colombia's day, not the browser's: it caps the batch date the backend
// rejects as future against America/Bogota.
const TODAY = todayInBogota()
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
const PRODUCTOS_BASE = [
  'Leche',
  'Huevos',
  'Cultivo',
  'Carne',
  'Queso',
  'Miel',
  'Lana',
  'Frutas',
  'Hortalizas',
  'Café',
  'Otro',
]

const UNIDADES_PROD = ['L', 'kg', 'unidades', 'saco', 'caja', 'g', 'ml']

const UNIDAD_DEFAULT: Record<string, string> = {
  Leche: 'L',
  Huevos: 'unidades',
  Cultivo: 'kg',
  Carne: 'kg',
  Queso: 'kg',
  Miel: 'kg',
  Lana: 'kg',
  Frutas: 'kg',
  Hortalizas: 'kg',
  Café: 'kg',
}

// Mirrors TYPE_PREFIX in backend/production/models.py, which is what builds the
// real code (`LCH-2026-05-03-001`). The form only previews it: the backend
// assigns the sequence when the batch is saved.
const PROD_PREFIX: Record<string, string> = {
  Leche: 'LCH',
  Huevos: 'HVO',
  Cultivo: 'CTL',
  Carne: 'CRN',
  Queso: 'QSO',
  Miel: 'MIL',
  Lana: 'LNA',
  Frutas: 'FRU',
  Hortalizas: 'HRT',
  Café: 'CFE',
  Otro: 'OTR',
}

// Chart colors — product-specific, cannot be expressed as static Tailwind classes
const PROD_COLORS: Record<string, string> = {
  Leche: '#2196F3',
  Huevos: '#FFC107',
  Cultivo: '#4CAF50',
  Carne: '#C62828',
  Queso: '#F4A752',
  Miel: '#D97706',
  Lana: '#A6ACA6',
  Frutas: '#7E57C2',
  Hortalizas: '#5C9A78',
  Café: '#5D4037',
}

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
    if (!seen.has(key)) {
      seen.add(key)
      buckets.push({ key, label })
    }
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

function fmtQty(v: number) {
  if (!isFinite(v)) return '0'
  return v >= 1000
    ? (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k'
    : Math.round(v).toLocaleString('es-CO')
}

function downloadFile(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ── BarChart (SVG) ─────────────────────────────────────────────────────────────
function BarChart({
  data,
  productos,
  mode = 'stacked',
  height = 240,
}: {
  data: BarBucket[]
  productos: string[]
  mode?: 'stacked' | 'lines'
  height?: number
}) {
  const W = 760,
    H = height
  const PAD_L = 44,
    PAD_R = 16,
    PAD_T = 16,
    PAD_B = 32
  const innerW = W - PAD_L - PAD_R
  const innerH = H - PAD_T - PAD_B

  const containerRef = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<{ i: number; data: BarBucket } | null>(null)
  const [mousePos, setMousePos] = useState<{ x: number; y: number }>({ x: 0, y: 0 })

  const max = Math.max(1, ...data.map((d) => d.total))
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
  const fmt = (v: number) =>
    v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k' : Math.round(v).toString()
  const labelEvery = n > 24 ? Math.ceil(n / 12) : n > 12 ? 2 : 1

  return (
    <div
      ref={containerRef}
      className="relative w-full"
      onMouseMove={(e) => setMousePos({ x: e.clientX, y: e.clientY })}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="w-full"
        style={{ height }}
      >
        {/* Grid lines */}
        {yTicks.map((t, i) => (
          <line
            key={i}
            x1={PAD_L}
            x2={W - PAD_R}
            y1={yAt(t)}
            y2={yAt(t)}
            stroke="var(--color-border)"
            strokeDasharray="2 4"
          />
        ))}
        {/* Y axis labels */}
        {yTicks.map((t, i) => (
          <text
            key={i}
            x={PAD_L - 8}
            y={yAt(t)}
            textAnchor="end"
            dominantBaseline="middle"
            fontSize={10.5}
            fill="var(--color-muted-foreground)"
            fontFamily="var(--font-sans)"
          >
            {fmt(t)}
          </text>
        ))}
        {/* X axis labels */}
        {data.map(
          (d, i) =>
            i % labelEvery === 0 && (
              <text
                key={i}
                x={xAt(i)}
                y={H - PAD_B + 16}
                textAnchor="middle"
                fontSize={10.5}
                fill="var(--color-muted-foreground)"
                fontFamily="var(--font-sans)"
              >
                {d.label}
              </text>
            ),
        )}

        {/* Stacked bars */}
        {mode === 'stacked' &&
          data.map((d, i) => {
            let acc = 0
            const x = xAt(i) - barW / 2
            return (
              <g
                key={i}
                style={{
                  opacity: hover && hover.i !== i ? 0.3 : 1,
                  transition: 'opacity 180ms ease',
                }}
                onMouseEnter={(e) => {
                  setHover({ i, data: d })
                  setMousePos({ x: e.clientX, y: e.clientY })
                }}
                onMouseLeave={() => setHover(null)}
              >
                {productos.map((p) => {
                  const v = d.segments[p] || 0
                  if (v <= 0) return null
                  const y = yAt(acc + v)
                  const h = Math.max(0, yAt(acc) - yAt(acc + v))
                  acc += v
                  return (
                    <rect
                      key={p}
                      x={x}
                      y={y}
                      width={barW}
                      height={h}
                      fill={prodColorFor(p)}
                      rx={1}
                    />
                  )
                })}
                <rect
                  x={xAt(i) - groupW / 2}
                  y={PAD_T}
                  width={groupW}
                  height={innerH}
                  fill="transparent"
                />
              </g>
            )
          })}

        {/* Lines per product */}
        {mode === 'lines' &&
          productos.map((p) => {
            const pts = data.map((d, i) => `${xAt(i)},${yAt(d.segments[p] || 0)}`).join(' ')
            return (
              <g key={p}>
                <polyline
                  fill="none"
                  stroke={prodColorFor(p)}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={pts}
                />
                {data.map((d, i) => (
                  <circle
                    key={i}
                    cx={xAt(i)}
                    cy={yAt(d.segments[p] || 0)}
                    r={2.6}
                    fill={prodColorFor(p)}
                  />
                ))}
              </g>
            )
          })}

        {/* Total trend line over stacked bars */}
        {mode === 'stacked' && n > 1 && (
          <g>
            <polyline
              fill="none"
              stroke="var(--color-primary)"
              strokeOpacity={0.55}
              strokeWidth={2}
              points={data.map((d, i) => `${xAt(i)},${yAt(d.total)}`).join(' ')}
            />
            {data.map((d, i) => (
              <circle
                key={i}
                cx={xAt(i)}
                cy={yAt(d.total)}
                r={3}
                fill="var(--color-card)"
                stroke="var(--color-primary)"
                strokeWidth={2}
              />
            ))}
          </g>
        )}
      </svg>

      {/* Hover tooltip — portal to body, follows mouse cursor directly */}
      {hover &&
        createPortal(
          (() => {
            const tipW = 170
            const activeProds = productos.filter((p) => (hover.data.segments[p] || 0) > 0)
            const tipH = 20 + activeProds.length * 16 + 22
            const left =
              mousePos.x + 14 + tipW > window.innerWidth ? mousePos.x - tipW - 14 : mousePos.x + 14
            const top = mousePos.y - tipH / 2
            return (
              <div
                style={{
                  position: 'fixed',
                  left,
                  top,
                  width: tipW,
                  pointerEvents: 'none',
                  zIndex: 9999,
                  background: '#0F3D2A',
                  borderRadius: 6,
                  padding: '8px 10px 10px',
                  boxShadow: '0 4px 20px rgba(0,0,0,0.35)',
                }}
              >
                <div
                  style={{
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: '#fff',
                    marginBottom: 6,
                    fontFamily: 'var(--font-sans)',
                  }}
                >
                  {hover.data.label}
                </div>
                {activeProds.map((p) => (
                  <div
                    key={p}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}
                  >
                    <span
                      style={{
                        display: 'inline-block',
                        width: 8,
                        height: 8,
                        borderRadius: 1.5,
                        background: prodColorFor(p),
                        flexShrink: 0,
                      }}
                    />
                    <span
                      style={{
                        fontSize: 11,
                        color: 'rgba(255,255,255,0.9)',
                        flex: 1,
                        fontFamily: 'var(--font-sans)',
                      }}
                    >
                      {p}
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        color: '#fff',
                        fontWeight: 600,
                        fontFamily: 'var(--font-sans)',
                      }}
                    >
                      {fmt(hover.data.segments[p] || 0)}
                    </span>
                  </div>
                ))}
                <div
                  style={{
                    borderTop: '1px solid rgba(255,255,255,0.18)',
                    marginTop: 6,
                    paddingTop: 6,
                    display: 'flex',
                    justifyContent: 'space-between',
                  }}
                >
                  <span
                    style={{
                      fontSize: 11,
                      color: 'rgba(255,255,255,0.9)',
                      fontFamily: 'var(--font-sans)',
                    }}
                  >
                    Total
                  </span>
                  <span
                    style={{
                      fontSize: 11.5,
                      color: '#fff',
                      fontWeight: 700,
                      fontFamily: 'var(--font-sans)',
                    }}
                  >
                    {fmt(hover.data.total)}
                  </span>
                </div>
              </div>
            )
          })(),
          document.body,
        )}
    </div>
  )
}

// ── DonutChart (SVG) ───────────────────────────────────────────────────────────
function DonutChart({
  data,
  totalLabel = 'UNIDADES',
  stack = false,
}: {
  data: DonutSlice[]
  totalLabel?: string
  stack?: boolean
}) {
  const [hoveredI, setHoveredI] = useState<number | null>(null)
  const size = 168,
    cx = size / 2,
    cy = size / 2,
    r = 64,
    r2 = 44
  const total = data.reduce((s, d) => s + d.value, 0) || 1
  const fmt = (v: number) => (v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v).toString())

  const arc = (startA: number, endA: number) => {
    const [x1, y1] = [cx + r * Math.cos(startA), cy + r * Math.sin(startA)]
    const [x2, y2] = [cx + r * Math.cos(endA), cy + r * Math.sin(endA)]
    const [x3, y3] = [cx + r2 * Math.cos(endA), cy + r2 * Math.sin(endA)]
    const [x4, y4] = [cx + r2 * Math.cos(startA), cy + r2 * Math.sin(startA)]
    const large = endA - startA > Math.PI ? 1 : 0
    return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} L ${x3} ${y3} A ${r2} ${r2} 0 ${large} 0 ${x4} ${y4} Z`
  }

  let acc = 0
  const sliceData = data
    .map((d, i) => {
      if (d.value <= 0) return null
      const start = (acc / total) * Math.PI * 2 - Math.PI / 2
      acc += d.value
      const end = (acc / total) * Math.PI * 2 - Math.PI / 2
      if (end - start < 0.001) return null
      const midA = (start + end) / 2
      return { i, d, midA, path: arc(start, end) }
    })
    .filter(Boolean) as Array<{ i: number; d: DonutSlice; midA: number; path: string }>

  const hovered = hoveredI !== null ? data[hoveredI] : null

  return (
    <div className={stack ? 'flex flex-col gap-2 mt-1' : 'grid grid-cols-2 gap-4 mt-1'}>
      <div className={cn('w-full mx-auto', stack ? 'max-w-[240px]' : 'max-w-[280px]')}>
        <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-auto">
          {data.length === 0 ? (
            <circle
              cx={cx}
              cy={cy}
              r={(r + r2) / 2}
              fill="none"
              stroke="var(--color-border)"
              strokeWidth={r - r2}
            />
          ) : (
            sliceData.map(({ i, d, midA, path }) => (
              <path
                key={i}
                d={path}
                fill={prodColorFor(d.label)}
                onMouseEnter={() => setHoveredI(i)}
                onMouseLeave={() => setHoveredI(null)}
                style={{
                  opacity: hoveredI !== null && hoveredI !== i ? 0.3 : 1,
                  transform:
                    hoveredI === i
                      ? `translate(${(Math.cos(midA) * 5).toFixed(2)}px, ${(Math.sin(midA) * 5).toFixed(2)}px)`
                      : 'none',
                  transition: 'opacity 180ms ease, transform 180ms ease',
                  cursor: 'default',
                }}
              />
            ))
          )}
          <g textAnchor="middle" style={{ pointerEvents: 'none' }}>
            {hovered ? (
              <>
                <text
                  x={cx}
                  y={cy - 4}
                  fontSize={20}
                  fontWeight="700"
                  fill="var(--color-foreground)"
                  fontFamily="var(--font-sans)"
                >
                  {fmt(hovered.value)}
                </text>
                <text
                  x={cx}
                  y={cy + 14}
                  fontSize={9.5}
                  fill="var(--color-muted-foreground)"
                  fontFamily="var(--font-sans)"
                >
                  {hovered.label.length > 10 ? hovered.label.slice(0, 9) + '…' : hovered.label}
                </text>
              </>
            ) : (
              <>
                <text
                  x={cx}
                  y={cy - 4}
                  fontSize={22}
                  fontWeight="700"
                  fill="var(--color-foreground)"
                  fontFamily="var(--font-sans)"
                >
                  {fmt(data.reduce((s, d) => s + d.value, 0))}
                </text>
                <text
                  x={cx}
                  y={cy + 14}
                  fontSize={10}
                  fill="var(--color-muted-foreground)"
                  fontFamily="var(--font-sans)"
                >
                  {totalLabel}
                </text>
              </>
            )}
          </g>
        </svg>
      </div>
      <div className="flex flex-col gap-1.5 min-w-0">
        {data.length === 0 ? (
          <span className="text-sm text-muted-foreground">Sin datos en el período.</span>
        ) : (
          data.map((d, i) => (
            <div
              key={d.label}
              className="flex items-center gap-2 text-[12.5px] text-foreground cursor-default"
              style={{
                opacity: hoveredI !== null && hoveredI !== i ? 0.35 : 1,
                transition: 'opacity 180ms ease',
              }}
              onMouseEnter={() => setHoveredI(i)}
              onMouseLeave={() => setHoveredI(null)}
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ background: prodColorFor(d.label) }}
              />
              <span className="flex-1 min-w-0 truncate">{d.label}</span>
              <span className="font-semibold tabular-nums">{fmt(d.value)}</span>
              <span className="text-xs text-muted-foreground tabular-nums w-[38px] text-right">
                {Math.round((d.value / total) * 100)}%
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

// ── MesVsMes ───────────────────────────────────────────────────────────────────
function MesVsMes({ rows }: { rows: MvmRow[] }) {
  const fmt = (v: number) => (v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v).toString())
  return (
    <div className="mt-4 border-t border-border pt-3.5">
      <div className="grid grid-cols-[1.4fr_1fr_1fr_0.8fr] text-[10.5px] uppercase tracking-[0.06em] text-muted-foreground font-semibold px-1 pb-2">
        <div>Producto</div>
        <div className="text-right">Mes ant.</div>
        <div className="text-right">Este mes</div>
        <div className="text-right">Variación</div>
      </div>
      {rows.length === 0 && (
        <p className="text-sm text-muted-foreground py-4">Sin datos para comparar.</p>
      )}
      {rows.map((r) => {
        const deltaClass =
          r.delta > 0.5
            ? 'text-success-foreground'
            : r.delta < -0.5
              ? 'text-destructive-900'
              : 'text-muted-foreground'
        const sign = r.delta > 0 ? '+' : ''
        return (
          <div
            key={r.producto}
            className="grid grid-cols-[1.4fr_1fr_1fr_0.8fr] items-center text-[13px] px-1 py-2 border-t border-border tabular-nums"
          >
            <div className="flex items-center gap-2 font-medium text-foreground">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ background: prodColorFor(r.producto) }}
              />
              {r.producto}
            </div>
            <div className="text-right text-muted-foreground">{fmt(r.anterior)}</div>
            <div className="text-right text-foreground">{fmt(r.actual)}</div>
            <div className={cn('text-right font-semibold text-xs', deltaClass)}>
              {r.anterior === 0 && r.actual === 0
                ? '—'
                : r.anterior === 0
                  ? 'Nuevo'
                  : sign + r.delta.toFixed(0) + '%'}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── ExpandableSupplies ─────────────────────────────────────────────────────────
function ExpandableSupplies({ supplies }: { supplies: SupplyItem[] }) {
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (expanded) return
    const id = requestAnimationFrame(() => {
      const el = ref.current
      if (!el) return
      setOverflows(el.scrollHeight > el.clientHeight + 2)
    })
    return () => cancelAnimationFrame(id)
  }, [supplies, expanded])

  if (!supplies || supplies.length === 0)
    return <span className="text-xs text-muted-foreground">—</span>

  return (
    <div>
      <div
        ref={ref}
        className={cn(
          'overflow-hidden transition-[max-height] duration-300 ease-in-out',
          expanded ? 'max-h-[600px]' : 'max-h-[3em]',
        )}
      >
        {supplies.map((s, i) => (
          <span key={i} className="text-xs text-muted-foreground">
            {i > 0 && ', '}
            {s.name}{' '}
            <span className="text-primary font-semibold italic">
              ({s.quantity} {s.unit})
            </span>
          </span>
        ))}
      </div>
      {(overflows || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="text-xs text-primary hover:underline mt-0.5 cursor-pointer"
        >
          {expanded ? 'Ver menos' : 'Ver más'}
        </button>
      )}
    </div>
  )
}

// ── ProductoPill ───────────────────────────────────────────────────────────────
function ProductoPill({ value }: { value: string }) {
  const c = prodColorFor(value)
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap"
      style={{
        background: `color-mix(in oklch, ${c} 18%, white)`,
        color: c,
        borderColor: `color-mix(in oklch, ${c} 35%, white)`,
      }}
    >
      {value}
    </span>
  )
}

// ── PeriodBar ──────────────────────────────────────────────────────────────────
function PeriodBar({
  period,
  setPeriod,
  customFrom,
  customTo,
  setCustomFrom,
  setCustomTo,
}: {
  period: string
  setPeriod: (p: string) => void
  customFrom: string
  customTo: string
  setCustomFrom: (v: string) => void
  setCustomTo: (v: string) => void
}) {
  const opts = [
    { id: '7d', label: '7 días' },
    { id: '30d', label: '30 días' },
    { id: '90d', label: '90 días' },
    { id: 'year', label: 'Año' },
    { id: 'custom', label: 'Personalizado' },
  ]
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <Segmented
        value={period}
        onValueChange={setPeriod}
        ariaLabel="Período"
        className="max-md:w-full md:w-fit"
      >
        {opts.map((o) => (
          <Segment key={o.id} value={o.id}>
            {o.id === 'custom' && <Icon name="calendar-range" size={14} />}
            {o.label}
          </Segment>
        ))}
      </Segmented>
      {period === 'custom' && (
        <div className="inline-flex items-center gap-2 flex-wrap">
          <DatePickerInput value={customFrom} onChange={setCustomFrom} max={TODAY} />
          <span className="text-sm text-muted-foreground">→</span>
          <DatePickerInput value={customTo} onChange={setCustomTo} max={TODAY} />
        </div>
      )}
    </div>
  )
}

// ── CustomSelect ───────────────────────────────────────────────────────────────
function CustomSelect({
  value,
  onChange,
  options,
  placeholder,
  searchable,
  className,
}: {
  value: string
  onChange: (v: string) => void
  options: Array<{ label: string; value: string; sub?: string }>
  placeholder?: string
  searchable?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const selected = options.find((o) => o.value === value)

  useEffect(() => {
    if (!open) {
      setSearch('')
      return
    }
    const close = (e: MouseEvent) => {
      if (
        !(e.target as Element)?.closest('[data-csel-drop]') &&
        !(e.target as Element)?.closest('[data-csel-trigger]')
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const filtered =
    searchable && search.trim()
      ? options.filter(
          (o) =>
            o.label.toLowerCase().includes(search.toLowerCase()) ||
            (o.sub ?? '').toLowerCase().includes(search.toLowerCase()),
        )
      : options

  return (
    <div className="relative w-full">
      <button
        type="button"
        ref={triggerRef}
        data-csel-trigger=""
        onClick={() => {
          setRect(triggerRef.current?.getBoundingClientRect() ?? null)
          setOpen((o) => !o)
        }}
        className={cn(
          'h-10 max-md:h-12 w-full px-3 border border-border rounded-lg max-md:rounded-xl text-md bg-white text-left flex items-center justify-between gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
          className,
        )}
      >
        <span className={cn('truncate', selected ? 'text-foreground' : 'text-muted-foreground')}>
          {selected?.label ?? placeholder ?? '—'}
        </span>
        <Icon
          name="chevron-down"
          size={14}
          className={cn(
            'text-muted-foreground shrink-0 transition-transform duration-200',
            open && 'rotate-180',
          )}
        />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-csel-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: rect.left,
              width: Math.max(rect.width, 200),
              zIndex: 9999,
            }}
            className="bg-card border border-border rounded-lg shadow-xl overflow-hidden animate-tc-fade-up flex flex-col"
          >
            {searchable && (
              <div className="px-2 pt-2 pb-1 border-b border-border">
                <input
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar…"
                  className="w-full h-7 px-2 text-xs border border-border rounded focus:outline-none focus:border-primary bg-muted"
                />
              </div>
            )}
            <div className="max-h-52 overflow-y-auto">
              {filtered.length === 0 && (
                <p className="px-3 py-4 text-xs text-muted-foreground italic text-center">
                  Sin resultados
                </p>
              )}
              {filtered.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onMouseDown={() => {
                    onChange(o.value)
                    setOpen(false)
                  }}
                  className={cn(
                    'w-full px-3 py-2 text-sm text-left cursor-pointer transition-colors duration-[100ms] flex items-center justify-between gap-2',
                    o.value === value
                      ? 'bg-primary/10 text-primary font-semibold'
                      : 'text-foreground hover:bg-muted',
                  )}
                >
                  <span className="truncate">{o.label}</span>
                  {o.sub && <span className="text-xs text-muted-foreground shrink-0">{o.sub}</span>}
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

// ── DatePickerInput ────────────────────────────────────────────────────────────
function DatePickerInput({
  value,
  onChange,
  max,
  className,
}: {
  value: string
  onChange: (v: string) => void
  max?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const parsed = value ? new Date(value + 'T12:00:00') : null
  const today = new Date()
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

  const canGoNext =
    !max ||
    viewYear < parseInt(max.slice(0, 4)) ||
    (viewYear === parseInt(max.slice(0, 4)) && viewMonth < parseInt(max.slice(5, 7)) - 1)
  const prevMonth = () => (viewMonth === 0 ? (setVY((y) => y - 1), setVM(11)) : setVM((m) => m - 1))
  const nextMonth = () => {
    if (!canGoNext) return
    if (viewMonth === 11) {
      setVY((y) => y + 1)
      setVM(0)
    } else {
      setVM((m) => m + 1)
    }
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
  const isDisabled = (day: number) => {
    if (!max) return false
    const mm = String(viewMonth + 1).padStart(2, '0')
    const dd = String(day).padStart(2, '0')
    return `${viewYear}-${mm}-${dd}` > max
  }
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
          'h-10 max-md:h-12 px-3 border border-border rounded-lg max-md:rounded-xl text-md bg-white text-left flex items-center justify-between gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
          className,
        )}
        style={{ minWidth: 148 }}
      >
        <span className={display ? 'text-foreground' : 'text-muted-foreground'}>
          {display || 'DD/MM/AAAA'}
        </span>
        <Icon name="calendar" size={15} className="text-muted-foreground shrink-0" />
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

// ── FilterPopover ──────────────────────────────────────────────────────────────
const inputCls =
  'w-full h-8 px-2.5 text-xs border border-border rounded-md focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring transition-[border-color,box-shadow] duration-[120ms]'

function FilterPopover({
  colLabel,
  kind,
  options = [],
  value,
  onChange,
  onClose,
  rect,
}: {
  colLabel: string
  kind: FilterKind
  options?: string[]
  value: ColFilterVal
  onChange: (v: ColFilterVal) => void
  onClose: () => void
  rect: DOMRect
}) {
  const pos = { top: rect.bottom + 6, left: rect.left }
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
  const box =
    'fixed z-[200] min-w-[220px] bg-card border border-border rounded-md shadow-lg p-2.5 flex flex-col gap-1.5'
  const ttl =
    'text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground px-1.5 pt-1 pb-0.5'

  if (kind === 'text')
    return (
      <div className={box} style={pos}>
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

  if (kind === 'range') {
    const v = (value as RangeFilter) || { min: '', max: '' }
    return (
      <div className={box} style={pos}>
        <p className={ttl}>Rango</p>
        <div className="flex flex-col gap-1.5">
          <NumberInput
            bare
            decimals={0}
            placeholder="Mín"
            value={v.min}
            onValueChange={(nv) => onChange({ ...v, min: nv })}
            className={inputCls}
          />
          <NumberInput
            bare
            decimals={0}
            placeholder="Máx"
            value={v.max}
            onValueChange={(nv) => onChange({ ...v, max: nv })}
            className={inputCls}
          />
        </div>
        {foot(() => onChange({ min: '', max: '' }))}
      </div>
    )
  }

  if (kind === 'daterange') {
    const v = (value as DateRangeFilter) || { from: '', to: '' }
    return (
      <div className={box} style={{ ...pos, minWidth: 200 }}>
        <p className={ttl}>Rango de fechas</p>
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-muted-foreground px-0.5">Desde</span>
            <DatePickerInput
              value={v.from}
              onChange={(val) => onChange({ ...v, from: val })}
              max={TODAY}
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-muted-foreground px-0.5">Hasta</span>
            <DatePickerInput
              value={v.to}
              onChange={(val) => onChange({ ...v, to: val })}
              max={TODAY}
            />
          </div>
        </div>
        {foot(() => onChange({ from: '', to: '' }))}
      </div>
    )
  }

  // multi
  const sel = Array.isArray(value) ? value : []
  const toggle = (opt: string) =>
    onChange(sel.includes(opt) ? sel.filter((s) => s !== opt) : [...sel, opt])
  return (
    <div className={box} style={pos}>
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

// ── ThSortable ─────────────────────────────────────────────────────────────────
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
  const filterBtnRef = useRef<HTMLButtonElement>(null)
  const [filterRect, setFilterRect] = useState<DOMRect | null>(null)

  useEffect(() => {
    if (open && filterBtnRef.current) {
      setFilterRect(filterBtnRef.current.getBoundingClientRect())
    }
  }, [open])

  const hasFilter =
    filterKind &&
    ((filterKind === 'text' && !!filterValue) ||
      (filterKind === 'multi' && Array.isArray(filterValue) && filterValue.length > 0) ||
      (filterKind === 'daterange' &&
        filterValue != null &&
        ((filterValue as DateRangeFilter).from || (filterValue as DateRangeFilter).to)) ||
      (filterKind === 'range' &&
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
      <div className="inline-flex items-center gap-1 px-4 py-3">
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
          <button
            ref={filterBtnRef}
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
        {open &&
          filterRect &&
          createPortal(
            <FilterPopover
              colLabel={label}
              kind={filterKind!}
              options={filterOpts}
              value={filterValue}
              onChange={(v) => onFilterChange(col, v)}
              onClose={() => setOpenFilter(null)}
              rect={filterRect}
            />,
            document.body,
          )}
      </div>
    </th>
  )
}

// ── ModalShell ─────────────────────────────────────────────────────────────────
/** Shared look of every modal of this page: icon chip, title, subtitle, close, footer. */
function ModalShell({
  icon,
  tone = 'primary',
  title,
  sub,
  onClose,
  footer,
  className,
  children,
}: {
  icon: string
  tone?: Tone
  title: React.ReactNode
  sub?: React.ReactNode
  onClose: () => void
  footer: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        'bg-card shadow-xl w-full h-full md:h-auto md:rounded-2xl md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden',
        className,
      )}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="px-6 py-5 border-b border-border shrink-0 flex items-start gap-3.5">
        <span
          className={cn(
            'size-10 shrink-0 rounded-lg flex items-center justify-center',
            toneChip[tone],
          )}
        >
          <Icon name={icon} size={20} />
        </span>
        <div className="flex-1 min-w-0">
          <h2 className="text-xl font-bold text-foreground tracking-tight mb-1">{title}</h2>
          {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
        </div>
        <IconButton variant="ghost" aria-label="Cerrar" onClick={onClose}>
          <Icon name="x" size={16} />
        </IconButton>
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1">{children}</div>
      <div className="flex justify-end gap-2.5 px-6 py-3.5 border-t border-border bg-muted shrink-0 max-md:flex-col-reverse max-md:[&>button]:w-full">
        {footer}
      </div>
    </div>
  )
}

// ── LoteForm ───────────────────────────────────────────────────────────────────
const LEGACY_PREFIX = 'legacy:'

function LoteForm({
  initial,
  onCancel,
  onSave,
  title,
  sub,
  teamUsers,
  insumos,
  crops,
  isAdmin,
  currentUserId,
}: {
  initial?: LoteProd
  onCancel: () => void
  onSave: (l: LoteProd) => void
  title: string
  sub: string
  teamUsers: Usuario[]
  insumos: Insumo[]
  crops: Crop[]
  isAdmin: boolean
  currentUserId: string
}) {
  const today = todayInBogota()
  const [draft, setDraft] = useState<LoteDraft>(() =>
    initial
      ? {
          id: initial.id ?? '',
          fecha: initial.fecha ?? today,
          producto: initial.producto ?? 'Leche',
          cantidad: String(initial.cantidad ?? ''),
          unidad: initial.unidad ?? '',
          supplies:
            (initial.suppliesUsed ?? []).length > 0
              ? (initial.suppliesUsed ?? []).map((s) => ({
                  supplyId: s.supply_id ?? resolveSupply(s, insumos)?._uuid ?? '',
                  name: s.name ?? '',
                  quantity: String(s.quantity ?? ''),
                  unit: s.unit ?? '',
                }))
              : [{ supplyId: '', name: '', quantity: '', unit: '' }],
          responsable: initial.responsable ?? '',
          horas: initial.horas != null ? String(initial.horas) : '',
          costo: initial.costo != null ? String(initial.costo) : '',
          salePrice: initial.sale_price != null ? String(initial.sale_price) : '',
          crop: initial.crop ?? '',
          notas: initial.notas ?? '',
        }
      : {
          id: '',
          fecha: today,
          producto: 'Leche',
          cantidad: '',
          unidad: 'L',
          supplies: [{ supplyId: '', name: '', quantity: '', unit: '' }],
          responsable: isAdmin ? '' : currentUserId,
          horas: '',
          costo: '',
          salePrice: '',
          crop: '',
          notas: '',
        },
  )
  const initialRef = useRef(draft)

  const set = <K extends keyof LoteDraft>(k: K, v: LoteDraft[K]) =>
    setDraft((d) => ({ ...d, [k]: v }))

  const allowsCrop = isInCategoryGroup(productTypeFromLabel(draft.producto), 'cultivos')

  const onProdChange = (v: string) => {
    setDraft((d) => ({
      ...d,
      producto: v,
      unidad: UNIDAD_DEFAULT[v] && !initial ? UNIDAD_DEFAULT[v] : d.unidad,
      // Only the cultivos family may point at a crop; the backend rejects the rest.
      crop: isInCategoryGroup(productTypeFromLabel(v), 'cultivos') ? d.crop : '',
    }))
  }

  const setSupply = (i: number, patch: Partial<SupplyDraft>) =>
    setDraft((d) => ({
      ...d,
      supplies: d.supplies.map((s, j) => (j === i ? { ...s, ...patch } : s)),
    }))

  // On edit the stock already paid for the original consumption, so only the
  // increase has to fit in what is left.
  const originalQty = useMemo(() => {
    const m = new Map<string, number>()
    for (const s of initial?.suppliesUsed ?? []) {
      const k = supplyKey(s, insumos)
      m.set(k, (m.get(k) ?? 0) + Number(s.quantity || 0))
    }
    return m
  }, [initial, insumos])

  const prefix =
    PROD_PREFIX[draft.producto] ??
    (draft.producto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .slice(0, 3)
      .toUpperCase() ||
      'OTR')
  const codePreview = initial
    ? initial.id
    : draft.fecha
      ? `${prefix}-${draft.fecha}-###`
      : `${prefix}-###`

  const cantidadNum = quantityFromClean(draft.cantidad)
  const horasNum = parseDecimalInput(draft.horas)
  const costoNum = parseDecimalInput(draft.costo)
  const salePriceNum = parseDecimalInput(draft.salePrice)

  const cantidadError =
    draft.cantidad.trim() === ''
      ? null
      : cantidadNum === null
        ? QTY_INPUT_HINT
        : cantidadNum <= 0 || cantidadNum > QTY_MAX
          ? 'La cantidad debe ser mayor que 0.'
          : null
  const horasError =
    draft.horas.trim() === ''
      ? null
      : horasNum === null
        ? DECIMAL_INPUT_HINT
        : horasNum < 0 || horasNum > DECIMAL_LIMITS.hours
          ? 'Las horas deben estar entre 0 y 999,99.'
          : null
  const moneyError = (raw: string, n: number | null) =>
    raw.trim() === ''
      ? null
      : n === null
        ? DECIMAL_INPUT_HINT
        : n < 0 || n > DECIMAL_LIMITS.money
          ? 'El valor debe ser positivo y menor a 10.000 millones.'
          : null
  const costoError = moneyError(draft.costo, costoNum)
  const salePriceError = moneyError(draft.salePrice, salePriceNum)

  const lineQty = (s: SupplyDraft) => quantityFromClean(s.quantity)
  const lineError = (s: SupplyDraft) => {
    if (!s.name || s.quantity.trim() === '') return null
    const q = lineQty(s)
    if (q === null) return QTY_INPUT_HINT
    if (q <= 0) return 'La cantidad debe ser mayor que 0.'
    return null
  }
  const overStockFor = (s: SupplyDraft) => {
    const ins = s.supplyId ? insumos.find((x) => x._uuid === s.supplyId) : undefined
    const q = lineQty(s)
    if (!ins || q === null) return false
    return roundQty(q - (originalQty.get(ins._uuid) ?? 0)) > ins.cantidad
  }

  const isDirty = JSON.stringify(draft) !== JSON.stringify(initialRef.current)
  const noOverStock = draft.supplies.every((s) => !overStockFor(s))
  const suppliesOk = draft.supplies.every((s) => !lineError(s))
  const hasValidInsumo = draft.supplies.some((s) => s.name.trim() && (lineQty(s) ?? 0) > 0)
  const valid =
    draft.fecha &&
    draft.producto.trim() &&
    cantidadNum !== null &&
    !cantidadError &&
    draft.unidad &&
    // A non-admin cannot choose the responsible: the backend assigns them on
    // create and refuses the key on edit, so the form does not demand it.
    (!isAdmin || draft.responsable.trim()) &&
    horasNum !== null &&
    !horasError &&
    !costoError &&
    !salePriceError &&
    !isMissing(draft.costo, initialRef.current.costo, !!initial) &&
    !isMissing(draft.salePrice, initialRef.current.salePrice, !!initial) &&
    hasValidInsumo &&
    suppliesOk &&
    noOverStock
  const fldCls = 'max-md:h-12 max-md:rounded-xl'
  const lblCls = 'text-xs font-semibold text-foreground'
  const req = <span className="text-accent ml-0.5">*</span>
  const opt = <span className="font-normal text-muted-foreground">(opcional)</span>
  const fieldError = (msg: string | null) =>
    msg ? <span className="text-2xs text-destructive">{msg}</span> : null
  const row = (lbl: string, children: React.ReactNode, required = false, htmlFor?: string) => (
    <div className="flex flex-col gap-1.5">
      {htmlFor ? (
        <Label htmlFor={htmlFor} required={required} className="mb-0">
          {lbl}
        </Label>
      ) : (
        <span className={lblCls}>
          {lbl}
          {required && req}
        </span>
      )}
      {children}
    </div>
  )

  const cropOptions = [
    { label: 'Sin cultivo', value: '' },
    ...crops.map((c) => ({
      label: `${c.code} · ${CROP_TYPE_LABEL[c.type] ?? c.type}${c.variety ? ` ${c.variety}` : ''}`,
      value: c.id,
    })),
    // The crop stored on the batch may be out of this view (another facility).
    ...(draft.crop && !crops.some((c) => c.id === draft.crop)
      ? [{ label: 'Cultivo actual (no visible en esta sede)', value: draft.crop }]
      : []),
  ]

  return (
    <ModalShell
      icon={initial ? 'pencil' : 'layers'}
      tone="success"
      title={title}
      sub={sub}
      onClose={onCancel}
      className="md:max-w-[560px]"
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
                _uuid: initial?._uuid ?? '',
                id: initial?.id ?? '',
                fecha: draft.fecha,
                producto: draft.producto.trim(),
                cantidad: cantidadNum ?? 0,
                unidad: draft.unidad,
                suppliesUsed: draft.supplies
                  .filter((s) => s.name.trim())
                  .map((s) => ({
                    name: s.name.trim(),
                    quantity: lineQty(s) ?? 0,
                    unit: s.unit.trim() || 'unidad',
                    ...(s.supplyId ? { supply_id: s.supplyId } : {}),
                  })),
                responsable: draft.responsable,
                horas: horasNum,
                // The current value goes back as it is, so an edit that does not
                // touch them keeps them; an emptied field clears it on purpose.
                costo: draft.costo.trim() === '' ? null : costoNum,
                sale_price: draft.salePrice.trim() === '' ? null : salePriceNum,
                crop: allowsCrop ? draft.crop || null : null,
                notas: draft.notas,
              })
            }
          >
            Guardar
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3.5">
        {/* Row 1: Lote ID | Responsable */}
        <div className="flex flex-col gap-1.5">
          <span className={lblCls}>Lote (ID)</span>
          <div className="h-10 max-md:h-12 px-3 border border-border rounded-lg max-md:rounded-xl text-md font-mono text-muted-foreground bg-muted flex items-center select-all overflow-hidden">
            {codePreview || (
              <span className="italic font-sans opacity-60">Pendiente de sincronizar</span>
            )}
          </div>
          {!initial && (
            <span className="text-2xs text-muted-foreground">
              El número final se asigna al guardar.
            </span>
          )}
        </div>
        {row(
          'Responsable',
          isAdmin ? (
            <CustomSelect
              value={draft.responsable}
              onChange={(v) => set('responsable', v)}
              options={[
                { label: '— Sin asignar —', value: '' },
                ...teamUsers
                  .filter((u) => u.position.toLowerCase() !== 'veterinario')
                  .map((u) => ({
                    label: u.position ? `${u.nombre} - ${u.position}` : u.nombre,
                    value: u._uuid,
                  })),
              ]}
              placeholder="— Seleccionar responsable —"
            />
          ) : (
            <Input
              className={fldCls}
              type="text"
              value={(() => {
                const u = teamUsers.find((u) => u._uuid === draft.responsable)
                return u
                  ? u.position
                    ? `${u.nombre} - ${u.position}`
                    : u.nombre
                  : draft.responsable || 'Sin asignar'
              })()}
              disabled
              readOnly
            />
          ),
          isAdmin,
        )}
        {/* Row 2: Producto (chips) */}
        <div className="md:col-span-2">
          {row(
            'Producto',
            <div role="group" aria-label="Producto" className="flex flex-wrap gap-1.5">
              {PRODUCTOS_BASE.map((p) => (
                <Chip key={p} active={draft.producto === p} onClick={() => onProdChange(p)}>
                  {p}
                </Chip>
              ))}
            </div>,
            true,
          )}
        </div>
        {/* Row 3: Fecha | Cantidad */}
        {row(
          'Fecha',
          <DatePickerInput
            value={draft.fecha}
            onChange={(v) => set('fecha', v)}
            max={TODAY}
            className="w-full"
          />,
          true,
        )}
        {row(
          'Cantidad',
          <>
            <NumberInput
              id="lote-cantidad"
              className={fldCls}
              invalid={!!cantidadError}
              placeholder="0"
              decimals={QTY_DECIMALS}
              value={draft.cantidad}
              onValueChange={(nv) => set('cantidad', nv)}
            />
            {fieldError(cantidadError)}
          </>,
          true,
          'lote-cantidad',
        )}
        {row(
          'Unidad',
          <CustomSelect
            value={draft.unidad}
            onChange={(v) => set('unidad', v)}
            options={UNIDADES_PROD.map((u) => ({ label: u, value: u }))}
          />,
          true,
        )}
        {row(
          'Horas de trabajo',
          <>
            <NumberInput
              id="lote-horas"
              className={fldCls}
              invalid={!!horasError}
              placeholder="0"
              value={draft.horas}
              onValueChange={(nv) => set('horas', nv)}
            />
            {fieldError(horasError)}
          </>,
          true,
          'lote-horas',
        )}
        {/* Cultivo (only the cultivos family can point at one) */}
        {allowsCrop && (
          <div className="md:col-span-2 flex flex-col gap-1.5">
            <span className={lblCls}>Cultivo {opt}</span>
            <CustomSelect
              value={draft.crop}
              onChange={(v) => set('crop', v)}
              options={cropOptions}
              placeholder="Sin cultivo"
              searchable
            />
            {crops.length === 0 && (
              <span className="text-2xs text-muted-foreground">
                No hay cultivos registrados en esta vista.
              </span>
            )}
          </div>
        )}
        {/* Insumos consumidos (full width) */}
        <div className="md:col-span-2 flex flex-col gap-1.5">
          <span className={lblCls}>Insumos consumidos{req}</span>
          <div className="flex flex-col gap-2">
            {draft.supplies.map((s, i) => {
              const ins = s.supplyId ? insumos.find((x) => x._uuid === s.supplyId) : undefined
              const overStock = overStockFor(s)
              const qtyError = lineError(s)
              const usedIds = new Set(
                draft.supplies.filter((x, j) => j !== i && x.supplyId).map((x) => x.supplyId),
              )
              const selectValue = s.supplyId || (s.name ? `${LEGACY_PREFIX}${s.name}` : '')
              const options = insumos
                .filter((x) => !usedIds.has(x._uuid))
                .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
                .map((x) => ({ label: x.nombre, value: x._uuid, sub: x.unidad }))
              if (!s.supplyId && s.name) {
                options.unshift({
                  label: `${s.name} (sin vínculo al inventario)`,
                  value: selectValue,
                  sub: s.unit,
                })
              }
              return (
                <div
                  key={i}
                  className="flex flex-col gap-1 rounded-xl border border-border bg-background p-2.5"
                >
                  <div className="flex flex-wrap gap-2 items-center">
                    <div className="flex-1 min-w-[160px]">
                      <CustomSelect
                        value={selectValue}
                        onChange={(v) => {
                          if (v.startsWith(LEGACY_PREFIX)) return
                          const found = insumos.find((x) => x._uuid === v)
                          setSupply(i, {
                            supplyId: v,
                            name: found?.nombre ?? '',
                            unit: found?.unidad ?? s.unit,
                          })
                        }}
                        options={options}
                        placeholder="Seleccionar insumo…"
                        searchable
                      />
                    </div>
                    <div className="w-24 shrink-0">
                      <NumberInput
                        aria-label={`Cantidad de ${s.name || 'insumo'}`}
                        className={cn(
                          fldCls,
                          overStock && 'border-warning-dot ring-[3px] ring-warning-100',
                        )}
                        invalid={!!qtyError}
                        placeholder="Cant."
                        decimals={QTY_DECIMALS}
                        value={s.quantity}
                        onValueChange={(nv) => setSupply(i, { quantity: nv })}
                      />
                    </div>
                    <div className="h-10 max-md:h-12 w-20 px-2 border border-border rounded-lg max-md:rounded-xl text-sm text-muted-foreground bg-muted flex items-center shrink-0">
                      {s.unit || '—'}
                    </div>
                    <IconButton
                      variant="ghost"
                      aria-label="Quitar insumo"
                      onClick={() =>
                        set(
                          'supplies',
                          draft.supplies.filter((_, j) => j !== i),
                        )
                      }
                      className="text-destructive hover:bg-destructive-100"
                    >
                      <Icon name="x" size={14} />
                    </IconButton>
                  </div>
                  {fieldError(qtyError)}
                  {ins && (
                    <div className="pl-1 flex items-center gap-2">
                      <span className="text-2xs text-muted-foreground">
                        Stock disponible:{' '}
                        <span
                          className={cn(
                            'font-semibold',
                            overStock ? 'text-warning-foreground' : 'text-foreground',
                          )}
                        >
                          {ins.cantidad.toLocaleString('es-CO')} {ins.unidad}
                        </span>
                      </span>
                      {overStock && (
                        <span className="text-2xs font-semibold text-warning-foreground flex items-center gap-1">
                          <Icon name="triangle-alert" size={12} /> Supera el stock disponible
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
            <TextAction
              className="self-start"
              icon={<Icon name="plus" size={14} />}
              onClick={() =>
                set('supplies', [
                  ...draft.supplies,
                  { supplyId: '', name: '', quantity: '', unit: '' },
                ])
              }
            >
              Agregar insumo
            </TextAction>
            {!initial && (
              <span className="text-2xs text-muted-foreground">
                Al guardar se descuenta del stock de cada insumo lo que registres aquí.
              </span>
            )}
          </div>
        </div>
        {/* Costo | Precio de venta */}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="lote-costo" required className="mb-0">
            Costo de producción (COP)
          </Label>
          <NumberInput
            id="lote-costo"
            className={fldCls}
            invalid={!!costoError}
            placeholder="Costo total del lote"
            value={draft.costo}
            onValueChange={(nv) => set('costo', nv)}
          />
          {costoError
            ? fieldError(costoError)
            : costoNum !== null && (
                <span className="text-2xs text-muted-foreground">{fmtCOP(costoNum)}</span>
              )}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="lote-precio" required className="mb-0">
            Precio de venta por unidad (COP)
          </Label>
          <NumberInput
            id="lote-precio"
            className={fldCls}
            invalid={!!salePriceError}
            placeholder={`Precio por ${draft.unidad || 'unidad'}`}
            value={draft.salePrice}
            onValueChange={(nv) => set('salePrice', nv)}
          />
          {salePriceError
            ? fieldError(salePriceError)
            : salePriceNum !== null && (
                <span className="text-2xs text-muted-foreground">
                  {fmtCOP(salePriceNum)} por {draft.unidad || 'unidad'}
                </span>
              )}
        </div>
        <div className="md:col-span-2 flex flex-col gap-1.5">
          <Label htmlFor="lote-notas" optional className="mb-0">
            Notas
          </Label>
          <Input
            id="lote-notas"
            className={fldCls}
            placeholder="Observaciones, lote, condiciones…"
            value={draft.notas}
            onChange={(e) => set('notas', e.target.value)}
          />
        </div>
      </div>
      <p className="mt-3 text-xs text-muted-foreground flex items-center gap-1">
        <span className="text-accent font-medium">*</span> Los campos marcados con asterisco son
        obligatorios.
      </p>
    </ModalShell>
  )
}

// ── ImportProdModal ────────────────────────────────────────────────────────────
function ImportProdModal({
  users,
  facilities,
  onCancel,
  onImport,
}: {
  users: Usuario[]
  facilities: { id: string; name: string }[]
  onCancel: () => void
  onImport: (rows: LoteProd[]) => void
}) {
  const [stage, setStage] = useState<'drop' | 'preview'>('drop')
  const [parsed, setParsed] = useState<(ParsedImport & { filename: string }) | null>(null)
  const [drag, setDrag] = useState(false)
  const [specsOpen, setSpecsOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const handleFile = (file: File) => {
    void readImportFile(file).then((res) => {
      if (!res.ok) {
        setParsed({ filename: file.name, valid: [], invalid: [], errors: [res.error] })
        setStage('preview')
        return
      }
      const rows = parseCSV(res.text)
      setParsed({ filename: file.name, ...parseImportRows(rows, users, facilities) })
      setStage('preview')
    })
  }

  const userName = (uuid: string) => users.find((u) => u._uuid === uuid)?.nombre ?? uuid
  const operationType = useTenantStatus()?.operation_type
  const productLabels = productLabelsForOperation(operationType)
  const exampleRows = exampleRowsForOperation(operationType)

  return (
    <ModalShell
      icon="arrow-down"
      tone="info"
      title="Importar lotes desde CSV o Excel"
      onClose={onCancel}
      className="md:max-w-3xl"
      sub={
        <>
          Columnas requeridas: Fecha (YYYY-MM-DD), Producto, Cantidad, Unidad, Horas, Costo,
          PrecioVenta (0 si no aplica) · opcionales: Insumos, Responsable, Notas, Sede (nombre
          exacto de una sede existente; si se deja vacía o no existe la columna se usa la sede
          activa). El código del lote lo asigna el sistema.
        </>
      }
      footer={
        <>
          <Button variant="secondary" iconLeft={<Icon name="x" size={15} />} onClick={onCancel}>
            Cancelar
          </Button>
          {stage === 'preview' && parsed && parsed.valid.length > 0 && (
            <Button
              variant="primary"
              iconLeft={<Icon name="arrow-down" size={15} />}
              onClick={() => onImport(parsed.valid)}
            >
              Importar {parsed.valid.length} {parsed.valid.length === 1 ? 'lote' : 'lotes'}
            </Button>
          )}
        </>
      }
    >
      <div className="pb-4">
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
            <div className="mt-2 mb-1 border border-border rounded-xl overflow-hidden overflow-x-auto text-xs">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-background border-b border-border text-muted-foreground">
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
                  {(
                    [
                      {
                        col: 'Fecha *',
                        kind: 'exact',
                        desc: 'Fecha de producción',
                        ex: '2026-05-01',
                        note: 'Solo YYYY-MM-DD, no DD/MM/YYYY ni otro formato',
                      },
                      {
                        col: 'Producto *',
                        kind: 'exact',
                        desc: 'Tipo de producto producido',
                        ex: exampleRows.map((r) => r[1]).join(' / '),
                        note: `Uno de: ${productLabels.join(', ')} (sin importar mayúsculas, tildes ni plural)`,
                      },
                      {
                        col: 'Cantidad *',
                        kind: 'exact',
                        desc: 'Cantidad producida',
                        ex: '180,5',
                        note: 'Solo números, máximo 3 decimales con coma o punto, sin unidades',
                      },
                      {
                        col: 'Unidad *',
                        kind: 'exact',
                        desc: 'Unidad de medida del producto',
                        ex: exampleRows.map((r) => r[3]).join(' / '),
                        note: `Por ejemplo: ${UNIDADES_PROD.join(', ')}`,
                      },
                      {
                        col: 'Insumos',
                        kind: 'free',
                        desc: 'Insumos usados, separados por punto y coma',
                        ex: exampleRows.map((r) => r[4]).join(' / '),
                        note: 'Cada uno como Nombre cantidad unidad. Queda como registro: importar no descuenta stock',
                      },
                      {
                        col: 'Responsable',
                        kind: 'linked',
                        desc: 'Nombre o correo de un usuario de tu equipo',
                        ex: 'ana@finca.co',
                        note: 'Debe existir en Usuarios; déjalo vacío si el lote no tiene responsable',
                      },
                      {
                        col: 'Horas *',
                        kind: 'exact',
                        desc: 'Horas de trabajo invertidas',
                        ex: '4,5',
                        note: 'Solo números, máximo 2 decimales',
                      },
                      {
                        col: 'Costo *',
                        kind: 'exact',
                        desc: 'Costo extra del lote, sin contar los insumos (COP)',
                        ex: '0',
                        note: 'Número mayor o igual a 0, máximo 2 decimales. Escribe 0 si no tuvo costo',
                      },
                      {
                        col: 'PrecioVenta *',
                        kind: 'exact',
                        desc: 'Precio de venta por unidad (COP)',
                        ex: '3200',
                        note: 'Número mayor o igual a 0, máximo 2 decimales. Escribe 0 si no se vende',
                      },
                      {
                        col: 'Notas',
                        kind: 'free',
                        desc: 'Observaciones sobre el lote',
                        ex: exampleRows.map((r) => r[9]).join(' / '),
                        note: null,
                      },
                      {
                        col: 'Sede',
                        kind: 'linked',
                        desc: 'Sede a la que pertenece el lote',
                        ex: 'Finca norte',
                        note: 'Nombre exacto de una sede existente; vacía o ausente usa la sede activa',
                      },
                    ] as const
                  ).map(({ col, kind, desc, ex, note }, i) => (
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
                              : kind === 'exact'
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-violet-100 text-violet-700',
                          )}
                        >
                          {kind === 'free'
                            ? 'texto libre'
                            : kind === 'exact'
                              ? 'formato específico'
                              : 'vinculado al sistema'}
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
      <div>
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
                : 'border-border bg-muted hover:border-primary hover:bg-primary-50',
            )}
          >
            <Icon name="arrow-down" size={28} className="mx-auto mb-2 text-muted-foreground" />
            <p className="font-semibold text-sm mb-0.5">Arrastra tu CSV o Excel aquí</p>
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
            <Notice
              tone="brand"
              icon={<Icon name="file-text" size={16} />}
              className="mb-3.5 text-xs"
            >
              Archivo: <strong className="text-foreground">{parsed.filename}</strong> ·{' '}
              <strong className="text-foreground">{parsed.valid.length}</strong> filas listas ·{' '}
              <strong className="text-foreground">{parsed.invalid.length}</strong> con errores
              {parsed.errors.map((e, i) => (
                <div key={i} className="mt-1 text-destructive-900 flex items-center gap-1">
                  <Icon name="alert-triangle" size={12} />
                  {e}
                </div>
              ))}
            </Notice>
            <div className="border border-border rounded-xl overflow-hidden max-h-72 overflow-y-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-background border-b border-border">
                    <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold">#</th>
                    <th className="text-left px-2.5 py-2 text-muted-foreground font-semibold">
                      Estado
                    </th>
                    {IMPORT_HEADERS.map((h) => (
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
                    ...parsed.valid.map((r) => ({
                      ...r,
                      _ok: true as const,
                      _error: '',
                      _line: 0,
                    })),
                    ...parsed.invalid,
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
                      <td className="px-2.5 py-1.5">{r.fecha}</td>
                      <td className="px-2.5 py-1.5">{r.producto}</td>
                      <td className="px-2.5 py-1.5">{fmtQuantity(r.cantidad)}</td>
                      <td className="px-2.5 py-1.5">{r.unidad}</td>
                      <td className="px-2.5 py-1.5">{formatSupplies(r.suppliesUsed)}</td>
                      <td className="px-2.5 py-1.5">
                        {r.responsable ? userName(r.responsable) : ''}
                      </td>
                      <td className="px-2.5 py-1.5">{r.horas ?? ''}</td>
                      <td className="px-2.5 py-1.5">{r.costo ?? ''}</td>
                      <td className="px-2.5 py-1.5">{r.sale_price ?? ''}</td>
                      <td className="px-2.5 py-1.5">{r.notas}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </ModalShell>
  )
}

// ── KPI Card components ────────────────────────────────────────────────────────
function KpiChip({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-pill border border-border bg-muted">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold tabular-nums text-foreground">{value}</span>
    </span>
  )
}

/** Chips under a KPI, only while the summary is expanded. */
function KpiChips({ open, children }: { open: boolean; children: React.ReactNode }) {
  if (!open) return undefined
  return <span className="mt-2 flex flex-wrap gap-1.5">{children}</span>
}

// ── ProduccionContent ──────────────────────────────────────────────────────────
function ProduccionContent() {
  const { isAdmin, canWrite, canDelete, canExport, canImport } = useRole()
  const { csvImport: canImportCsv, csvExport: canExportCsv } = useModuleAccess()
  const currentUserId = getCurrentUserUuid()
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
    lotes: data,
    loading,
    error: fetchError,
    create,
    update,
    remove,
    refetch,
    bulkDelete: bulkDeleteLotesHook,
    insumos,
    crops,
  } = useProduccion()
  const { facilities } = useActiveFacility()
  const stampFacility = useStampImportFacility()
  const facilityName = (id: string | null | undefined): string | null =>
    id ? (facilities.find((f) => f.id === id)?.name ?? null) : null
  const [teamUsers, setTeamUsers] = useState<Usuario[]>([])
  useEffect(() => {
    getUsuarios()
      .then((users) => setTeamUsers(users))
      .catch(() => {})
  }, [])
  const userNameOf = (uuid: string) => teamUsers.find((u) => u._uuid === uuid)?.nombre ?? null
  const [searchParams] = useSearchParams()
  const [period, setPeriod] = useState('30d')
  const [customFrom, setCustomFrom] = useState('2026-01-01')
  const [customTo, setCustomTo] = useState('2026-04-28')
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [query, setQuery] = useState('')
  const [categoryGroup, setCategoryGroup] = useState<'all' | CategoryGroup>('all')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [cardsOpen, setCardsOpen] = useState(true)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [colFilters, setColFilters] = useState<Record<string, ColFilterVal>>({})
  const [openFilter, setOpenFilter] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [modal, setModal] = useState<ModalState | null>(null)
  const [selectedBatch, setSelectedBatch] = useState<LoteProd | null>(null)
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [chartMode, setChartMode] = useState<'stacked' | 'lines'>('stacked')
  const [granularity, setGranularity] = useState<'week' | 'month'>('week')

  const showToast = (text: string, kind: 'ok' | 'error' = 'ok') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast({ text, kind })
    toastTimerRef.current = setTimeout(() => setToast(null), 3000)
  }

  useEffect(() => {
    setPage(1)
  }, [query, colFilters])
  useEffect(() => {
    setSelectedIds(new Set())
  }, [page, query, colFilters])

  const setColFilter = (col: string, val: ColFilterVal) =>
    setColFilters((f) => ({ ...f, [col]: val }))
  const clearAll = () => {
    setColFilters({})
    setQuery('')
  }

  // "Today" = most recent record date
  const todayISO = TODAY

  // Products (base + custom from data)
  const productosDisponibles = PRODUCTOS_BASE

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

  const inRange = useMemo(
    () => data.filter((r) => r.fecha >= range.from && r.fecha <= range.to),
    [data, range],
  )

  // Table filtering + sorting
  const filtered = useMemo(() => {
    let rows = data.slice()
    // Consolidated stays the default: with no group picked nothing is cut, which
    // is what the list showed before this filter existed.
    if (categoryGroup !== 'all') {
      rows = rows.filter((r) => isInCategoryGroup(productTypeFromLabel(r.producto), categoryGroup))
    }
    // `r.responsable` is the user's UUID; the chips, the column filter and
    // this search all work with the name a person types or clicks, so every
    // comparison resolves the UUID to a name first. A responsable with no
    // match (removed user) falls back to the raw UUID, same as the table cell.
    // Reads `teamUsers` directly (not the `userNameOf` closure) so this memo's
    // own dependency list stays exhaustive-deps clean.
    const responsableName = (r: LoteProd) => {
      if (!r.responsable) return ''
      return teamUsers.find((u) => u._uuid === r.responsable)?.nombre ?? r.responsable
    }

    const q = query.trim().toLowerCase()
    if (q)
      rows = rows.filter((r) =>
        [
          r.id,
          r.producto,
          r.unidad,
          formatSupplies(r.suppliesUsed),
          responsableName(r),
          r.notas,
          String(r.cantidad),
          String(r.horas),
          fmtFecha(r.fecha),
        ].some((v) =>
          String(v || '')
            .toLowerCase()
            .includes(q),
        ),
      )

    Object.entries(colFilters).forEach(([col, val]) => {
      if (val == null || val === '' || (Array.isArray(val) && !val.length)) return
      if (col === 'insumos') {
        const v = String(val).toLowerCase()
        rows = rows.filter((r) => formatSupplies(r.suppliesUsed).toLowerCase().includes(v))
      } else if (col === 'responsable') {
        const v = String(val).toLowerCase()
        rows = rows.filter((r) => responsableName(r).toLowerCase().includes(v))
      } else if (['id', 'notas'].includes(col)) {
        const v = String(val).toLowerCase()
        rows = rows.filter((r) =>
          String((r as Record<string, unknown>)[col] || '')
            .toLowerCase()
            .includes(v),
        )
      } else if (col === 'producto') {
        if (Array.isArray(val) && val.length) rows = rows.filter((r) => val.includes(r.producto))
      } else if (['cantidad', 'horas'].includes(col)) {
        const rf = val as RangeFilter
        const min = rf.min !== '' ? Number(rf.min) : -Infinity
        const max = rf.max !== '' ? Number(rf.max) : Infinity
        rows = rows.filter((r) => {
          const num = (r as Record<string, unknown>)[col]
          const n = num == null ? 0 : Number(num)
          return n >= min && n <= max
        })
      } else if (col === 'fecha') {
        const df = val as DateRangeFilter
        rows = rows.filter((r) => {
          if (df.from && r.fecha < df.from) return false
          if (df.to && r.fecha > df.to) return false
          return true
        })
      }
    })

    if (sortKey) {
      rows = [...rows].sort((a, b) => {
        if (sortKey === 'insumos') {
          const as_ = formatSupplies(a.suppliesUsed).toLowerCase()
          const bs_ = formatSupplies(b.suppliesUsed).toLowerCase()
          if (as_ < bs_) return sortDir === 'asc' ? -1 : 1
          if (as_ > bs_) return sortDir === 'asc' ? 1 : -1
          return 0
        }
        if (sortKey === 'responsable') {
          const as_ = responsableName(a).toLowerCase()
          const bs_ = responsableName(b).toLowerCase()
          if (as_ < bs_) return sortDir === 'asc' ? -1 : 1
          if (as_ > bs_) return sortDir === 'asc' ? 1 : -1
          return 0
        }
        const av = (a as Record<string, unknown>)[sortKey]
        const bv = (b as Record<string, unknown>)[sortKey]
        if (['cantidad', 'horas'].includes(sortKey)) {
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
    return rows
  }, [data, query, colFilters, sortKey, sortDir, categoryGroup, teamUsers])

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)

  const onSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir(['fecha', 'cantidad'].includes(key) ? 'desc' : 'asc')
    }
  }

  // Chart data
  const productosEnRango = useMemo(() => {
    const s = new Set<string>()
    inRange.forEach((r) => s.add(r.producto))
    const totals: Record<string, number> = {}
    inRange.forEach((r) => {
      totals[r.producto] = (totals[r.producto] || 0) + r.cantidad
    })
    return Array.from(s).sort((a, b) => (totals[b] || 0) - (totals[a] || 0))
  }, [inRange])

  const barData = useMemo((): BarBucket[] => {
    const buckets = buildBuckets(range.from, range.to, granularity)
    const byKey: Record<string, BarBucket> = {}
    buckets.forEach((b) => {
      byKey[b.key] = { label: b.label, segments: {}, total: 0 }
    })
    inRange.forEach((r) => {
      const key = granularity === 'week' ? startOfWeekISO(r.fecha) : startOfMonthISO(r.fecha)
      if (!byKey[key]) return
      byKey[key].segments[r.producto] = (byKey[key].segments[r.producto] || 0) + r.cantidad
      byKey[key].total += r.cantidad
    })
    return buckets.map((b) => byKey[b.key])
  }, [inRange, range, granularity])

  const donutData = useMemo((): DonutSlice[] => {
    const m: Record<string, number> = {}
    inRange.forEach((r) => {
      m[r.producto] = (m[r.producto] || 0) + r.cantidad
    })
    return Object.entries(m)
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
  }, [inRange])

  // KPIs
  const monthCurrent = todayISO.slice(0, 7)
  const prevMonthDate = useMemo(() => {
    const d = new Date(todayISO + 'T00:00:00')
    d.setDate(1)
    d.setMonth(d.getMonth() - 1)
    return d.toISOString().slice(0, 7)
  }, [todayISO])

  const totalCurrentMonth = useMemo(
    () =>
      data.filter((r) => r.fecha.slice(0, 7) === monthCurrent).reduce((s, r) => s + r.cantidad, 0),
    [data, monthCurrent],
  )

  const totalPrevMonth = useMemo(
    () =>
      data.filter((r) => r.fecha.slice(0, 7) === prevMonthDate).reduce((s, r) => s + r.cantidad, 0),
    [data, prevMonthDate],
  )

  const variationPct =
    totalPrevMonth === 0
      ? totalCurrentMonth > 0
        ? null
        : 0
      : ((totalCurrentMonth - totalPrevMonth) / totalPrevMonth) * 100

  const totalRange = inRange.reduce((s, r) => s + r.cantidad, 0)
  const days = Math.max(
    1,
    Math.round(
      (new Date(range.to + 'T00:00:00').getTime() - new Date(range.from + 'T00:00:00').getTime()) /
        (1000 * 60 * 60 * 24),
    ) + 1,
  )
  const avgDaily = totalRange / days

  const bestDay = useMemo<{ fecha: string; total: number } | null>(() => {
    const m: Record<string, number> = {}
    inRange.forEach((r) => {
      m[r.fecha] = (m[r.fecha] || 0) + r.cantidad
    })
    let best: { fecha: string; total: number } | null = null
    Object.entries(m).forEach(([fecha, total]) => {
      if (!best || total > best.total) best = { fecha, total }
    })
    return best
  }, [inRange])

  const top3Current = useMemo(() => {
    const m: Record<string, number> = {}
    data
      .filter((r) => r.fecha.slice(0, 7) === monthCurrent)
      .forEach((r) => {
        m[r.producto] = (m[r.producto] || 0) + r.cantidad
      })
    return Object.entries(m)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
  }, [data, monthCurrent])

  const top3Prev = useMemo(() => {
    const m: Record<string, number> = {}
    data
      .filter((r) => r.fecha.slice(0, 7) === prevMonthDate)
      .forEach((r) => {
        m[r.producto] = (m[r.producto] || 0) + r.cantidad
      })
    return Object.entries(m)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
  }, [data, prevMonthDate])

  // Mes vs Mes
  const mvmRows = useMemo((): MvmRow[] => {
    const cur: Record<string, number> = {},
      prev: Record<string, number> = {}
    data.forEach((r) => {
      const m = r.fecha.slice(0, 7)
      if (m === monthCurrent) cur[r.producto] = (cur[r.producto] || 0) + r.cantidad
      if (m === prevMonthDate) prev[r.producto] = (prev[r.producto] || 0) + r.cantidad
    })
    const all = new Set([...Object.keys(cur), ...Object.keys(prev)])
    return Array.from(all)
      .map((producto) => {
        const actual = cur[producto] || 0
        const anterior = prev[producto] || 0
        const delta =
          anterior === 0 ? (actual === 0 ? 0 : 100) : ((actual - anterior) / anterior) * 100
        return { producto, actual, anterior, delta }
      })
      .sort((a, b) => b.actual - a.actual)
  }, [data, monthCurrent, prevMonthDate])

  const hasFilter = !!(
    query ||
    Object.values(colFilters).some((v) => {
      if (!v) return false
      if (Array.isArray(v)) return v.length > 0
      if (typeof v === 'object') return Object.values(v).some(Boolean)
      return !!v
    })
  )

  const thProps = {
    sortKey,
    sortDir,
    onSort,
    onFilterChange: setColFilter,
    openFilter,
    setOpenFilter,
  }

  if (loading) return <div className="p-6 text-sm text-muted-foreground">Cargando producción…</div>
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
      {openFilter && <div className="fixed inset-0 z-30" onClick={() => setOpenFilter(null)} />}

      {/* Page header */}
      <PageHeader
        title="Producción"
        subtitle="Bitácora de lotes de producción de tu finca."
        actions={<ScopeBadge />}
      />

      {/* KPI cards */}
      <div className="flex flex-col gap-2">
        <div className="flex justify-end">
          <TextAction
            onClick={() => setCardsOpen((o) => !o)}
            icon={<Icon name={cardsOpen ? 'chevron-up' : 'chevron-down'} size={14} />}
          >
            {cardsOpen ? 'Colapsar resumen' : 'Ver resumen'}
          </TextAction>
        </div>
        <div className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 md:pb-0 lg:grid-cols-4">
          <KpiCard
            className="min-w-[240px] shrink-0 snap-start md:min-w-0"
            label="Producción este mes"
            value={fmtQty(totalCurrentMonth)}
            icon={<Icon name="package" size={20} />}
            tone="success"
            sub={
              <KpiChips open={cardsOpen}>
                {top3Current.length === 0 ? (
                  <span className="text-xs italic text-muted-foreground">
                    Sin producción este mes
                  </span>
                ) : (
                  top3Current.map(([p, qty]) => <KpiChip key={p} label={p} value={fmtQty(qty)} />)
                )}
              </KpiChips>
            }
          />
          <KpiCard
            className="min-w-[240px] shrink-0 snap-start md:min-w-0"
            label="Mes anterior"
            value={fmtQty(totalPrevMonth)}
            icon={<Icon name="calendar-days" size={20} />}
            tone="info"
            sub={
              <KpiChips open={cardsOpen}>
                {top3Prev.length === 0 ? (
                  <span className="text-xs italic text-muted-foreground">
                    Sin producción el mes anterior
                  </span>
                ) : (
                  top3Prev.map(([p, qty]) => <KpiChip key={p} label={p} value={fmtQty(qty)} />)
                )}
              </KpiChips>
            }
          />
          <KpiCard
            className="min-w-[240px] shrink-0 snap-start md:min-w-0"
            label="Variación vs. mes anterior"
            value={
              variationPct == null
                ? '—'
                : variationPct > 0
                  ? `+${variationPct.toFixed(0)}%`
                  : variationPct < 0
                    ? `${variationPct.toFixed(0)}%`
                    : '0%'
            }
            icon={<Icon name="trending-up" size={20} />}
            tone="accent"
            sub={
              <KpiChips open={cardsOpen}>
                <KpiChip label="Este mes" value={fmtQty(totalCurrentMonth)} />
                <KpiChip label="Mes ant." value={fmtQty(totalPrevMonth)} />
              </KpiChips>
            }
          />
          <KpiCard
            className="min-w-[240px] shrink-0 snap-start md:min-w-0"
            label="Promedio diario"
            value={fmtQty(avgDaily)}
            icon={<Icon name="gauge" size={20} />}
            tone="primary"
            sub={
              <KpiChips open={cardsOpen}>
                {bestDay ? (
                  <KpiChip
                    label="Mejor día"
                    value={`${fmtFecha(bestDay.fecha)} · ${fmtQty(bestDay.total)}`}
                  />
                ) : (
                  <KpiChip label="Días con datos" value={inRange.length} />
                )}
              </KpiChips>
            }
          />
        </div>
      </div>

      {/* Period selector */}
      <PeriodBar
        period={period}
        setPeriod={setPeriod}
        customFrom={customFrom}
        customTo={customTo}
        setCustomFrom={setCustomFrom}
        setCustomTo={setCustomTo}
      />

      {/* Charts row: bar always + donut only at 1350px+ */}
      <div
        key={period}
        className="grid grid-cols-1 min-[1350px]:grid-cols-[2fr_1fr] gap-4 animate-tc-fade-up"
      >
        {/* Bar chart */}
        <div className="bg-card border border-border rounded-xl p-5 flex flex-col min-w-0 h-[420px] md:h-[380px]">
          <div className="flex items-start justify-between gap-3 flex-wrap mb-1">
            <div>
              <h3 className="text-lg font-semibold text-foreground tracking-tight leading-none mb-1">
                Producción por {granularity === 'week' ? 'semana' : 'mes'}
              </h3>
              <p className="text-xs text-muted-foreground">
                {fmtFecha(range.from)} → {fmtFecha(range.to)} · {productosEnRango.length}{' '}
                {productosEnRango.length === 1 ? 'producto' : 'productos'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Segmented
                value={chartMode}
                onValueChange={(nv) => setChartMode(nv as 'stacked' | 'lines')}
                ariaLabel="Tipo de gráfico"
              >
                <Segment value="stacked">
                  <Icon name="chart-column" size={14} /> Barras
                </Segment>
                <Segment value="lines">
                  <Icon name="chart-line" size={14} /> Líneas
                </Segment>
              </Segmented>
              <Segmented
                value={granularity}
                onValueChange={(nv) => setGranularity(nv as 'week' | 'month')}
                ariaLabel="Agrupar por"
              >
                <Segment value="week">Semana</Segment>
                <Segment value="month">Mes</Segment>
              </Segmented>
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
                {productosEnRango.map((p) => (
                  <span
                    key={p}
                    className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ background: prodColorFor(p) }}
                    />
                    {p}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
        {/* Donut — only at 1350px+ (also shown in mid section below that breakpoint) */}
        <div className="hidden min-[1350px]:flex min-[1350px]:flex-col bg-card border border-border rounded-xl p-5 min-w-0 h-[380px]">
          <div className="mb-2 shrink-0">
            <h3 className="text-lg font-semibold text-foreground tracking-tight leading-none mb-1">
              Distribución por producto
            </h3>
            <p className="text-xs text-muted-foreground">
              Período visible · {fmtQty(totalRange)} unidades
            </p>
          </div>
          <div className="overflow-y-auto flex-1">
            <DonutChart data={donutData} totalLabel="UNIDADES" stack />
            <MesVsMes rows={mvmRows} />
          </div>
        </div>
      </div>

      {/* Mid section:
          <768px  → stacked (donut full-width, table/cards below)
          768–1024px → 2 cols [donut | table]
          1024–1350px → stacked again (lg:grid-cols-1)
          1350px+ → donut hidden here (shown in charts row) */}
      <div className="grid grid-cols-1 gap-4">
        {/* Donut — hidden at 1350px+ */}
        <div className="min-[1350px]:hidden bg-card border border-border rounded-xl p-5 flex flex-col min-w-0 md:h-[380px]">
          <div className="mb-2 shrink-0">
            <h3 className="text-lg font-semibold text-foreground tracking-tight leading-none mb-1">
              Distribución por producto
            </h3>
            <p className="text-xs text-muted-foreground">
              Período visible · {fmtQty(totalRange)} unidades
            </p>
          </div>
          <div className="md:overflow-y-auto md:flex-1">
            <DonutChart data={donutData} totalLabel="UNIDADES" />
            <MesVsMes rows={mvmRows} />
          </div>
        </div>

        {/* Table area */}
        <div className="flex flex-col gap-4">
          {/* Search + actions bar */}
          <div className="flex flex-col gap-2 min-[900px]:flex-row min-[900px]:items-center min-[900px]:justify-between w-full">
            <div className="flex-1 min-w-0 min-[900px]:min-w-[240px] min-[900px]:max-w-[600px]">
              <Input
                iconLeft={<Icon name="search" size={16} />}
                placeholder="Buscar lote, producto, responsable, insumo…"
                value={query}
                onChange={(e) => setQuery((e.target as HTMLInputElement).value)}
              />
            </div>
            <div
              role="group"
              aria-label="Mitad de la operación"
              className="flex gap-1.5 overflow-x-auto shrink-0 max-md:-mx-4 max-md:px-4"
            >
              {(
                [
                  ['all', 'Todo'],
                  ...CATEGORY_GROUPS.map((g) => [g, CATEGORY_GROUP_LABEL[g]] as const),
                ] as const
              ).map(([value, label]) => (
                <Chip
                  key={value}
                  className="max-md:h-9"
                  active={categoryGroup === value}
                  onClick={() => {
                    setCategoryGroup(value as 'all' | CategoryGroup)
                    setPage(1)
                  }}
                >
                  <Icon
                    name={value === 'all' ? 'layers' : value === 'ganaderia' ? 'beef' : 'sprout'}
                    size={14}
                  />
                  {label}
                </Chip>
              ))}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {selectedIds.size > 0 && canDelete && (
                <Button
                  variant="danger"
                  size="md"
                  iconLeft={<Icon name="trash-2" size={15} />}
                  className="flex-1 sm:flex-none justify-center"
                  onClick={() => guard(() => setModal({ kind: 'bulk-delete' }))}
                >
                  <span className="hidden sm:inline">
                    Eliminar {selectedIds.size} {selectedIds.size === 1 ? 'lote' : 'lotes'}
                  </span>
                </Button>
              )}
              {canImport && canImportCsv && (
                <ImportButton
                  className="flex-1 sm:flex-none justify-center"
                  onClick={() => guard(() => setModal({ kind: 'import' }))}
                />
              )}
              {canExportCsv && (
                <ExportButton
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
                      showToast(EXPORT_ROLE_BLOCKED_MSG, 'error')
                      return
                    }
                    const doExport = async () => {
                      setExportBusy(true)
                      try {
                        downloadFile(
                          `produccion_${new Date().toISOString().slice(0, 10)}.csv`,
                          rowsToCSV(filtered, userNameOf),
                        )
                        showToast(`Exportadas ${filtered.length} filas a CSV`)
                        logCsvActivity('exportacion', 'produccion', filtered.length)
                      } finally {
                        setExportBusy(false)
                      }
                    }
                    // Same request/check/consume flow for every role, admin
                    // included: skipping it for admins meant an admin's
                    // export never touched the backend at all (audit 2.13
                    // follow-up).
                    setExportBusy(true)
                    const { approved, id } = await checkExportApproval('produccion')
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
                  className="max-md:fixed max-md:bottom-[102px] max-md:right-4 max-md:z-30 max-md:h-13 max-md:rounded-[16px] max-md:px-5 max-md:shadow-fab justify-center"
                  onClick={() => guard(() => setModal({ kind: 'new' }))}
                >
                  Nuevo lote
                </Button>
              )}
            </div>
          </div>

          {/* Mobile filters (< lg) */}
          <div className="lg:hidden space-y-2">
            <div className="flex gap-1.5 items-center overflow-x-auto -mx-4 px-4 pb-1">
              <span className="text-xs text-primary font-bold mr-0.5 shrink-0">Producto:</span>
              {PRODUCTOS_BASE.map((p) => {
                const active = (colFilters.producto as string[] | undefined)?.includes(p) ?? false
                return (
                  <Chip
                    key={p}
                    active={active}
                    onClick={() => {
                      const cur = (colFilters.producto as string[]) ?? []
                      setColFilter('producto', active ? cur.filter((x) => x !== p) : [...cur, p])
                    }}
                  >
                    {p}
                  </Chip>
                )
              })}
            </div>
            {teamUsers.length > 0 && (
              <div className="flex gap-1.5 items-center overflow-x-auto -mx-4 px-4 pb-1">
                <span className="text-xs text-primary font-bold mr-0.5 shrink-0">Responsable:</span>
                {teamUsers.map((u) => {
                  const active = (colFilters.responsable as string | undefined) === u.nombre
                  return (
                    <Chip
                      key={u._uuid}
                      active={active}
                      onClick={() => setColFilter('responsable', active ? '' : u.nombre)}
                    >
                      {u.nombre}
                    </Chip>
                  )
                })}
              </div>
            )}
            <div className="flex flex-wrap gap-2 items-center">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-primary font-bold mr-0.5">Cantidad:</span>
                <Chip
                  active={sortKey === 'cantidad'}
                  onClick={() => {
                    if (sortKey === 'cantidad' && sortDir === 'desc') {
                      setSortKey(null)
                      setSortDir('asc')
                    } else onSort('cantidad')
                  }}
                >
                  <Icon name="arrow-up-down" size={12} />
                  {sortKey === 'cantidad'
                    ? sortDir === 'asc'
                      ? 'Menor → Mayor'
                      : 'Mayor → Menor'
                    : 'Sin orden'}
                </Chip>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-primary font-bold mr-0.5">Fecha:</span>
                <Chip
                  active={sortKey === 'fecha'}
                  onClick={() => {
                    if (sortKey === 'fecha' && sortDir === 'desc') {
                      setSortKey(null)
                      setSortDir('asc')
                    } else onSort('fecha')
                  }}
                >
                  <Icon name="calendar" size={12} />
                  {sortKey === 'fecha'
                    ? sortDir === 'asc'
                      ? 'Ant. → Rec.'
                      : 'Rec. → Ant.'
                    : 'Sin orden'}
                </Chip>
              </div>
            </div>
          </div>

          {/* Mobile card list */}
          <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3 content-start">
            {filtered.length === 0 && (
              <div className="col-span-full py-12 px-5 text-center text-sm text-muted-foreground">
                <p className="text-base font-semibold text-muted-foreground mb-1">Sin resultados</p>
                <p>No hay lotes que coincidan con los filtros actuales.</p>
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
                  'bg-card border border-border rounded-xl p-4',
                  selectedIds.has(r._uuid) && 'border-primary bg-primary-50',
                )}
              >
                <div className="mb-2">
                  <div className="flex items-center gap-2 mb-1.5">
                    {canDelete && (
                      <Checkbox
                        checked={selectedIds.has(r._uuid)}
                        onCheckedChange={(checked) =>
                          setSelectedIds((s) => {
                            const n = new Set(s)
                            if (checked) n.add(r._uuid)
                            else n.delete(r._uuid)
                            return n
                          })
                        }
                      />
                    )}
                    <p className="font-mono text-xs font-medium text-foreground inline-flex items-center gap-0">
                      <button
                        type="button"
                        onClick={() => setSelectedBatch(r)}
                        className="cursor-pointer text-left hover:text-primary"
                      >
                        {r.id || 'Sin código aún'}
                      </button>
                      <DirtyIndicator isDirty={r._dirty} />
                    </p>
                  </div>
                  <div className="mt-1.5">
                    <ProductoPill value={r.producto} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 mt-3 mb-3">
                  <div>
                    <p className="text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                      Cantidad
                    </p>
                    <p className="font-semibold tabular-nums text-foreground text-sm">
                      {r.cantidad.toLocaleString('es-CO')}{' '}
                      <span className="text-xs text-muted-foreground font-normal">{r.unidad}</span>
                    </p>
                  </div>
                  <div>
                    <p className="text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                      Fecha
                    </p>
                    <p className="text-foreground text-sm">{fmtFecha(r.fecha)}</p>
                  </div>
                </div>
                {hasActions && (
                  <div className="flex gap-2 border-t border-muted pt-3">
                    {canWrite && (
                      <Button
                        variant="secondary"
                        size="md"
                        fullWidth
                        iconLeft={<Icon name="pencil" size={14} />}
                        onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                      >
                        Editar
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        variant="danger"
                        size="md"
                        fullWidth
                        iconLeft={<Icon name="trash-2" size={14} />}
                        onClick={() => guard(() => setModal({ kind: 'delete', row: r }))}
                      >
                        Eliminar
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ))}
            <div className="col-span-full">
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

          {/* Table — hidden on mobile/tablet */}
          <div className="hidden lg:block bg-card border border-border rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  {(() => {
                    const allPageUuids = paginated.map((r) => r._uuid)
                    const allSelectedOnPage =
                      allPageUuids.length > 0 && allPageUuids.every((id) => selectedIds.has(id))
                    return (
                      <tr>
                        {canDelete && (
                          <th className="bg-background border-b border-border w-10 px-4">
                            <Checkbox
                              checked={allSelectedOnPage}
                              onCheckedChange={(checked) => {
                                if (checked) setSelectedIds((s) => new Set([...s, ...allPageUuids]))
                                else
                                  setSelectedIds((s) => {
                                    const n = new Set(s)
                                    allPageUuids.forEach((id) => n.delete(id))
                                    return n
                                  })
                              }}
                            />
                          </th>
                        )}
                        <ThSortable
                          col="id"
                          label="Lote"
                          {...thProps}
                          filterKind="text"
                          filterValue={colFilters['id'] ?? null}
                        />
                        <ThSortable
                          col="fecha"
                          label="Fecha"
                          {...thProps}
                          filterKind="daterange"
                          filterValue={colFilters['fecha'] ?? null}
                        />
                        <ThSortable
                          col="producto"
                          label="Producto"
                          {...thProps}
                          filterKind="multi"
                          filterOpts={productosDisponibles}
                          filterValue={colFilters['producto'] ?? null}
                        />
                        <ThSortable
                          col="cantidad"
                          label="Cantidad"
                          {...thProps}
                          filterKind="range"
                          filterValue={colFilters['cantidad'] ?? null}
                        />
                        <ThSortable
                          col="responsable"
                          label="Responsable"
                          {...thProps}
                          filterKind="text"
                          filterValue={colFilters['responsable'] ?? null}
                          className="hidden lg:table-cell"
                        />
                        <ThSortable
                          col="insumos"
                          label="Insumos"
                          {...thProps}
                          filterKind="text"
                          filterValue={colFilters['insumos'] ?? null}
                          className="hidden lg:table-cell"
                        />
                        <ThSortable
                          col="horas"
                          label="Horas"
                          {...thProps}
                          numeric
                          filterKind="range"
                          filterValue={colFilters['horas'] ?? null}
                          className="hidden lg:table-cell"
                        />
                        <th
                          className={cn(
                            'bg-background border-b border-border text-left px-4 py-3 text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground hidden lg:table-cell',
                            colMinWidth('Sede'),
                          )}
                        >
                          Sede
                        </th>
                        <th
                          className={cn(
                            'bg-background border-b border-border text-left px-4 py-3 text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground hidden xl:table-cell',
                            colMinWidth('Notas'),
                          )}
                        >
                          Notas
                        </th>
                        {hasActions && (
                          <th
                            className={cn(
                              'bg-background border-b border-border text-right px-4 py-3 text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground whitespace-nowrap',
                              colMinWidth('Acciones'),
                            )}
                          >
                            Acciones
                          </th>
                        )}
                      </tr>
                    )
                  })()}
                </thead>
                <tbody>
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={9 + (canDelete ? 1 : 0) + (hasActions ? 1 : 0)}>
                        <div className="py-16 px-5 text-center text-sm text-muted-foreground">
                          <p className="text-base font-semibold text-muted-foreground mb-1">
                            Sin resultados
                          </p>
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
                  {paginated.map((r) => (
                    <tr
                      key={r._uuid}
                      className={cn(
                        'border-b border-muted last:border-0 hover:bg-background transition-colors duration-[120ms]',
                        selectedIds.has(r._uuid) && 'bg-primary-50',
                      )}
                    >
                      {canDelete && (
                        <td className="px-4 py-3.5 w-10">
                          <Checkbox
                            checked={selectedIds.has(r._uuid)}
                            onCheckedChange={(checked) =>
                              setSelectedIds((s) => {
                                const n = new Set(s)
                                if (checked) n.add(r._uuid)
                                else n.delete(r._uuid)
                                return n
                              })
                            }
                          />
                        </td>
                      )}
                      <td className="px-4 py-3.5">
                        <span className="inline-flex items-center gap-0">
                          <button
                            type="button"
                            onClick={() => setSelectedBatch(r)}
                            className="font-mono text-xs font-medium text-foreground hover:text-primary hover:underline underline-offset-2 cursor-pointer transition-colors duration-[120ms] text-left"
                          >
                            {r.id || 'Sin código aún'}
                          </button>
                          <DirtyIndicator isDirty={r._dirty} />
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-sm whitespace-nowrap">{fmtFecha(r.fecha)}</td>
                      <td className="px-4 py-3.5">
                        <ProductoPill value={r.producto} />
                      </td>
                      <td className="px-4 py-3.5 text-sm tabular-nums">
                        <span className="font-semibold">{r.cantidad.toLocaleString('es-CO')}</span>{' '}
                        <span className="text-xs text-muted-foreground">{r.unidad}</span>
                      </td>
                      <td className="px-4 py-3.5 text-sm hidden lg:table-cell">
                        {(teamUsers.find((u) => u._uuid === r.responsable)?.nombre ??
                          r.responsable) ||
                          '—'}
                      </td>
                      <td className="px-4 py-3.5 max-w-[260px] hidden lg:table-cell">
                        <ExpandableSupplies supplies={r.suppliesUsed} />
                      </td>
                      <td className="px-4 py-3.5 text-sm text-right tabular-nums hidden lg:table-cell">
                        {r.horas == null ? '—' : r.horas}
                      </td>
                      <td className="px-4 py-3.5 text-sm hidden lg:table-cell">
                        {facilityName(r.facility) ?? '—'}
                      </td>
                      <td className="px-4 py-3.5 max-w-[200px] hidden xl:table-cell">
                        <ExpandableNote note={r.notas || null} />
                      </td>
                      {hasActions && (
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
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
        </div>
        {/* end table area */}
      </div>
      {/* end mid section */}

      {/* Modals */}
      {modal &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center md:p-6 bg-primary-900/40"
            onClick={() => setModal(null)}
          >
            {modal.kind === 'import' ? (
              <ImportProdModal
                users={teamUsers}
                facilities={facilities}
                onCancel={() => setModal(null)}
                onImport={async (rows) => {
                  try {
                    // Rows with no facility of their own (no "Sede" column, or
                    // a blank cell) are born into the facility on screen, same
                    // as a manual create in useProduccion.create.
                    const stamped = stampFacility(rows)
                    const result = await importLotes(stamped)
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
                        `${result.created} ${result.created === 1 ? 'lote importado' : 'lotes importados'}`,
                      )
                    }
                    logCsvImport('produccion', result)
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : 'Error al importar', 'error')
                  }
                }}
              />
            ) : modal.kind === 'bulk-delete' ? (
              <ModalShell
                icon="trash-2"
                tone="danger"
                title={`Eliminar ${selectedIds.size} ${selectedIds.size === 1 ? 'lote' : 'lotes'}`}
                sub="Esta acción no se puede deshacer."
                onClose={() => setModal(null)}
                className="md:max-w-[420px]"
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
                      disabled={bulkDeleting}
                      iconLeft={<Icon name="trash-2" size={15} />}
                      onClick={async () => {
                        setBulkDeleting(true)
                        const ids = [...selectedIds]
                        try {
                          await bulkDeleteLotesHook(ids)
                          setSelectedIds(new Set())
                          setModal(null)
                          showToast(
                            `${ids.length} ${ids.length === 1 ? 'lote eliminado' : 'lotes eliminados'}`,
                          )
                        } catch (e) {
                          showToast(e instanceof Error ? e.message : String(e), 'error')
                          // A 403 does not change by asking again (the token says
                          // admin, the server says otherwise): close the
                          // confirmation and drop the selection instead of
                          // leaving a button that can only fail the same way.
                          // Any other failure keeps both, so it can be retried.
                          if (e instanceof ApiError && e.status === 403) {
                            setSelectedIds(new Set())
                            setModal(null)
                          }
                        } finally {
                          setBulkDeleting(false)
                        }
                      }}
                    >
                      {bulkDeleting ? 'Eliminando…' : 'Eliminar'}
                    </Button>
                  </>
                }
              >
                <p className="text-md">
                  ¿Seguro que quieres eliminar <strong>{selectedIds.size}</strong>{' '}
                  {selectedIds.size === 1 ? 'lote' : 'lotes'} del registro?
                </p>
              </ModalShell>
            ) : modal.kind === 'new' ? (
              <LoteForm
                title="Nuevo lote de producción"
                sub="Registra un nuevo lote producido en tu finca."
                teamUsers={teamUsers}
                insumos={insumos}
                crops={crops}
                isAdmin={isAdmin}
                currentUserId={currentUserId}
                onCancel={() => setModal(null)}
                onSave={async (row) => {
                  let result
                  try {
                    result = await create(row)
                  } catch (e) {
                    showToast(createErrorMessage(e), 'error')
                    return
                  }
                  setModal(null)
                  showToast(createdBatchMessage(row, result))
                }}
              />
            ) : modal.kind === 'edit' ? (
              <LoteForm
                title={`Editar lote ${modal.row.id}`}
                sub="Modifica los campos y guarda los cambios."
                initial={modal.row}
                teamUsers={teamUsers}
                insumos={insumos}
                crops={crops}
                isAdmin={isAdmin}
                currentUserId={currentUserId}
                onCancel={() => setModal(null)}
                onSave={async (row) => {
                  const prevSupplies = modal.row.suppliesUsed ?? []
                  let stockHandled: boolean
                  try {
                    ;({ stockHandled } = await update(row, isAdmin))
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : String(e), 'error')
                    return
                  }
                  setModal(null)
                  showToast(`Lote ${row.id} actualizado`)
                  // The backend only discounts stock when the batch is
                  // created, so a change of consumption on edit is settled
                  // here, supply by supply, by id within this facility.
                  // Unless the batch still waits to be created: then the edit is part
                  // of that creation and its stock effect follows it (`useProduccion`).
                  const deltas = stockHandled
                    ? []
                    : supplyDeltas(prevSupplies, row.suppliesUsed, insumos)
                  for (const d of deltas) {
                    if (!d.supply) {
                      showToast(
                        `Insumo "${d.name}" no encontrado en el inventario de esta sede`,
                        'error',
                      )
                      continue
                    }
                    try {
                      if (d.delta > 0)
                        await adjustStock(
                          d.supply._uuid,
                          'salida',
                          d.delta,
                          `Lote ${row.id}`,
                          StockReason.PRODUCCION_REGISTRADA,
                        )
                      else
                        await adjustStock(
                          d.supply._uuid,
                          'entrada',
                          -d.delta,
                          `Corrección lote ${row.id}`,
                          StockReason.AJUSTE_MANUAL,
                        )
                    } catch (adjErr) {
                      showToast(
                        `Error stock ${d.name}: ${adjErr instanceof Error ? adjErr.message : String(adjErr)}`,
                        'error',
                      )
                    }
                  }
                }}
              />
            ) : (
              <ModalShell
                icon="trash-2"
                tone="danger"
                title="Eliminar lote"
                sub="Esta acción no se puede deshacer."
                onClose={() => setModal(null)}
                className="md:max-w-[420px]"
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
                          showToast(`Lote ${modal.row.id} eliminado`)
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
                  ¿Seguro que quieres eliminar el lote <strong>{modal.row.id}</strong> (
                  {modal.row.producto}, {fmtFecha(modal.row.fecha)})?
                </p>
              </ModalShell>
            )}
          </div>,
          document.body,
        )}

      {selectedBatch && (
        <BatchDetailModal
          batch={selectedBatch}
          isOpen={!!selectedBatch}
          onClose={() => setSelectedBatch(null)}
          resolveUser={(uuid) => userNameOf(uuid) ?? uuid}
          resolveFacility={facilityName}
          resolveCrop={(id) => {
            const c = crops.find((x) => x.id === id)
            return c ? `${c.code} · ${CROP_TYPE_LABEL[c.type] ?? c.type}` : null
          }}
          onEdit={
            canWrite
              ? (batch) => {
                  setSelectedBatch(null)
                  guard(() => setModal({ kind: 'edit', row: batch }))
                }
              : undefined
          }
          onDelete={
            canDelete
              ? (_uuid) => {
                  const row = selectedBatch
                  setSelectedBatch(null)
                  guard(() => setModal({ kind: 'delete', row }))
                }
              : undefined
          }
        />
      )}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}
      {pastDueModal && <PastDueModal onClose={() => setPastDueModal(false)} />}
      {showExportReq && (
        <ExportRequestModal
          module="produccion"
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

// ── Export ─────────────────────────────────────────────────────────────────────
export function ProduccionPage() {
  return (
    <AppLayout activeNav="produccion">
      <ProduccionContent />
    </AppLayout>
  )
}
