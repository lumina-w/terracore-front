import { useEffect, useMemo, useState, useCallback } from 'react'
import { PageSkeleton } from '@/components/ui/skeleton'
import { isNextDoseDueWithin } from '@/features/salud-animal/doseStatus'
import { useLiveQuery } from 'dexie-react-hooks'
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
import { Icon } from '@/components/ui/icon'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { KpiCard } from '@/components/molecules/kpi-card'
import { ListRow } from '@/components/molecules/list-row'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { PageHeader } from '@/components/molecules/page-header'
import { SectionCard } from '@/components/molecules/section-card'
import { AppLayout } from '@/components/layout/AppLayout'
import { fetchWithAuth } from '@/services/auth'
import { RecentActivity } from '@/components/dashboard/RecentActivity'
import { SuppliesBarChart } from '@/components/dashboard/SuppliesBarChart'
import { TextAction } from '@/components/ui/text-action'
import { useTour } from '@/hooks/useTour'
import { useTenantStatus } from '@/hooks/useTenantStatus'
import { useWeather } from '@/hooks/useWeather'
import { bogotaHour, greeting } from '@/lib/weather'
import { useActiveFacility } from '@/context/facility-context'
import { OnboardingGuide } from '@/components/shared/OnboardingGuide'
import type { DashboardMetrics } from '@/lib/localMetrics'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import { dashboardMetrics, isHerdAnimal, readSnapshot } from '@/lib/localMetrics'
import { todayInBogota } from '@/lib/dates'
import { useDataSynced } from '@/hooks/useDataSynced'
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
  '#1b4332',
  '#d97706',
  '#5c9a78',
  '#bfd9cb',
  '#285a44',
  '#f5b45a',
  '#8fbfa5',
  '#b36110',
  '#0891b2',
  '#7c3aed',
  '#6b7280',
]
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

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
  '#1b4332',
  '#d97706',
  '#5c9a78',
  '#0891b2',
  '#7c3aed',
  '#b36110',
  '#285a44',
  '#be185d',
  '#1d4ed8',
  '#8fbfa5',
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
    <div className="pointer-events-none min-w-[170px] rounded-lg bg-foreground px-3 pt-2 pb-2.5 shadow-lg">
      <div className="mb-1.5 text-xs font-semibold text-white">{month}</div>
      {items.map((p) => (
        <div key={p.name} className="mb-0.5 flex items-center gap-1.5">
          <span
            className="inline-block size-2 shrink-0 rounded-full"
            style={{ background: p.color }}
          />
          <span className="flex-1 text-2xs text-white/90">{capitalize(p.name)}</span>
          <span className="text-2xs font-semibold text-white">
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
    r = 74,
    r2 = 52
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
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-8">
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
    <div className="flex flex-1 flex-row items-center gap-6 px-6 pt-1 pb-6">
      <div className="w-[152px] shrink-0">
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
                  fontSize={24}
                  fontWeight="700"
                  fill="var(--color-foreground)"
                  fontFamily="var(--font-sans)"
                >
                  {hovered.value}
                </text>
                <text
                  x={cx}
                  y={cy + 14}
                  fontSize={11}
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
                  fontSize={26}
                  fontWeight="700"
                  fill="var(--color-foreground)"
                  fontFamily="var(--font-sans)"
                >
                  {total}
                </text>
                <text
                  x={cx}
                  y={cy + 14}
                  fontSize={11}
                  fill="var(--color-muted-foreground)"
                  fontFamily="var(--font-sans)"
                >
                  animales
                </text>
              </>
            )}
          </g>
        </svg>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {data.length === 0 ? (
          <span className="text-sm text-muted-foreground">Sin datos.</span>
        ) : (
          data.map((d, i) => (
            <div
              key={d.name}
              className="flex cursor-default items-center gap-2.5 text-sm text-foreground"
              style={{
                opacity: hoveredI !== null && hoveredI !== i ? 0.35 : 1,
                transition: 'opacity 180ms ease',
              }}
              onMouseEnter={() => setHoveredI(i)}
              onMouseLeave={() => setHoveredI(null)}
            >
              <span
                className="size-2.5 shrink-0 rounded-[3px]"
                style={{ background: colors[i % colors.length] }}
              />
              <span className="flex-1 min-w-0 truncate">{capitalize(d.name)}</span>
              <span className="font-semibold tabular-nums">{d.value}</span>
              <span className="w-[38px] text-right text-xs text-muted-foreground tabular-nums">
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
  const { facilityId, activeFacility, facilities } = useActiveFacility()
  const [tenantName, setTenantName] = useState<string>('')
  const [firstName, setFirstName] = useState<string>('')
  const [companyAddress, setCompanyAddress] = useState<string>('')
  // The weather of the facility on screen; on "all" the first one with an
  // address, then the company's own address.
  const weatherAddress =
    activeFacility?.address?.trim() ||
    facilities.find((f) => f.is_active && f.address?.trim())?.address.trim() ||
    companyAddress
  const weather = useWeather(weatherAddress)
  const [hoveredLine, setHoveredLine] = useState<string | null>(null)
  const { startTour } = useTour()
  const tenantStatus = useTenantStatus()
  const operationType = tenantStatus?.operation_type ?? null

  // Every figure comes from Dexie, the same data the modules show, so the panel
  // reflects what was done offline the moment it is saved and no request is
  // needed. The server's own aggregates are the same rules (`lib/localMetrics`
  // mirrors `dashboard/services.py`); the facility cut is `scopedToFacility`.
  const snapshot = useLiveQuery(() => readSnapshot(), [])
  const loading = snapshot === undefined

  const { metrics, animals, supplies, vaccines, batches } = useMemo(() => {
    if (!snapshot) {
      return {
        metrics: null as DashboardMetrics | null,
        animals: [] as Animal[],
        supplies: [] as Supply[],
        vaccines: [] as VaccineRecord[],
        batches: [] as ProductionBatch[],
      }
    }
    const today = todayInBogota()
    const animalFacility = new Map(snapshot.animals.map((a) => [a.id, a.facility ?? null]))
    return {
      metrics: dashboardMetrics(snapshot, facilityId, today) as DashboardMetrics,
      // Animals given de baja are out of the herd on screen.
      animals: scopedToFacility(
        snapshot.animals.filter((a) => a.exit_reason == null),
        facilityId,
      ) as unknown as Animal[],
      supplies: scopedToFacility(snapshot.supplies, facilityId) as unknown as Supply[],
      // A vaccine has no facility of its own: it follows its animal.
      vaccines: snapshot.vaccines
        .filter((v) => facilityId === null || animalFacility.get(v.animal) === facilityId)
        .map((v) => {
          // Next-dose rules (features/salud-animal/doseStatus.ts): only the date of
          // the next dose and whether it was applied, not the first dose's result.
          return {
            ...v,
            is_due_soon: isNextDoseDueWithin(
              {
                proxima: String(v.expires_at ?? ''),
                proximaAplicada: v.next_dose_applied === true,
              },
              30,
              today,
            ),
          }
        }) as unknown as VaccineRecord[],
      batches: scopedToFacility(snapshot.batches, facilityId) as unknown as ProductionBatch[],
    }
  }, [snapshot, facilityId])

  // The farm name and the forced password change come from the profile, which
  // the saved answers keep readable offline.
  const loadMe = useCallback(() => {
    fetchWithAuth('/api/v1/auth/users/me/')
      .then(async (meRes) => {
        if (!meRes.ok) return
        const meData = await meRes.json()
        setTenantName(meData.farm_name ?? '')
        setFirstName(
          String(meData.full_name ?? '')
            .trim()
            .split(/\s+/)[0] ?? '',
        )
        setCompanyAddress(String(meData.company_direction ?? '').trim())
        if (meData.must_change_password) navigate('/cambiar-clave')
      })
      .catch(() => {
        /* the name is cosmetic: the panel does not wait for it */
      })
  }, [navigate])

  useEffect(() => {
    loadMe()
  }, [loadMe, location.key])
  useDataSynced(loadMe)

  // The first tour waits for the tenant status as well as the data: before it
  // the menu shows every module, and the tour would walk the ones a ganadera
  // or agrícola tenant does not have.
  const statusKnown = tenantStatus !== null
  useEffect(() => {
    if (!loading && statusKnown) {
      const t = setTimeout(() => startTour(false, operationType), 600)
      return () => clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, statusKnown])

  if (loading)
    return (
      <AppLayout activeNav="dashboard">
        <PageSkeleton label="Cargando panel…" />
      </AppLayout>
    )
  const prodThisTotal = metrics ? sumRecord(metrics.production_this_month) : 0
  const prodLastTotal = metrics ? sumRecord(metrics.production_last_month) : 0
  const prodPct =
    prodLastTotal > 0 ? (((prodThisTotal - prodLastTotal) / prodLastTotal) * 100).toFixed(1) : null
  const animalById = Object.fromEntries(animals.map((a) => [a.id, a]))

  const CARD_ROUTES: Record<string, (() => void) | null> = {
    animales: () => navigate('/animales?exclude_dead=true'),
    produccion: () => navigate('/produccion?period=month'),
    insumos: () => navigate('/insumos'),
    alertas: () => navigate('/insumos?filter=critico'),
    vacunas: () => navigate('/salud-animal'),
  }

  // The herd: in the farm (not given de baja) and alive. The KPI and the donut
  // count the same animals, so their totals always match.
  const herd = animals.filter(isHerdAnimal)
  const animalesActivos = herd.length
  // Matches the backend's own critical-stock rule (back/dashboard/services.py:
  // `quantity__lt=F("min_quantity")`), strictly less than, not less-or-equal.
  const stockCritico = supplies.filter((s) => Number(s.quantity) < Number(s.min_quantity)).length

  // A backend total: the "Próximas vacunas" list only holds due-soon records, so an
  // expired vaccine never shows up there.
  const vaccinesExpired = metrics?.vaccines_expired ?? 0

  const kpiCards = [
    {
      key: 'animales',
      label: 'Animales activos',
      value: metrics ? String(animalesActivos) : '-',
      sub:
        metrics?.animals_this_month && metrics.animals_this_month > 0
          ? `+${metrics.animals_this_month} este mes`
          : 'con buena salud',
      icon: 'beef',
      tone: 'primary' as const,
      link: { label: 'Ver animales', icon: 'beef' },
    },
    {
      key: 'produccion',
      label: 'Producción mensual',
      value: prodThisTotal ? prodThisTotal.toLocaleString() : '0',
      sub: prodPct
        ? `${Number(prodPct) >= 0 ? '+' : ''}${prodPct}% vs mes anterior`
        : 'sin registros este mes',
      icon: 'trending-up',
      tone: 'success' as const,
      link: { label: 'Ver producción', icon: 'trending-up' },
    },
    {
      key: 'insumos',
      label: 'Insumos disponibles',
      value: String(supplies.length),
      sub: 'ítems en stock',
      icon: 'package',
      tone: 'info' as const,
      link: { label: 'Ver insumos', icon: 'package' },
    },
    {
      key: 'alertas',
      label: 'Alertas stock crítico',
      value: String(stockCritico || (metrics?.supplies_low_stock ?? '-')),
      sub: 'insumos requieren atención',
      icon: 'alert-triangle',
      tone: 'danger' as const,
      // The alerts are supplies under their minimum: the link goes to Insumos
      // and carries that module's icon, the triangle stays the card's own.
      link: { label: 'Ver alertas', icon: 'package' },
    },
    {
      key: 'vacunas',
      label: 'Vacunas vencidas',
      value: String(vaccinesExpired),
      sub: vaccinesExpired === 1 ? 'vacuna requiere refuerzo' : 'vacunas requieren refuerzo',
      icon: 'syringe',
      tone: 'danger' as const,
      link: { label: 'Ver vacunas', icon: 'stethoscope' },
    },
  ]

  const { data: lineData, productTypes: rawProductTypes } = buildLineData(batches)
  const productTypes = [...rawProductTypes].sort((a, b) => {
    const sumA = lineData.reduce((s, m) => s + ((m[a] as number) ?? 0), 0)
    const sumB = lineData.reduce((s, m) => s + ((m[b] as number) ?? 0), 0)
    return sumB - sumA
  })
  const donutData = buildDonutData(herd)
  const vacunas = vaccines
    .filter((v) => v.is_due_soon)
    .sort((a, b) => String(a.expires_at).localeCompare(String(b.expires_at)))
    .slice(0, 6)
    .map((v) => ({
      vacuna: v.vaccine_name,
      animalNombre: animalById[v.animal]?.name ?? '',
      animalCodigo: animalById[v.animal]?.code ?? v.animal,
      fecha: formatDateES(v.expires_at),
    }))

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
      <div className="flex flex-col gap-4 p-4 md:gap-6 md:p-6 lg:p-8">
        <PageHeader
          title={`Panel Central${tenantName ? ` de ${tenantName}` : ''}`}
          subtitle={
            <span className="flex flex-col gap-1.5">
              <span className="block" data-testid="welcome">
                {greeting(bogotaHour())}
                {firstName ? `, ${firstName}` : ''}. Bienvenid@ a TerraCore.
                {weather.sentence && <> {weather.sentence}</>}
                {weather.canAskLocation && (
                  <>
                    {' '}
                    <TextAction
                      onClick={weather.askDeviceLocation}
                      icon={<Icon name="map-pin" size={14} />}
                      className="align-baseline"
                    >
                      Ver el clima de mi ubicación
                    </TextAction>
                  </>
                )}
              </span>
              <span className="flex items-center gap-1.5 text-sm" data-testid="today">
                <Icon name="calendar" size={14} />
                {capitalize(
                  new Date().toLocaleDateString('es-CO', {
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  }),
                )}
              </span>
            </span>
          }
          actions={<ScopeBadge />}
        />

        <OnboardingGuide />

        {vaccinesExpired > 0 && (
          <button
            type="button"
            onClick={() => navigate('/salud-animal')}
            className="flex cursor-pointer items-center gap-3 rounded-xl border border-destructive-300 bg-destructive-100 px-3.5 py-3 text-left text-destructive-900 md:hidden"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-white">
              <Icon name="syringe" size={18} />
            </span>
            <span className="flex flex-1 flex-col gap-0.5">
              <span className="text-md font-semibold">Vacunas vencidas ({vaccinesExpired})</span>
              <span className="text-xs">Revisa los registros en Salud Animal</span>
            </span>
            <Icon name="chevron-right" size={16} />
          </button>
        )}

        {/* KPI cards: 2 col mobile and tablet, 5 desktop. The fifth one spans the row
            below lg, and on mobile the expired-vaccines banner above stands in for it. */}
        <div className="grid grid-cols-2 gap-2.5 md:gap-4 lg:grid-cols-5">
          {kpiCards.map((kpi) => {
            const prodEntries =
              kpi.key === 'produccion' && metrics
                ? Object.entries(metrics.production_this_month).filter(([, v]) => v > 0)
                : []
            return (
              <div
                key={kpi.key}
                data-tour={`kpi-${kpi.key}`}
                className={cn(
                  'group relative flex',
                  kpi.key === 'vacunas' && 'max-md:hidden md:max-lg:col-span-2',
                )}
              >
                <KpiCard
                  label={kpi.label}
                  value={kpi.value}
                  sub={kpi.sub}
                  icon={<Icon name={kpi.icon} size={20} />}
                  tone={kpi.tone}
                  action={
                    CARD_ROUTES[kpi.key] ? (
                      <TextAction
                        onClick={CARD_ROUTES[kpi.key] as () => void}
                        icon={<Icon name={kpi.link.icon} size={14} />}
                        className="max-md:text-xs"
                      >
                        {kpi.link.label}
                      </TextAction>
                    ) : undefined
                  }
                  className="w-full max-md:gap-3.5 max-md:p-3.5"
                />
                {prodEntries.length > 0 && (
                  <div className="pointer-events-none absolute top-0 left-full z-20 ml-3 w-52 max-md:hidden rounded-lg bg-foreground px-3 pt-2 pb-2.5 opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100">
                    <p className="mb-1.5 text-2xs font-semibold tracking-[0.06em] text-white/55 uppercase">
                      Desglose del mes
                    </p>
                    {prodEntries.map(([type, val]) => (
                      <div key={type} className="mb-0.5 flex items-center justify-between gap-3">
                        <span className="text-2xs text-white/85">{capitalize(type)}</span>
                        <span className="text-2xs font-semibold text-white tabular-nums">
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

        {/* Charts: production + species donut */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <SectionCard
            title="Producción últimos 6 meses"
            subtitle="Volumen registrado por producto."
            divided={false}
            action={
              <TextAction
                onClick={() => navigate('/produccion?period=6m')}
                icon={<Icon name="trending-up" size={14} />}
              >
                Ver producción
              </TextAction>
            }
          >
            {productTypes.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-8">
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
              <div className="px-4 pt-2 pb-4 md:px-6" style={{ height: 280 }}>
                <ResponsiveContainer width="100%" height={248}>
                  <LineChart data={lineData} margin={{ top: 16, right: 48, left: 12, bottom: 0 }}>
                    <CartesianGrid stroke="var(--color-muted)" vertical={false} />
                    <XAxis
                      dataKey="mes"
                      tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }}
                      axisLine={false}
                      tickLine={false}
                      padding={{ left: 40, right: 40 }}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)' }}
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
                                  className="size-2.5 shrink-0 rounded-[3px]"
                                  style={{ backgroundColor: entry.color }}
                                />
                                <span className="text-xs text-muted-foreground">
                                  {capitalize(entry.value ?? '')}
                                </span>
                              </div>
                            )
                          })}
                          {hoveredLine && (
                            <ClearFiltersButton size="sm" onClick={() => setHoveredLine(null)} />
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

          <SectionCard
            title="Distribución de animales activos"
            divided={false}
            action={
              <TextAction
                onClick={() => navigate('/animales')}
                icon={<Icon name="beef" size={14} />}
              >
                Ver animales
              </TextAction>
            }
          >
            <AnimalDonut data={donutData} total={animalesActivos} colors={donutColors} />
          </SectionCard>
        </div>

        <SectionCard
          title="Consumo de insumos"
          divided={false}
          action={
            <TextAction
              onClick={() => navigate('/insumos')}
              icon={<Icon name="package" size={14} />}
            >
              Ver insumos
            </TextAction>
          }
        >
          <SuppliesBarChart />
        </SectionCard>

        {/* Lists: 1 col mobile, 3 col desktop */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <SectionCard
            title="Próximas vacunas"
            action={
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                <TextAction
                  onClick={() => navigate('/salud-animal')}
                  icon={<Icon name="stethoscope" size={14} />}
                >
                  Ver vacunas
                </TextAction>
              </div>
            }
          >
            {vacunas.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-8">
                <Icon
                  name="calendar"
                  size={22}
                  strokeWidth={1.5}
                  className="text-muted-foreground/40"
                />
                <p className="max-w-45 text-center text-xs leading-relaxed text-muted-foreground">
                  Próximas vacunas programadas para tus animales
                </p>
              </div>
            ) : (
              vacunas.map((v, i) => (
                <ListRow
                  key={i}
                  icon={<Icon name="syringe" size={16} />}
                  title={v.vacuna}
                  meta={v.animalNombre ? `${v.animalNombre} · ${v.animalCodigo}` : v.animalCodigo}
                  trailing={
                    <Badge tone="info" dot={false}>
                      {v.fecha}
                    </Badge>
                  }
                  onClick={() => navigate('/salud-animal')}
                />
              ))
            )}
          </SectionCard>

          <SectionCard
            title="Stock bajo"
            action={
              <TextAction
                onClick={() => navigate('/insumos?filter=stock_bajo')}
                icon={<Icon name="package" size={14} />}
              >
                Ver insumos
              </TextAction>
            }
          >
            {stockBajo.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-8">
                <Icon
                  name="alert-triangle"
                  size={22}
                  strokeWidth={1.5}
                  className="text-muted-foreground/40"
                />
                <p className="max-w-50 text-center text-xs leading-relaxed text-muted-foreground">
                  Insumos con inventario bajo que necesitan reorden
                </p>
              </div>
            ) : (
              stockBajo.map((s, i) => (
                <ListRow
                  key={i}
                  icon={<Icon name="package" size={16} />}
                  iconTone="warning"
                  title={s.nombre}
                  meta={`Mín: ${s.minimo} ${s.unidad}`}
                  trailing={
                    <span className="text-sm font-bold text-warning-foreground tabular-nums">
                      {s.actual} {s.unidad}
                    </span>
                  }
                />
              ))
            )}
          </SectionCard>

          <SectionCard
            title="Actividad reciente"
            action={
              <TextAction
                onClick={() => navigate('/actividad')}
                icon={<Icon name="history" size={14} />}
              >
                Ver historial
              </TextAction>
            }
          >
            <RecentActivity />
          </SectionCard>
        </div>
      </div>
    </AppLayout>
  )
}
