import React, { useEffect, useState, useCallback } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  LabelList,
  Legend,
} from 'recharts'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { AppLayout } from '@/components/layout/AppLayout'
import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { RecentActivity } from '@/components/dashboard/RecentActivity'
import { SuppliesBarChart } from '@/components/dashboard/SuppliesBarChart'
import { TextAction } from '@/components/ui/text-action'
import { useTour } from '@/hooks/useTour'
import { useActiveFacility } from '@/context/facility-context'
import { withFacility } from '@/features/facilities/facilitiesService'
import { ScopeBadge } from '@/components/shared/ScopeBadge'

const MONTHS_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
]
const MONTHS_ES_FULL: Record<string, string> = {
  Ene: 'Enero',
  Feb: 'Febrero',
  Mar: 'Marzo',
  Abr: 'Abril',
  May: 'Mayo',
  Jun: 'Junio',
  Jul: 'Julio',
  Ago: 'Agosto',
  Sep: 'Septiembre',
  Oct: 'Octubre',
  Nov: 'Noviembre',
  Dic: 'Diciembre',
}
const donutColors = [
  '#3B82F6',
  '#EF4444',
  '#22C55E',
  '#F97316',
  '#8B5CF6',
  '#14B8A6',
  '#EC4899',
  '#EAB308',
  '#6366F1',
  '#10B981',
  '#DC2626',
]
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

interface DashboardMetrics {
  animals_active: number
  animals_this_month: number
  supplies_low_stock: number
  vaccines_expired: number
  vaccines_due_soon: number
  production_this_month: Record<string, number>
  production_last_month: Record<string, number>
}
interface Animal {
  id: string
  code: string
  name: string
  type: string
  health_status: string
}
interface Supply {
  id: string
  name: string
  quantity: number
  min_quantity: number
  unit: string
  is_low_stock: boolean
}
interface VaccineRecord {
  id: string
  animal: string
  vaccine_name: string
  expires_at: string
  is_due_soon: boolean
}
interface ProductionBatch {
  id: string
  date: string
  product_type: string
  quantity: number
}

function sumRecord(r: Record<string, number>) {
  return Object.values(r).reduce((a, b) => a + b, 0)
}
function getLast6Months() {
  const now = new Date()
  const out = []
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    out.push({
      year: d.getFullYear(),
      month: d.getMonth(),
      label: MONTHS_ES[d.getMonth()],
    })
  }
  return out
}
const UNIT_MAP: Record<string, string> = {
  leche: 'L',
  huevo: 'uds',
  cultivo: 'kg',
  carne: 'kg',
  queso: 'kg',
  miel: 'L',
  lana: 'kg',
  frutas: 'kg',
  hortalizas: 'kg',
  cafe: 'kg',
  otro: 'uds',
}

const CHART_COLORS = [
  '#2D6A4F',
  '#D97706',
  '#0891B2',
  '#7C3AED',
  '#DC2626',
  '#059669',
  '#D97706',
  '#1D4ED8',
  '#BE185D',
  '#92400E',
  '#374151',
]

function ProdTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean
  payload?: { name: string; value: number; color: string }[]
  label?: string
}) {
  if (!active || !payload?.length) return null
  const month = MONTHS_ES_FULL[label ?? ''] ?? label
  const items = payload.filter((p) => p.value > 0)
  return (
    <div
      style={{
        background: '#0F3D2A',
        borderRadius: 6,
        padding: '8px 12px 10px',
        minWidth: 170,
        boxShadow: '0 4px 20px rgba(0,0,0,0.35)',
        pointerEvents: 'none',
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
        {month}
      </div>
      {items.map((p) => (
        <div
          key={p.name}
          style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}
        >
          <span
            style={{
              display: 'inline-block',
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: p.color,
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
            {capitalize(p.name)}
          </span>
          <span
            style={{ fontSize: 11, color: '#fff', fontWeight: 600, fontFamily: 'var(--font-sans)' }}
          >
            {p.value.toLocaleString()} {UNIT_MAP[p.name] ?? ''}
          </span>
        </div>
      ))}
    </div>
  )
}

function buildLineData(batches: ProductionBatch[]) {
  const months = getLast6Months()
  const productTypes = [...new Set(batches.map((b) => b.product_type))]
  const map: Record<string, Record<string, number>> = {}
  for (const b of batches) {
    const parts = b.date.split('-')
    const y = Number(parts[0])
    const m = Number(parts[1]) - 1
    const k = `${y}-${m}`
    if (!map[k]) map[k] = {}
    map[k][b.product_type] = (map[k][b.product_type] ?? 0) + Number(b.quantity)
  }
  return {
    data: months.map((mo) => {
      const entry: Record<string, number | string> = { mes: mo.label }
      const monthData = map[`${mo.year}-${mo.month}`] ?? {}
      productTypes.forEach((type) => {
        entry[type] = monthData[type] ?? 0
      })
      return entry
    }),
    productTypes,
  }
}
function buildDonutData(animals: Animal[]) {
  const counts: Record<string, number> = {}
  for (const a of animals) counts[a.type] = (counts[a.type] ?? 0) + 1
  return Object.entries(counts).map(([name, value]) => ({ name, value }))
}
function formatDateES(iso: string) {
  const d = new Date(iso)
  return `${d.getDate()} ${MONTHS_ES[d.getMonth()]}`
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SectionCard({
  title,
  action,
  children,
  className,
  headerClassName,
}: {
  title: string
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
  headerClassName?: string
}) {
  return (
    <div
      className={cn('bg-card rounded-lg border border-border shadow-sm flex flex-col', className)}
    >
      <div
        className={cn(
          'flex items-center justify-between px-5 py-4 border-b border-border shrink-0',
          headerClassName,
        )}
      >
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {action}
      </div>
      <div>{children}</div>
    </div>
  )
}

function AnimalDonut({
  data,
  total,
  colors,
}: {
  data: { name: string; value: number }[]
  total: number
  colors: string[]
}) {
  const [hoveredI, setHoveredI] = useState<number | null>(null)
  const size = 168,
    cx = size / 2,
    cy = size / 2,
    r = 64,
    r2 = 44
  const sum = data.reduce((s, d) => s + d.value, 0) || 1

  const arc = (startA: number, endA: number) => {
    const [x1, y1] = [cx + r * Math.cos(startA), cy + r * Math.sin(startA)]
    const [x2, y2] = [cx + r * Math.cos(endA), cy + r * Math.sin(endA)]
    const [x3, y3] = [cx + r2 * Math.cos(endA), cy + r2 * Math.sin(endA)]
    const [x4, y4] = [cx + r2 * Math.cos(startA), cy + r2 * Math.sin(startA)]
    const large = endA - startA > Math.PI ? 1 : 0
    return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} L ${x3} ${y3} A ${r2} ${r2} 0 ${large} 0 ${x4} ${y4} Z`
  }

  let acc = 0
  const slices = data
    .map((d, i) => {
      if (d.value <= 0) return null
      const start = (acc / sum) * Math.PI * 2 - Math.PI / 2
      acc += d.value
      const end = (acc / sum) * Math.PI * 2 - Math.PI / 2
      if (end - start < 0.001) return null
      const midA = (start + end) / 2
      return { i, d, midA, path: arc(start, end) }
    })
    .filter(Boolean) as Array<{
    i: number
    d: { name: string; value: number }
    midA: number
    path: string
  }>

  const hovered = hoveredI !== null ? data[hoveredI] : null

  if (data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-6 py-8">
        <Icon name="pie-chart" size={22} strokeWidth={1.5} className="text-muted-foreground/40" />
        <svg width="84" height="84" viewBox="0 0 84 84">
          <circle
            cx="42"
            cy="42"
            r="30"
            fill="none"
            stroke="var(--color-border)"
            strokeWidth="12"
          />
        </svg>
        <p className="text-xs text-center text-muted-foreground leading-relaxed max-w-50">
          Distribución de animales activos por tipo de especie
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-row md:flex-col lg:flex-row items-center justify-center gap-4 px-4 py-4">
      <div className="w-1/2 md:w-full md:max-w-[180px] lg:w-[200px] lg:max-w-[220px]">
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
            slices.map(({ i, midA, path }) => (
              <path
                key={i}
                d={path}
                fill={colors[i % colors.length]}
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
                  {hovered.value}
                </text>
                <text
                  x={cx}
                  y={cy + 14}
                  fontSize={9.5}
                  fill="var(--color-muted-foreground)"
                  fontFamily="var(--font-sans)"
                >
                  {capitalize(
                    hovered.name.length > 10 ? hovered.name.slice(0, 9) + '…' : hovered.name,
                  )}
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
                  {total}
                </text>
                <text
                  x={cx}
                  y={cy + 14}
                  fontSize={10}
                  fill="var(--color-muted-foreground)"
                  fontFamily="var(--font-sans)"
                >
                  ANIMALES
                </text>
              </>
            )}
          </g>
        </svg>
      </div>
      <div className="w-1/2 md:w-full lg:flex-1 lg:max-w-[190px] flex flex-col gap-1.5 px-1">
        {data.length === 0 ? (
          <span className="text-sm text-muted-foreground">Sin datos.</span>
        ) : (
          data.map((d, i) => (
            <div
              key={d.name}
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
                style={{ background: colors[i % colors.length] }}
              />
              <span className="flex-1 min-w-0 truncate">{capitalize(d.name)}</span>
              <span className="font-semibold tabular-nums">{d.value}</span>
              <span className="text-xs text-muted-foreground tabular-nums w-[38px] text-right">
                {Math.round((d.value / sum) * 100)}%
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function DashboardPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { facilityId } = useActiveFacility()
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null)
  const [animals, setAnimals] = useState<Animal[]>([])
  const [supplies, setSupplies] = useState<Supply[]>([])
  const [vaccines, setVaccines] = useState<VaccineRecord[]>([])
  const [batches, setBatches] = useState<ProductionBatch[]>([])
  const [tenantName, setTenantName] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [hoveredLine, setHoveredLine] = useState<string | null>(null)
  const { startTour } = useTour()

  const loadData = useCallback(() => {
    setLoading(true)
    setError(null)
    // Every source is scoped to the active facility, or none of them is: the
    // panel mixes the aggregate endpoint with its own lists, and half-scoped
    // numbers side by side are worse than consolidated ones.
    Promise.all([
      fetchWithAuth(withFacility('/api/v1/dashboard/', facilityId)),
      fetchAllPages<Animal>(withFacility('/api/v1/animals/', facilityId)),
      fetchAllPages<Supply>(withFacility('/api/v1/inventory/supplies/', facilityId)),
      fetchAllPages<VaccineRecord>(withFacility('/api/v1/health/vaccines/', facilityId)),
      fetchAllPages<ProductionBatch>(withFacility('/api/v1/production/batches/', facilityId)),
      fetchWithAuth('/api/v1/auth/users/me/'),
    ])
      .then(async ([mR, a, s, v, p, meRes]) => {
        if (!mR.ok) throw new Error('fetch failed')
        const m = await mR.json()
        setMetrics(m)
        setAnimals(a)
        setSupplies(s)
        setVaccines(v)
        setBatches(p)
        if (meRes.ok) {
          const meData = await meRes.json()
          setTenantName(meData.farm_name ?? '')
          if (meData.must_change_password) {
            navigate('/cambiar-clave')
            return
          }
        }
      })
      .catch(() => setError('Error al cargar datos.'))
      .finally(() => setLoading(false))
  }, [navigate, facilityId])

  useEffect(() => {
    loadData()
  }, [loadData, location.key])

  useEffect(() => {
    if (!loading) {
      const t = setTimeout(() => startTour(), 600)
      return () => clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading])

  if (loading)
    return (
      <AppLayout activeNav="dashboard">
        <div className="p-8 text-sm text-muted-foreground">Cargando...</div>
      </AppLayout>
    )
  if (error)
    return (
      <AppLayout activeNav="dashboard">
        <ErrorScreen message={error} onRetry={loadData} />
      </AppLayout>
    )

  const prodThisTotal = metrics ? sumRecord(metrics.production_this_month) : 0
  const prodLastTotal = metrics ? sumRecord(metrics.production_last_month) : 0
  const prodPct =
    prodLastTotal > 0 ? (((prodThisTotal - prodLastTotal) / prodLastTotal) * 100).toFixed(1) : null
  const animalById = Object.fromEntries(animals.map((a) => [a.id, a]))

  const CARD_ROUTES: Record<string, (() => void) | null> = {
    animales: () => navigate('/animales?exclude_dead=true'),
    produccion: () => navigate('/produccion?period=30d'),
    insumos: () => navigate('/insumos'),
    alertas: () => navigate('/insumos?filter=critico'),
  }

  const animalesActivos = animals.filter((a) => a.health_status !== 'fallecido').length
  // Matches the backend's own critical-stock rule (back/dashboard/services.py:
  // `quantity__lt=F("min_quantity")`), strictly less than, not less-or-equal.
  const stockCritico = supplies.filter((s) => Number(s.quantity) < Number(s.min_quantity)).length

  const kpiCards = [
    {
      key: 'animales',
      label: 'Animales activos',
      value: String(animalesActivos || (metrics?.animals_active ?? '—')),
      sub:
        metrics?.animals_this_month && metrics.animals_this_month > 0
          ? `+${metrics.animals_this_month} este mes`
          : 'con buena salud',
      icon: 'beef',
      iconColor: 'text-primary',
      iconBg: 'bg-primary-50',
      destructive: false,
    },
    {
      key: 'produccion',
      label: 'Producción mensual',
      value: prodThisTotal ? prodThisTotal.toLocaleString() : '0',
      sub: prodPct
        ? `${Number(prodPct) >= 0 ? '+' : ''}${prodPct}% vs mes anterior`
        : 'sin registros este mes',
      icon: 'trending-up',
      iconColor: 'text-success-foreground',
      iconBg: 'bg-success-100',
      destructive: false,
    },
    {
      key: 'insumos',
      label: 'Insumos disponibles',
      value: String(supplies.length),
      sub: 'ítems en stock',
      icon: 'package',
      iconColor: 'text-info-foreground',
      iconBg: 'bg-info-100',
      destructive: false,
    },
    {
      key: 'alertas',
      label: 'Alertas stock crítico',
      value: String(stockCritico || (metrics?.supplies_low_stock ?? '—')),
      sub: 'insumos requieren atención',
      icon: 'alert-triangle',
      iconColor: 'text-destructive-900',
      iconBg: 'bg-destructive-100',
      destructive: true,
    },
  ]

  const { data: lineData, productTypes: rawProductTypes } = buildLineData(batches)
  const productTypes = [...rawProductTypes].sort((a, b) => {
    const sumA = lineData.reduce((s, m) => s + ((m[a] as number) ?? 0), 0)
    const sumB = lineData.reduce((s, m) => s + ((m[b] as number) ?? 0), 0)
    return sumB - sumA
  })
  const donutData = buildDonutData(animals)
  const vacunas = vaccines
    .filter((v) => v.is_due_soon)
    .slice(0, 6)
    .map((v) => ({
      vacuna: v.vaccine_name,
      animalNombre: animalById[v.animal]?.name ?? '',
      animalCodigo: animalById[v.animal]?.code ?? v.animal,
      fecha: formatDateES(v.expires_at),
    }))
  // Totals from the backend, not the capped-at-6 `vacunas` list above: an
  // expired vaccine never shows up there at all (only `is_due_soon` ones do),
  // and the list can hide how many due-soon records exist past the cap.
  const vaccinesExpired = metrics?.vaccines_expired ?? 0
  const vaccinesDueSoon = metrics?.vaccines_due_soon ?? 0

  const stockBajo = supplies
    .filter((s) => {
      const c = Number(s.quantity) || 0
      const m = Number(s.min_quantity) || 0
      return m > 0 && c > m && c <= m * 1.5
    })
    .slice(0, 5)
    .map((s) => ({
      nombre: s.name,
      minimo: s.min_quantity,
      actual: s.quantity,
      unidad: s.unit,
    }))

  return (
    <AppLayout activeNav="dashboard">
      <div className="py-8 space-y-8">
        {/* Page header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">
              Panel Central{tenantName ? ` de ${tenantName}` : ''}
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {new Date().toLocaleDateString('es-CO', {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </p>
          </div>
          <ScopeBadge />
        </div>

        {/* KPI cards — 1 col mobile, 2 tablet, 4 desktop */}
        <div className="grid grid-cols-1 min-[700px]:grid-cols-2 lg:grid-cols-4 gap-4">
          {kpiCards.map((kpi) => {
            const prodEntries =
              kpi.key === 'produccion' && metrics
                ? Object.entries(metrics.production_this_month).filter(([, v]) => v > 0)
                : []
            return (
              <div key={kpi.key} data-tour={`kpi-${kpi.key}`} className="relative group">
                <div
                  onClick={CARD_ROUTES[kpi.key] ?? undefined}
                  className={cn(
                    'rounded-lg border shadow-sm px-5 py-4 min-h-[120px] flex flex-col justify-between',
                    'transition-transform duration-[150ms]',
                    kpi.destructive
                      ? 'bg-destructive-100 border-destructive-300/70'
                      : 'bg-card border-border',
                    CARD_ROUTES[kpi.key]
                      ? 'cursor-pointer hover:scale-[1.02] hover:shadow-md'
                      : 'cursor-default',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-medium text-muted-foreground leading-snug">
                      {kpi.label}
                    </p>
                    <div
                      className={cn(
                        'w-9 h-9 rounded-md flex items-center justify-center shrink-0',
                        kpi.iconBg,
                        kpi.destructive && 'border border-destructive-300',
                      )}
                    >
                      <Icon
                        name={kpi.icon}
                        size={18}
                        strokeWidth={1.75}
                        className={kpi.iconColor}
                      />
                    </div>
                  </div>
                  <div>
                    <p
                      className={cn(
                        'text-3xl font-bold tracking-tight',
                        kpi.destructive ? 'text-destructive-900' : 'text-foreground',
                      )}
                    >
                      {kpi.value}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">{kpi.sub}</p>
                  </div>
                </div>
                {prodEntries.length > 0 && (
                  <div
                    className="absolute z-20 top-0 left-full ml-3 w-52 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150"
                    style={{
                      borderRadius: 6,
                      background: '#0F3D2A',
                      padding: '8px 12px 10px',
                      boxShadow: '0 4px 20px rgba(0,0,0,0.35)',
                    }}
                  >
                    <p
                      style={{
                        fontSize: 10,
                        fontWeight: 600,
                        color: 'rgba(255,255,255,0.55)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.06em',
                        marginBottom: 6,
                      }}
                    >
                      Desglose del mes
                    </p>
                    {prodEntries.map(([type, val]) => (
                      <div
                        key={type}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                          marginBottom: 2,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 11,
                            color: 'rgba(255,255,255,0.85)',
                            fontFamily: 'var(--font-sans)',
                          }}
                        >
                          {capitalize(type)}
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            color: '#fff',
                            fontFamily: 'var(--font-sans)',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {val.toLocaleString()} {UNIT_MAP[type] ?? ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* Charts — 1 col mobile, 2 col desktop */}
        <div className="grid grid-cols-1 lg:grid-cols-[2fr_3fr] gap-6">
          {/* Area — producción últimos 6 meses (full row on desktop) */}
          <SectionCard
            title="Producción últimos 6 meses"
            className="col-span-1 lg:col-span-2"
            action={
              <TextAction onClick={() => navigate('/produccion?period=6m')}>
                Ver detalles
              </TextAction>
            }
          >
            {productTypes.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 px-6 py-10">
                <Icon
                  name="trending-up"
                  size={22}
                  strokeWidth={1.5}
                  className="text-muted-foreground/40"
                />
                <svg width="220" height="72" viewBox="0 0 220 72">
                  <line
                    x1="20"
                    y1="8"
                    x2="20"
                    y2="60"
                    stroke="var(--color-border)"
                    strokeWidth="1.5"
                  />
                  <line
                    x1="20"
                    y1="60"
                    x2="215"
                    y2="60"
                    stroke="var(--color-border)"
                    strokeWidth="1.5"
                  />
                  <line
                    x1="20"
                    y1="24"
                    x2="215"
                    y2="24"
                    stroke="var(--color-border)"
                    strokeWidth="0.75"
                    strokeDasharray="4 3"
                  />
                  <line
                    x1="20"
                    y1="42"
                    x2="215"
                    y2="42"
                    stroke="var(--color-border)"
                    strokeWidth="0.75"
                    strokeDasharray="4 3"
                  />
                </svg>
                <p className="text-xs text-center text-muted-foreground leading-relaxed max-w-55">
                  Volumen de producción registrado en los últimos 6 meses
                </p>
              </div>
            ) : (
              <div className="px-4 py-4" style={{ height: 280 }}>
                <ResponsiveContainer width="100%" height={248}>
                  <LineChart data={lineData} margin={{ top: 16, right: 48, left: 12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7E1" vertical={false} />
                    <XAxis
                      dataKey="mes"
                      tick={{ fontSize: 12, fill: '#5A615C' }}
                      axisLine={false}
                      tickLine={false}
                      padding={{ left: 40, right: 40 }}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#5A615C' }}
                      axisLine={false}
                      tickLine={false}
                      width={48}
                    />
                    <Tooltip wrapperStyle={{ zIndex: 9999 }} content={<ProdTooltip />} />
                    <Legend
                      content={({ payload }) => (
                        <div className="flex flex-wrap justify-center items-center gap-x-5 gap-y-1.5 pt-2">
                          {(payload ?? []).map((entry) => {
                            const dk =
                              typeof entry.dataKey === 'string'
                                ? entry.dataKey
                                : String(entry.dataKey ?? '')
                            return (
                              <div
                                key={dk}
                                onClick={() => setHoveredLine(hoveredLine === dk ? null : dk)}
                                className="flex items-center gap-1.5 cursor-pointer select-none"
                                style={{ opacity: hoveredLine && hoveredLine !== dk ? 0.35 : 1 }}
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: entry.color }}
                                />
                                <span className="text-xs text-foreground/80">
                                  {capitalize(entry.value ?? '')}
                                </span>
                              </div>
                            )
                          })}
                          {hoveredLine && (
                            <TextAction onClick={() => setHoveredLine(null)}>
                              Limpiar filtros
                            </TextAction>
                          )}
                        </div>
                      )}
                    />
                    {productTypes.map((type, i) => (
                      <Line
                        key={type}
                        type="monotone"
                        dataKey={type}
                        stroke={CHART_COLORS[i % CHART_COLORS.length]}
                        strokeWidth={2}
                        opacity={hoveredLine ? (hoveredLine === type ? 1 : 0.12) : 1}
                        dot={{ r: 3, strokeWidth: 1 }}
                        activeDot={{ r: 5 }}
                        connectNulls
                        isAnimationActive={false}
                      >
                        <LabelList
                          dataKey={type}
                          position="top"
                          style={{
                            fontSize: 11,
                            fill: CHART_COLORS[i % CHART_COLORS.length],
                            fontWeight: 600,
                          }}
                          formatter={(v) =>
                            hoveredLine === type
                              ? `${(Number(v) || 0).toLocaleString()}${UNIT_MAP[type] ? ` ${UNIT_MAP[type]}` : ''}`
                              : ''
                          }
                        />
                      </Line>
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </SectionCard>

          {/* Donut + Bar — fila inferior */}
          <div className="col-span-1 lg:col-span-2 flex flex-col md:flex-row gap-6">
            <SectionCard
              title="Distribución de animales activos"
              action={
                <TextAction onClick={() => navigate('/animales?exclude_dead=true')}>
                  Ver detalles
                </TextAction>
              }
              className="w-full md:w-[30%] md:shrink-0 lg:w-[480px]"
              headerClassName="md:flex-col md:items-start md:gap-1 lg:flex-row lg:items-center"
            >
              <AnimalDonut
                data={donutData}
                total={animalesActivos || (metrics?.animals_active ?? 0)}
                colors={donutColors}
              />
            </SectionCard>

            <SectionCard
              title="Consumo de insumos"
              action={<TextAction onClick={() => navigate('/produccion')}>Ver detalles</TextAction>}
              className="flex-1 min-w-0"
            >
              <SuppliesBarChart />
            </SectionCard>
          </div>
        </div>

        {/* Widgets — 1 col mobile, 3 col desktop */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pb-8">
          {/* Próximas vacunas */}
          <SectionCard
            title="Próximas vacunas"
            action={
              <div className="flex items-center gap-2">
                {vaccinesExpired > 0 && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-xs text-xs font-semibold bg-destructive-100 text-destructive-900">
                    {vaccinesExpired} vencida{vaccinesExpired === 1 ? '' : 's'}
                  </span>
                )}
                {vaccinesDueSoon > 0 && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-xs text-xs font-semibold bg-info-100 text-info-foreground">
                    {vaccinesDueSoon} por vencer
                  </span>
                )}
                <TextAction onClick={() => navigate('/salud-animal')}>Ver detalles</TextAction>
              </div>
            }
          >
            <ul className="divide-y divide-border">
              {vacunas.length === 0 ? (
                <li>
                  <div className="flex flex-col items-center justify-center gap-3 px-6 py-8">
                    <Icon
                      name="calendar"
                      size={22}
                      strokeWidth={1.5}
                      className="text-muted-foreground/40"
                    />
                    <div className="flex flex-col gap-2.5 w-full max-w-50">
                      {[0, 1, 2].map((i) => (
                        <div
                          key={i}
                          className="flex items-center gap-3"
                          style={{ opacity: 1 - i * 0.18 }}
                        >
                          <div className="flex-1 flex flex-col gap-1">
                            <div className="h-2.5 rounded-full bg-border/60 w-3/4" />
                            <div className="h-2 rounded-full bg-border/40 w-1/2" />
                          </div>
                          <div className="w-10 h-5 rounded bg-border/50 shrink-0" />
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-center text-muted-foreground leading-relaxed max-w-45">
                      Próximas vacunas programadas para tus animales
                    </p>
                  </div>
                </li>
              ) : (
                vacunas.map((v, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 px-5 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{v.vacuna}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {v.animalNombre ? `${v.animalNombre} · ${v.animalCodigo}` : v.animalCodigo}
                      </p>
                    </div>
                    <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-xs text-xs font-medium bg-info-100 text-info-foreground">
                      {v.fecha}
                    </span>
                  </li>
                ))
              )}
            </ul>
          </SectionCard>

          {/* Stock bajo */}
          <SectionCard
            title="Stock bajo"
            action={
              <TextAction onClick={() => navigate('/insumos?filter=stock_bajo')}>
                Ver detalles
              </TextAction>
            }
          >
            <ul className="divide-y divide-border">
              {stockBajo.length === 0 ? (
                <li>
                  <div className="flex flex-col items-center justify-center gap-3 px-6 py-8">
                    <Icon
                      name="alert-triangle"
                      size={22}
                      strokeWidth={1.5}
                      className="text-muted-foreground/40"
                    />
                    <div className="flex flex-col gap-2 w-full max-w-50">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="flex items-center gap-2">
                          <div className="w-6 h-5 rounded-md bg-border/50 shrink-0" />
                          <div
                            className="flex-1 h-2.5 rounded-full bg-border/50"
                            style={{ opacity: 1 - i * 0.15 }}
                          />
                          <div
                            className="w-10 h-2.5 rounded-full bg-border/50 shrink-0"
                            style={{ opacity: 1 - i * 0.15 }}
                          />
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-center text-muted-foreground leading-relaxed max-w-50">
                      Insumos con inventario bajo que necesitan reorden
                    </p>
                  </div>
                </li>
              ) : (
                stockBajo.map((s, i) => (
                  <li key={i} className="flex items-center gap-3 px-5 py-2.5">
                    <div className="w-7 h-7 rounded-md flex items-center justify-center shrink-0 bg-warning-100">
                      <Icon
                        name="package"
                        size={13}
                        strokeWidth={2}
                        className="text-warning-foreground"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground truncate">{s.nombre}</p>
                      <p className="text-xs text-muted-foreground">
                        Mín: {s.minimo} {s.unidad}
                      </p>
                    </div>
                    <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-xs text-xs font-semibold tabular-nums bg-warning-100 text-warning-foreground">
                      {s.actual} {s.unidad}
                    </span>
                  </li>
                ))
              )}
            </ul>
          </SectionCard>

          {/* Actividad reciente */}
          <SectionCard
            title="Actividad reciente"
            action={<TextAction onClick={() => navigate('/actividad')}>Ver detalles</TextAction>}
          >
            <RecentActivity />
          </SectionCard>
        </div>
      </div>
    </AppLayout>
  )
}
