import React, { useState, useMemo, useRef, useEffect } from 'react'
import { HistoryNotice } from '@/components/shared/HistoryNotice'
import { SearchField } from '@/components/molecules/search-field'
import { ListPanel, ListPanelHeader } from '@/components/shared/ListPanel'
import { EmptyState } from '@/components/molecules/empty-state'
import { DeleteConfirmCard } from '@/components/molecules/delete-confirm-modal'
import { ColumnHeads, FilterBackdrop } from '@/components/shared/DataTable'
import { col, plainCol, useTableControls } from '@/components/shared/useTableControls'
import { PageSkeleton } from '@/components/ui/skeleton'
import { lockedRowProps, LOCKED_ROW_CLASS } from '@/lib/facilityLock'
import { useFacilityLock, useLockedModalSetter } from '@/hooks/useFacilityLock'
import { Collapse } from '@/components/molecules/collapse'
import { ProduccionImportModal } from './produccionImport'
import { PeriodBar } from '@/components/shared/PeriodBar'
import { PRODUCTION_PERIODS, productionPeriodFromParam } from '@/components/shared/periods'
import { QTY_DECIMALS } from '@/lib/quantity'
import { TextAction } from '@/components/ui/text-action'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import type { BatchStatus, LoteProd, SupplyItem, CategoryGroup } from '@/features/produccion/types'
import {
  BATCH_STATUSES,
  BATCH_STATUS_LABEL,
  CATEGORY_GROUPS,
  CATEGORY_GROUP_LABEL,
  isInCategoryGroup,
} from '@/features/produccion/types'
import { Pagination } from '@/components/shared/Pagination'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { importLotes } from '@/features/produccion/produccionService'
import { formatSupplies, rowsToCSV } from '@/features/produccion/produccionCsv'
import { logCsvActivity, logCsvImport } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { syncAfterImport } from '@/lib/afterImport'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import { useProduccion } from '@/hooks/useProduccion'
import {
  createErrorMessage,
  createdBatchMessage,
  updateErrorMessage,
} from '@/features/produccion/produccionStock'
import { getUsuarios } from '@/features/usuarios/usuariosService'
import type { Usuario } from '@/features/usuarios/types'
import { cropDisplayName } from '@/features/cultivos/types'
import { useActiveFacility } from '@/context/facility-context'
import { useStampImportFacility } from '@/hooks/useWriteFacility'
import { useRole } from '@/hooks/useRole'
import { EXPORT_ROLE_BLOCKED_MSG } from '@/lib/plan'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { AppLayout } from '@/components/layout/AppLayout'
import { BatchDetailModal } from '@/features/produccion/BatchDetailModal'
import { BatchForm } from '@/features/produccion/BatchForm'
import { BRANCH_LABEL } from '@/features/produccion/catalog'
import { batchBranch, batchProductionCost } from '@/features/produccion/batchFields'
import { fmtCOP } from '@/features/produccion/numbers'
import { useSales } from '@/hooks/useMoneyRecords'
import { availableToSell } from '@/features/finance/moneyService'
import {
  EXIT_REASON_LABEL,
  batchMovementsDelta,
  useBatchMovements,
} from '@/hooks/useBatchMovements'
import {
  BatchAdjustModal,
  BatchExitModal,
  BatchVoidModal,
} from '@/features/produccion/BatchStockModals'
import type { StockLine } from '@/features/produccion/BatchDetailModal'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { ExpandableNote } from '@/components/shared/ExpandableNote'
import { Button } from '@/components/ui/button'
import { DeleteButton } from '@/components/ui/action-buttons'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { Chip } from '@/components/ui/chip'
import { PageHeader } from '@/components/molecules/page-header'
import { ModuleActions } from '@/components/molecules/module-actions'
import { MobileListFilters } from '@/components/molecules/mobile-list-filters'
import { KpiCard } from '@/components/molecules/kpi-card'
import { Segmented, Segment } from '@/components/molecules/segmented'
import { cn } from '@/lib/utils'
import { todayInBogota } from '@/lib/dates'
import { ApiError } from '@/lib/apiError'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { productOptionsFor, useAnimalTypes } from './productOptions'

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
  /** Batches of the product in the period: the share of the donut. */
  value: number
  /** What those batches produced, per unit ("240 L"). */
  detail: string
}

interface MvmRow {
  producto: string
  unidad: string
  actual: number
  anterior: number
  delta: number
}

/** "1.240 L · 30 kg": quantities of different units are never added together. */
function qtyByUnit(rows: { cantidad: number; unidad: string }[]): string {
  const m = new Map<string, number>()
  for (const r of rows) m.set(r.unidad, (m.get(r.unidad) ?? 0) + r.cantidad)
  return [...m].map(([u, q]) => `${fmtQty(q)} ${u}`).join(' · ')
}

type ModalState =
  | { kind: 'new' }
  | { kind: 'edit'; row: LoteProd }
  | { kind: 'delete'; row: LoteProd }
  | { kind: 'import' }
  | { kind: 'bulk-delete' }
  | { kind: 'exit'; row: LoteProd }
  | { kind: 'adjust'; row: LoteProd }
  | { kind: 'void'; row: LoteProd }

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
/** "2026-11" -> "noviembre". */
const monthName = (ym: string) => MONTH_NAMES_ES[Number(ym.slice(5, 7)) - 1]?.toLowerCase() ?? ym
const ALL_PRODUCTOS = 'Todos los productos'
const ALL_RESPONSABLES = 'Todos los responsables'
// Chart colors: product-specific, cannot be expressed as static Tailwind classes
const PROD_COLORS: Record<string, string> = {
  Leche: '#2196F3',
  Huevos: '#FFC107',
  Carnes: '#C62828',
  'Productos apícolas': '#D97706',
  'Fibras animales': '#A6ACA6',
  Cereales: '#C9A227',
  'Leguminosas de grano': '#8D6E63',
  Frutas: '#7E57C2',
  Hortalizas: '#5C9A78',
  'Raíces y tubérculos': '#A1887F',
  'Café y cacao': '#5D4037',
  Oleaginosas: '#9E9D24',
  'Cultivos azucareros': '#26A69A',
  Forrajes: '#4CAF50',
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
  if (!iso) return '-'
  const [y, m, d] = iso.split('-')
  if (!y || !m || !d) return '-'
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

      {/* Hover tooltip: portal to body, follows mouse cursor directly */}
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

// ── Empty charts ───────────────────────────────────────────────────────────────
/** Same placeholder the Panel draws for a chart with no data, centred in its card. */
function BarChartEmpty() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-8">
      <Icon name="trending-up" size={22} strokeWidth={1.5} className="text-muted-foreground/40" />
      <svg width="220" height="80" viewBox="0 0 220 80" aria-hidden="true">
        <line x1="20" y1="8" x2="20" y2="68" stroke="var(--color-border)" strokeWidth="1.5" />
        <line x1="20" y1="68" x2="215" y2="68" stroke="var(--color-border)" strokeWidth="1.5" />
        <line
          x1="20"
          y1="28"
          x2="215"
          y2="28"
          stroke="var(--color-border)"
          strokeWidth="0.75"
          strokeDasharray="4 3"
        />
        <line
          x1="20"
          y1="48"
          x2="215"
          y2="48"
          stroke="var(--color-border)"
          strokeWidth="0.75"
          strokeDasharray="4 3"
        />
        <rect x="33" y="38" width="20" height="30" rx="2" fill="var(--color-border)" />
        <rect x="66" y="20" width="20" height="48" rx="2" fill="var(--color-border)" />
        <rect x="99" y="48" width="20" height="20" rx="2" fill="var(--color-border)" />
        <rect x="132" y="30" width="20" height="38" rx="2" fill="var(--color-border)" />
        <rect x="165" y="42" width="20" height="26" rx="2" fill="var(--color-border)" />
      </svg>
      <p className="text-xs text-center text-muted-foreground leading-relaxed max-w-55">
        No hay producción en el período seleccionado.
      </p>
    </div>
  )
}

function DonutChartEmpty() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-8">
      <Icon name="pie-chart" size={22} strokeWidth={1.5} className="text-muted-foreground/40" />
      <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">
        <circle cx="42" cy="42" r="30" fill="none" stroke="var(--color-border)" strokeWidth="12" />
      </svg>
      <p className="text-xs text-center text-muted-foreground leading-relaxed max-w-50">
        Distribución de la producción del período por producto
      </p>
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
              <span className="font-semibold tabular-nums whitespace-nowrap">{d.detail}</span>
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
function MesVsMes({
  rows,
  current,
  previous,
}: {
  rows: MvmRow[]
  /** Month names, "noviembre" and "octubre". */
  current: string
  previous: string
}) {
  return (
    <div className="mt-4 border-t border-border pt-3.5">
      <h4 className="text-sm font-semibold text-foreground">Comparación con el mes anterior</h4>
      <p className="mb-2 text-xs text-muted-foreground">
        Cuánto produjiste de cada producto en {current} frente a {previous}. El cambio es la
        diferencia en porcentaje.
      </p>
      <div className="grid grid-cols-[1.4fr_1fr_1fr_0.8fr] text-[10.5px] uppercase tracking-[0.06em] text-muted-foreground font-semibold px-1 pb-2">
        <div>Producto</div>
        <div className="text-right">{previous}</div>
        <div className="text-right">{current}</div>
        <div className="text-right">Cambio</div>
      </div>
      {rows.length === 0 && (
        <p className="text-sm text-muted-foreground py-4">
          Sin producción en {previous} ni en {current}.
        </p>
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
            key={`${r.producto}-${r.unidad}`}
            className="grid grid-cols-[1.4fr_1fr_1fr_0.8fr] items-center text-[13px] px-1 py-2 border-t border-border tabular-nums"
          >
            <div className="flex items-center gap-2 font-medium text-foreground">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ background: prodColorFor(r.producto) }}
              />
              {r.producto}
            </div>
            <div className="text-right text-muted-foreground">
              {fmtQty(r.anterior)} {r.unidad}
            </div>
            <div className="text-right text-foreground">
              {fmtQty(r.actual)} {r.unidad}
            </div>
            <div className={cn('text-right font-semibold text-xs', deltaClass)}>
              {r.anterior === 0 && r.actual === 0
                ? '-'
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
    return <span className="text-xs text-muted-foreground">-</span>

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
        <TextAction onClick={() => setExpanded((e) => !e)} className="mt-0.5 text-xs">
          {expanded ? 'Ver menos' : 'Ver más'}
        </TextAction>
      )}
    </div>
  )
}

// ── BatchStatusBadge ───────────────────────────────────────────────────────────
const STATUS_TONE: Record<BatchStatus, string> = {
  disponible: 'bg-success-100 text-success-foreground',
  agotado: 'bg-muted text-muted-foreground',
  anulado: 'bg-destructive-100 text-destructive-900',
}

function BatchStatusBadge({ status }: { status: BatchStatus }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-pill px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
        STATUS_TONE[status],
      )}
    >
      {BATCH_STATUS_LABEL[status]}
    </span>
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
  return (
    <Collapse open={open}>
      <span className="mt-2 flex flex-wrap gap-1.5">{children}</span>
    </Collapse>
  )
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
    voidBatch,
    insumos,
    crops,
  } = useProduccion()
  const { facilities, facilityId: activeFacilityId } = useActiveFacility()
  const onlyFacility = facilities.filter((f) => f.is_active !== false)
  const defaultFacility =
    activeFacilityId ?? (onlyFacility.length === 1 ? onlyFacility[0].id : null)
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
    const link = productionPeriodFromParam(searchParams.get('period'), TODAY)
    if (link?.from) setCustomFrom(link.from)
    if (link?.to) setCustomTo(link.to)
    if (link) setPeriod(link.period)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [query, setQuery] = useState('')
  const [categoryGroup, setCategoryGroup] = useState<'all' | CategoryGroup>('all')
  // Disponibles is the main list; a batch that runs out or is voided moves to
  // the history.
  const [showHistory, setShowHistory] = useState(false)
  const { sales } = useSales()
  const { movements, create: createMovement, remove: removeMovement } = useBatchMovements()
  const stockLinesOf = (r: LoteProd): StockLine[] =>
    [
      ...sales
        .filter((x) => x.batch === r._uuid)
        .map((x) => ({
          id: x.id,
          date: x.date,
          label: `Venta${x.customer ? ` a ${x.customer}` : ''}`,
          quantity: -x.quantity,
        })),
      ...movements
        .filter((m) => m.batch === r._uuid)
        .map((m) => ({
          id: m.id,
          date: m.date,
          label:
            m.kind === 'ajuste'
              ? `Ajuste: ${m.reasonDetail}`
              : m.reason === 'otro'
                ? m.reasonDetail || 'Otro'
                : EXIT_REASON_LABEL[m.reason],
          quantity: m.kind === 'salida' ? -m.quantity : m.quantity,
          movement: m,
        })),
    ].sort((a, b) => b.date.localeCompare(a.date))
  const herdCodes = useLiveQuery(
    async () =>
      new Map(
        (await db.animals.toArray()).map((a) => [
          a.id,
          String((a as { code?: string }).code ?? ''),
        ]),
      ),
    [],
  )
  const availableOf = (r: LoteProd): number =>
    availableToSell(r.cantidad, sales, r._uuid, undefined, batchMovementsDelta(movements, r._uuid))
  const unitCostOf = (id: string) => insumos.find((x) => x._uuid === id)?.unit_cost ?? null
  const originOf = (r: LoteProd): string => {
    if (r.rama === 'agricola') {
      const c = r.crop ? crops.find((x) => x.id === r.crop) : undefined
      return c ? `${c.code} · ${cropDisplayName(c)}` : r.crop ? 'Ciclo no visible' : ''
    }
    return (r.animales ?? []).map((id) => herdCodes?.get(id) || 'Animal').join(', ')
  }
  const inHistory = (r: LoteProd) => r.estado === 'agotado' || r.estado === 'anulado'

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [cardsOpen, setCardsOpen] = useState(true)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [modal, setModalRaw] = useState<ModalState | null>(null)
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

  const lockOf = useFacilityLock()
  const rowLock = (r: LoteProd) => lockOf(r.facility)
  const setModal = useLockedModalSetter(setModalRaw, rowLock, (msg) => showToast(msg, 'error'))

  const clearAll = () => {
    table.setFilters({})
    setQuery('')
  }

  // "Today" = most recent record date
  const todayISO = TODAY

  // Products the tenant's animals and crops yield, plus any already recorded.
  const animalTypes = useAnimalTypes()
  const productosDisponibles = useMemo(
    () =>
      productOptionsFor(
        animalTypes,
        crops.map((c) => c.type),
        data.map((r) => r.producto),
      ),
    [animalTypes, crops, data],
  )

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

  // Search and product group; the per-column filters and the sort are the table's.
  const searched = useMemo(() => {
    let rows = data.filter((r) => inHistory(r) === showHistory)
    // Consolidated stays the default: with no group picked nothing is cut, which
    // is what the list showed before this filter existed.
    if (categoryGroup !== 'all') {
      rows = rows.filter((r) => isInCategoryGroup(r.rama, categoryGroup))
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
          r.nombre,
          r.producto,
          r.productoNombre,
          r.ubicacion,
          originOf(r),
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

    return rows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, query, categoryGroup, teamUsers, showHistory, crops, herdCodes])

  const columns = useMemo(() => {
    const responsableName = (r: LoteProd) =>
      r.responsable
        ? (teamUsers.find((u) => u._uuid === r.responsable)?.nombre ?? r.responsable)
        : ''
    const sedeName = (r: LoteProd) =>
      (r.facility ? facilities.find((f) => f.id === r.facility)?.name : null) ?? ''
    const cost = (r: LoteProd) => batchProductionCost(r, unitCostOf)
    return [
      col<LoteProd>({ key: 'id', label: 'ID', filter: 'text', value: (r) => r.id }),
      col<LoteProd>({ key: 'nombre', label: 'Nombre', filter: 'text', value: (r) => r.nombre }),
      col<LoteProd>({
        key: 'rama',
        label: 'Rama',
        filter: 'multi',
        options: ['pecuaria', 'agricola'],
        optionLabels: BRANCH_LABEL,
        className: 'hidden xl:table-cell',
        value: (r) => r.rama,
      }),
      col<LoteProd>({
        key: 'producto',
        label: 'Tipo',
        filter: 'multi',
        options: productosDisponibles,
        value: (r) => r.producto,
      }),
      col<LoteProd>({
        key: 'productoNombre',
        label: 'Producto',
        filter: 'text',
        value: (r) => r.productoNombre,
      }),
      col<LoteProd>({
        key: 'fecha',
        label: 'Fecha',
        filter: 'daterange',
        maxDate: TODAY,
        sortFirst: 'desc',
        value: (r) => r.fecha,
      }),
      col<LoteProd>({
        key: 'origen',
        label: 'Origen',
        filter: 'text',
        className: 'hidden lg:table-cell',
        value: originOf,
      }),
      col<LoteProd>({
        key: 'ubicacion',
        label: 'Ubicación',
        filter: 'multi',
        className: 'hidden lg:table-cell',
        value: (r) => r.ubicacion,
      }),
      col<LoteProd>({
        key: 'sede',
        label: 'Sede',
        filter: 'multi',
        className: 'hidden lg:table-cell',
        value: sedeName,
      }),
      col<LoteProd>({
        key: 'cantidad',
        label: 'Cantidad',
        filter: 'range',
        rangeDecimals: QTY_DECIMALS,
        sortFirst: 'desc',
        value: (r) => r.cantidad,
      }),
      col<LoteProd>({
        key: 'disponible',
        label: 'Disponible',
        filter: 'range',
        rangeDecimals: QTY_DECIMALS,
        sortFirst: 'desc',
        value: availableOf,
      }),
      col<LoteProd>({
        key: 'estado',
        label: 'Estado',
        filter: 'multi',
        options: [...BATCH_STATUSES],
        optionLabels: BATCH_STATUS_LABEL,
        value: (r) => r.estado ?? 'disponible',
      }),
      col<LoteProd>({
        key: 'costoTotal',
        label: 'Costo total',
        filter: 'range',
        rangeDecimals: 2,
        className: 'hidden xl:table-cell',
        value: (r) => cost(r).total,
      }),
      col<LoteProd>({
        key: 'costoUnidad',
        label: 'Costo/u',
        filter: 'range',
        rangeDecimals: 2,
        className: 'hidden xl:table-cell',
        value: (r) => cost(r).perUnit,
      }),
      col<LoteProd>({
        key: 'responsable',
        label: 'Responsable',
        filter: 'text',
        className: 'hidden xl:table-cell',
        value: responsableName,
      }),
      col<LoteProd>({
        key: 'insumos',
        label: 'Insumos',
        filter: 'text',
        className: 'hidden xl:table-cell',
        value: (r) => formatSupplies(r.suppliesUsed),
      }),
      col<LoteProd>({
        key: 'horas',
        label: 'Horas',
        filter: 'range',
        rangeDecimals: 2,
        className: 'hidden xl:table-cell',
        value: (r) => r.horas,
      }),
      plainCol<LoteProd>('notas', 'Notas', undefined, 'hidden xl:table-cell'),
      plainCol<LoteProd>('acciones', 'Acciones', 'right'),
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productosDisponibles, teamUsers, facilities, sales, movements, insumos, crops, herdCodes])
  const table = useTableControls(searched, columns)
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
  useEffect(() => {
    setSelectedIds(new Set())
  }, [page, query, colFilters])

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)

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
    const m = new Map<string, LoteProd[]>()
    inRange.forEach((r) => m.set(r.producto, [...(m.get(r.producto) ?? []), r]))
    return [...m]
      .map(([label, rows]) => ({ label, value: rows.length, detail: qtyByUnit(rows) }))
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
    // Keyed by product and unit: litres and kilos of one product are not one figure.
    const cur: Record<string, number> = {},
      prev: Record<string, number> = {}
    const key = (r: LoteProd) => `${r.producto}\u0000${r.unidad}`
    data.forEach((r) => {
      const m = r.fecha.slice(0, 7)
      if (m === monthCurrent) cur[key(r)] = (cur[key(r)] || 0) + r.cantidad
      if (m === prevMonthDate) prev[key(r)] = (prev[key(r)] || 0) + r.cantidad
    })
    const all = new Set([...Object.keys(cur), ...Object.keys(prev)])
    return Array.from(all)
      .map((k) => {
        const [producto, unidad] = k.split('\u0000')
        const actual = cur[k] || 0
        const anterior = prev[k] || 0
        const delta =
          anterior === 0 ? (actual === 0 ? 0 : 100) : ((actual - anterior) / anterior) * 100
        return { producto, unidad, actual, anterior, delta }
      })
      .sort((a, b) => b.actual - a.actual)
  }, [data, monthCurrent, prevMonthDate])

  const hasFilter = !!(query || table.hasFilter)
  const emptyFiltered = data.some((r) => inHistory(r) === showHistory)
  const emptyProps = {
    icon: 'layers',
    title: 'Sin lotes de producción registrados',
    description: emptyFiltered
      ? undefined
      : 'Agrega tu primer lote de producción o impórtalos desde una plantilla.',
    filtered: emptyFiltered,
  }

  if (loading) return <PageSkeleton label="Cargando producción…" />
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
        downloadFile(
          `produccion_${new Date().toISOString().slice(0, 10)}.csv`,
          rowsToCSV(filtered, userNameOf, facilityName, unitCostOf, originOf, availableOf),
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
  }

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
      <FilterBackdrop controls={table} />

      {/* Page header */}
      <PageHeader
        title="Producción"
        subtitle="Bitácora de lotes de producción de tu finca."
        actions={
          <ModuleActions
            onClearFilters={clearAll}
            hasActiveFilter={hasFilter}
            onImport={
              canImport && canImportCsv
                ? () => guard(() => setModal({ kind: 'import' }))
                : undefined
            }
            onExport={canExportCsv ? onExportClick : undefined}
            exportDisabled={filtered.length === 0 || exportBusy}
            createLabel="Nuevo lote"
            createIcon="trending-up"
            onCreate={canWrite ? () => guard(() => setModal({ kind: 'new' })) : undefined}
          />
        }
      />

      {/* KPI cards */}
      <div className="flex flex-col gap-2">
        <div className="flex justify-end">
          <TextAction
            onClick={() => setCardsOpen((o) => !o)}
            icon={
              <Icon
                name="chevron-down"
                size={14}
                className={cn('transition-transform duration-300', cardsOpen && 'rotate-180')}
              />
            }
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
                ? '-'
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
        options={PRODUCTION_PERIODS}
        max={TODAY}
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
            <BarChartEmpty />
          ) : (
            <>
              <div key={`${chartMode}-${granularity}`} className="animate-tc-fade-up">
                <BarChart data={barData} productos={productosEnRango} mode={chartMode} />
              </div>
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
        {/* Donut: only at 1350px+ (also shown in mid section below that breakpoint) */}
        <div className="hidden min-[1350px]:flex min-[1350px]:flex-col bg-card border border-border rounded-xl p-5 min-w-0 h-[380px]">
          <div className="mb-2 shrink-0">
            <h3 className="text-lg font-semibold text-foreground tracking-tight leading-none mb-1">
              Distribución por producto
            </h3>
            <p className="text-xs text-muted-foreground">
              Qué parte de los {inRange.length} {inRange.length === 1 ? 'lote' : 'lotes'} del
              período es de cada producto, y cuánto produjo
            </p>
          </div>
          {donutData.length === 0 ? (
            <DonutChartEmpty />
          ) : (
            <div className="overflow-y-auto flex-1">
              <DonutChart data={donutData} totalLabel="LOTES" stack />
              <MesVsMes
                rows={mvmRows}
                current={monthName(monthCurrent)}
                previous={monthName(prevMonthDate)}
              />
            </div>
          )}
        </div>
      </div>

      {/* Mid section:
          <768px  → stacked (donut full-width, table/cards below)
          768–1024px → 2 cols [donut | table]
          1024–1350px → stacked again (lg:grid-cols-1)
          1350px+ → donut hidden here (shown in charts row) */}
      <div className="grid grid-cols-1 gap-4">
        {/* Donut: hidden at 1350px+ */}
        <div className="min-[1350px]:hidden bg-card border border-border rounded-xl p-5 flex flex-col min-w-0 md:h-[380px]">
          <div className="mb-2 shrink-0">
            <h3 className="text-lg font-semibold text-foreground tracking-tight leading-none mb-1">
              Distribución por producto
            </h3>
            <p className="text-xs text-muted-foreground">
              Qué parte de los {inRange.length} {inRange.length === 1 ? 'lote' : 'lotes'} del
              período es de cada producto, y cuánto produjo
            </p>
          </div>
          {donutData.length === 0 ? (
            <DonutChartEmpty />
          ) : (
            <div className="md:overflow-y-auto md:flex-1">
              <DonutChart data={donutData} totalLabel="LOTES" />
              <MesVsMes
                rows={mvmRows}
                current={monthName(monthCurrent)}
                previous={monthName(prevMonthDate)}
              />
            </div>
          )}
        </div>

        {/* Table area */}
        <ListPanel>
          <ListPanelHeader centered>
            <div className="flex flex-wrap items-center gap-2 max-lg:order-first">
              <SearchField
                placeholder="Buscar lote, producto, responsable, insumo…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="max-lg:w-full lg:w-[280px] lg:h-10 max-md:h-12 max-md:rounded-xl max-md:px-3.5 max-md:[&_input]:text-base"
              />
            </div>
            <Segmented
              ariaLabel="Existencias"
              value={showHistory ? 'historial' : 'activos'}
              onValueChange={(v) => {
                setShowHistory(v === 'historial')
                setPage(1)
              }}
              className="max-lg:w-full max-md:rounded-xl lg:justify-self-center"
            >
              <Segment value="activos">
                <Icon name="package-check" size={15} /> Activos
              </Segment>
              <Segment value="historial">
                <Icon name="history" size={15} /> Historial
              </Segment>
            </Segmented>
            <div className="flex flex-wrap items-center justify-end gap-3">
              <div role="group" aria-label="Rama" className="flex flex-wrap gap-1.5">
                {(['all', ...CATEGORY_GROUPS] as const).map((g) => (
                  <Chip
                    key={g}
                    active={categoryGroup === g}
                    count={
                      g === 'all'
                        ? data.length
                        : data.filter((r) => isInCategoryGroup(r.rama, g)).length
                    }
                    className="shrink-0 max-md:h-9"
                    onClick={() => {
                      setCategoryGroup(g)
                      setPage(1)
                    }}
                  >
                    {g === 'all' ? 'Todos' : CATEGORY_GROUP_LABEL[g]}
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
              </div>
            </div>
          </ListPanelHeader>

          {showHistory && (
            <div className="lg:px-4 lg:pt-4">
              <HistoryNotice
                shown={filtered.length}
                total={data.filter(inHistory).length}
                noun={['lote', 'lotes']}
                hasFilter={hasFilter}
                onClearFilters={clearAll}
              >
                Lotes que ya no tienen existencias para vender: agotados y anulados.
              </HistoryNotice>
            </div>
          )}

          {/* Mobile filters (< lg) */}
          <MobileListFilters
            selects={[
              {
                id: 'produccion-filtro-producto',
                label: 'Producto',
                value: (colFilters.producto as string[] | undefined)?.[0] ?? ALL_PRODUCTOS,
                allLabel: ALL_PRODUCTOS,
                options: productosDisponibles,
                onChange: (v) => setColFilter('producto', v ? [v] : []),
              },
              ...(teamUsers.length > 0
                ? [
                    {
                      id: 'produccion-filtro-responsable',
                      label: 'Responsable',
                      value: (colFilters.responsable as string | undefined) || ALL_RESPONSABLES,
                      allLabel: ALL_RESPONSABLES,
                      options: teamUsers.map((u) => u.nombre),
                      onChange: (v: string | null) => setColFilter('responsable', v ?? ''),
                    },
                  ]
                : []),
            ]}
            sorts={[
              { key: 'cantidad', label: 'Cantidad', asc: 'Menor → Mayor', desc: 'Mayor → Menor' },
              {
                key: 'fecha',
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

          {filtered.length === 0 && <EmptyState {...emptyProps} />}

          {/* Mobile card list */}
          <div
            className={cn(
              'lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3 content-start',
              filtered.length === 0 && 'hidden',
            )}
          >
            {paginated.map((r) => (
              <div
                key={r._uuid}
                {...lockedRowProps(rowLock(r))}
                className={cn(
                  'bg-card border border-border rounded-xl p-4',
                  selectedIds.has(r._uuid) && 'border-primary bg-primary-50',
                  rowLock(r) && LOCKED_ROW_CLASS,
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
                        {r.id || 'Sin ID aún'}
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
                        variant="outline"
                        size="md"
                        fullWidth
                        iconLeft={<Icon name="pencil" size={14} />}
                        onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                      >
                        Editar
                      </Button>
                    )}
                    {canDelete && (
                      <DeleteButton
                        size="md"
                        fullWidth
                        onClick={() => guard(() => setModal({ kind: 'delete', row: r }))}
                      />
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

          {/* Table: hidden on mobile/tablet */}
          {filtered.length > 0 && (
            <div className="hidden lg:block">
              <>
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
                                    if (checked)
                                      setSelectedIds((s) => new Set([...s, ...allPageUuids]))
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
                            <ColumnHeads
                              columns={columns}
                              controls={table}
                              skip={hasActions ? [] : ['acciones']}
                            />
                          </tr>
                        )
                      })()}
                    </thead>
                    <tbody>
                      {paginated.map((r) => (
                        <tr
                          key={r._uuid}
                          {...lockedRowProps(rowLock(r))}
                          className={cn(
                            'border-b border-muted last:border-0 hover:bg-background transition-colors duration-[120ms]',
                            selectedIds.has(r._uuid) && 'bg-primary-50',
                            rowLock(r) && LOCKED_ROW_CLASS,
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
                                {r.id || 'Sin ID aún'}
                              </button>
                              <DirtyIndicator isDirty={r._dirty} />
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-sm font-medium text-foreground">
                            {r.nombre || '-'}
                          </td>
                          <td className="px-4 py-3.5 text-sm hidden xl:table-cell">
                            {batchBranch(r)}
                          </td>
                          <td className="px-4 py-3.5">
                            <ProductoPill value={r.producto} />
                          </td>
                          <td className="px-4 py-3.5 text-sm">{r.productoNombre || '-'}</td>
                          <td className="px-4 py-3.5 text-sm whitespace-nowrap">
                            {fmtFecha(r.fecha)}
                          </td>
                          <td className="px-4 py-3.5 text-sm max-w-[220px] truncate hidden lg:table-cell">
                            {originOf(r) || '-'}
                          </td>
                          <td className="px-4 py-3.5 text-sm hidden lg:table-cell">
                            {r.ubicacion || '-'}
                          </td>
                          <td className="px-4 py-3.5 text-sm hidden lg:table-cell">
                            {facilityName(r.facility) ?? '-'}
                          </td>
                          <td className="px-4 py-3.5 text-sm text-right tabular-nums whitespace-nowrap">
                            <span className="font-semibold">
                              {r.cantidad.toLocaleString('es-CO')}
                            </span>{' '}
                            <span className="text-xs text-muted-foreground">{r.unidad}</span>
                          </td>
                          <td className="px-4 py-3.5 text-sm text-right tabular-nums whitespace-nowrap">
                            {availableOf(r).toLocaleString('es-CO')}{' '}
                            <span className="text-xs text-muted-foreground">{r.unidad}</span>
                          </td>
                          <td className="px-4 py-3.5">
                            <BatchStatusBadge status={r.estado ?? 'disponible'} />
                          </td>
                          <td className="px-4 py-3.5 text-sm text-right tabular-nums hidden xl:table-cell">
                            {fmtCOP(batchProductionCost(r, unitCostOf).total)}
                          </td>
                          <td className="px-4 py-3.5 text-sm text-right tabular-nums hidden xl:table-cell">
                            {(() => {
                              const u = batchProductionCost(r, unitCostOf).perUnit
                              return u != null ? fmtCOP(u) : '-'
                            })()}
                          </td>
                          <td className="px-4 py-3.5 text-sm hidden xl:table-cell">
                            {(teamUsers.find((u) => u._uuid === r.responsable)?.nombre ??
                              r.responsable) ||
                              '-'}
                          </td>
                          <td className="px-4 py-3.5 max-w-[260px] hidden xl:table-cell">
                            <ExpandableSupplies supplies={r.suppliesUsed} />
                          </td>
                          <td className="px-4 py-3.5 text-sm text-right tabular-nums hidden xl:table-cell">
                            {r.horas == null ? '-' : r.horas}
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
              </>
            </div>
          )}
        </ListPanel>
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
            {modal.kind === 'exit' || modal.kind === 'adjust' ? (
              (() => {
                const Stock = modal.kind === 'exit' ? BatchExitModal : BatchAdjustModal
                return (
                  <Stock
                    batch={modal.row}
                    available={availableOf(modal.row)}
                    onCancel={() => setModal(null)}
                    onSave={async (d) => {
                      try {
                        await createMovement(d)
                      } catch (e) {
                        showToast(e instanceof Error ? e.message : String(e), 'error')
                        return
                      }
                      setModal(null)
                      showToast(d.kind === 'ajuste' ? 'Existencias ajustadas' : 'Salida registrada')
                    }}
                  />
                )
              })()
            ) : modal.kind === 'void' ? (
              <BatchVoidModal
                batch={modal.row}
                onCancel={() => setModal(null)}
                onConfirm={async (reason) => {
                  try {
                    await voidBatch(modal.row, reason)
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : String(e), 'error')
                    return
                  }
                  setModal(null)
                  showToast(`Lote ${modal.row.id} anulado`)
                }}
              />
            ) : modal.kind === 'import' ? (
              <ProduccionImportModal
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
              <DeleteConfirmCard
                title={`Eliminar ${selectedIds.size} ${selectedIds.size === 1 ? 'lote' : 'lotes'}`}
                question={
                  <>
                    ¿Seguro que quieres eliminar <strong>{selectedIds.size}</strong>{' '}
                    {selectedIds.size === 1 ? 'lote' : 'lotes'} del registro?
                  </>
                }
                guidance={`Úsalo solo si ${selectedIds.size === 1 ? 'lo cargaste' : 'los cargaste'} por error: los insumos que ${selectedIds.size === 1 ? 'consumió vuelven' : 'consumieron vuelven'} al stock y su venta y su costo salen del estado de resultados.`}
                busy={bulkDeleting}
                onCancel={() => setModal(null)}
                onConfirm={async () => {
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
              />
            ) : modal.kind === 'new' ? (
              <BatchForm
                title="Nuevo lote de producción"
                subtitle="Qué obtuviste, de dónde salió, cuánto y cuánto costó."
                facilities={facilities}
                defaultFacility={defaultFacility}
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
              <BatchForm
                title={`Editar lote ${modal.row.id}`}
                subtitle="Modifica los campos y guarda los cambios."
                facilities={facilities}
                defaultFacility={defaultFacility}
                initial={modal.row}
                teamUsers={teamUsers}
                insumos={insumos}
                crops={crops}
                isAdmin={isAdmin}
                currentUserId={currentUserId}
                onCancel={() => setModal(null)}
                onSave={async (row) => {
                  // The server moves the stock with the batch: it takes or
                  // gives back the difference in the consumption of each supply
                  // in the same write. Nothing is adjusted from here.
                  try {
                    await update(row, isAdmin)
                  } catch (e) {
                    showToast(updateErrorMessage(e), 'error')
                    return
                  }
                  setModal(null)
                  showToast(`Lote ${row.id} actualizado`)
                }}
              />
            ) : (
              <DeleteConfirmCard
                title="Eliminar lote"
                question={
                  <>
                    ¿Seguro que quieres eliminar el lote <strong>{modal.row.id}</strong> (
                    {modal.row.producto}, {fmtFecha(modal.row.fecha)})?
                  </>
                }
                guidance="Úsalo solo si lo cargaste por error: los insumos que consumió vuelven al stock y su venta y su costo salen del estado de resultados."
                onCancel={() => setModal(null)}
                onConfirm={async () => {
                  try {
                    await remove(modal.row._uuid)
                    setModal(null)
                    showToast(`Lote ${modal.row.id} eliminado`)
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : String(e), 'error')
                  }
                }}
              />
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
          origin={originOf(selectedBatch)}
          available={availableOf(selectedBatch)}
          stockLines={stockLinesOf(selectedBatch)}
          unitCostOf={unitCostOf}
          onExit={
            canWrite
              ? (batch) => {
                  setSelectedBatch(null)
                  guard(() => setModal({ kind: 'exit', row: batch }))
                }
              : undefined
          }
          onAdjust={
            canWrite
              ? (batch) => {
                  setSelectedBatch(null)
                  guard(() => setModal({ kind: 'adjust', row: batch }))
                }
              : undefined
          }
          onVoid={
            canDelete
              ? (batch) => {
                  setSelectedBatch(null)
                  guard(() => setModal({ kind: 'void', row: batch }))
                }
              : undefined
          }
          onDeleteMovement={
            canDelete
              ? async (m) => {
                  try {
                    await removeMovement(m.id)
                    showToast('Salida eliminada')
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : String(e), 'error')
                  }
                }
              : undefined
          }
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
