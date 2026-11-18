import { useEffect, useMemo, useState, useCallback } from 'react'
import { PageSkeleton } from '@/components/ui/skeleton'
import { isNextDoseDueWithin, isNextDoseExpired } from '@/features/salud-animal/doseStatus'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useLocation } from 'react-router-dom'
import { Icon } from '@/components/ui/icon'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { KpiCard } from '@/components/molecules/kpi-card'
import type { KpiStatus } from '@/components/molecules/kpiStatus'
import { kpiSub } from './kpiSub'
import { fmtVariation, resultVariation } from './financeKpi'
import {
  ANIMAL_TYPES,
  ANIMAL_TYPE_LABEL,
  animalTypeItem,
  cropTypeItem,
  productionTypeItem,
  supplyTypeItem,
} from '@/components/molecules/type-items'
import { EXPENSE_CATEGORIES } from '@/components/dashboard/financeCategories'
import { cropTypeLabel } from '@/components/dashboard/cropBreakdown'
import { formatDateES } from './formatDateES'
import { lowStockRows, type LowStockSupply } from './lowStockRows'
import {
  productionKpiBreakdown,
  productionKpiFigure,
  productionKpiProducts,
  productionMonthTotal,
} from './productionUnitsKpi'
import { ListRow } from '@/components/molecules/list-row'
import { PageHeader } from '@/components/molecules/page-header'
import { SectionCard } from '@/components/molecules/section-card'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { AppLayout } from '@/components/layout/AppLayout'
import { fetchWithAuth } from '@/services/auth'
import { RecentActivity } from '@/components/dashboard/RecentActivity'
import { SupplyDetailModal } from '@/components/supplies/SupplyDetailModal'
import { AnimalDetailModal } from '@/components/animals/AnimalDetailModal'
import { fromBackend as supplyFromRow } from '@/features/insumos/insumosService'
import { fromBackend as animalFromRow } from '@/features/animales/animalesService'
import type { BackendSupply } from '@/features/insumos/types'
import type { BackendAnimal } from '@/features/animales/types'
import { SuppliesBarChart } from '@/components/dashboard/SuppliesBarChart'
import { ProductionLineChart } from '@/components/dashboard/ProductionLineChart'
import type { OriginAnimal, OriginCrop } from '@/components/dashboard/productionOriginFilter'
import { AnimalDonut } from '@/components/dashboard/AnimalDonut'
import type { AnimalGrouping } from '@/components/dashboard/animalBreakdown'
import type { ProductionPeriod } from '@/components/dashboard/productionSeries'
import type { FinancePeriod } from '@/components/dashboard/FinanceBarChart'
import type { ConsumptionPeriod } from '@/components/dashboard/supplyConsumption'
import { EmptyState } from '@/components/molecules/empty-state'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { capitalize } from '@/lib/chartColors'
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
import { useLeaveTo, useReopen } from '@/hooks/useReturnTo'
import { withSearch } from '@/hooks/useInitialSearch'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useRole } from '@/hooks/useRole'
import { useUsuarios } from '@/hooks/useUsuarios'
import { useFinanceSummary } from '@/hooks/useFinance'
import { knownLevel } from '@/features/finance/localFinance'
import { periodRange } from '@/features/finance/summaryPeriod'
import { fmtMoney } from '@/features/finance/format'
import {
  KpiCardSkeleton,
  KpiDistribution,
  KpiEmpty,
  KpiRowList,
} from '@/components/molecules/kpi-card'
import { CropDonut } from '@/components/dashboard/CropDonut'
import { FinanceChartCard } from '@/components/dashboard/FinanceChartCard'
import type { CropGrouping } from '@/components/dashboard/cropBreakdown'
import { activeArea, fmtHa, isCropClosed, type Crop } from '@/features/cultivos/types'
import { ChartSkeleton } from '@/components/ui/skeleton'

interface Animal {
  id: string
  code: string
  name: string
  type: string
  health_status: string
}
interface Supply extends LowStockSupply {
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
  quantity: number | string
  unit?: string | null
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const CROP_GROUPING_TITLE: Record<CropGrouping, string> = {
  tipo: 'tipo',
  area: 'área',
  ciclo: 'ciclo',
}

/** The roles of the team, in the order of the Usuarios page, with their chip colours. */
const USER_ROLES = [
  {
    rol: 'Administrador',
    label: 'Administradores',
    icon: 'shield-check',
    chip: 'bg-info-100 text-info-foreground',
    bar: 'bg-info',
  },
  {
    rol: 'Operario',
    label: 'Operarios',
    icon: 'wrench',
    chip: 'bg-success-100 text-success-foreground',
    bar: 'bg-success',
  },
  {
    rol: 'Colaborador',
    label: 'Colaboradores',
    icon: 'eye',
    chip: 'bg-muted text-muted-foreground',
    bar: 'bg-muted-foreground',
  },
] as const

// ── Page ──────────────────────────────────────────────────────────────────────

export function DashboardPage() {
  const navigate = useNavigate()
  // Lifted from the charts so each card title says what its chips show.
  const [prodPeriod, setProdPeriod] = useState<ProductionPeriod>('6')
  const [herdGrouping, setHerdGrouping] = useState<AnimalGrouping>('tipo')
  const [supplyPeriod, setSupplyPeriod] = useState<ConsumptionPeriod>('30')
  const [cropGrouping, setCropGrouping] = useState<CropGrouping>('tipo')
  const [financePeriod, setFinancePeriod] = useState<FinancePeriod>('6')
  // The summary toggle also folds Sedes and Usuarios, which sit beside the charts.
  const [kpiOpen, setKpiOpen] = useState(false)
  // What the tenant produces decides which of Animales and Cultivos the panel shows.
  const access = useModuleAccess()
  const { isAdmin } = useRole()
  const { usuarios, loading: usersLoading } = useUsuarios()
  // The finance KPI is the last closed month, the "Mes anterior" of the Resumen of Finanzas.
  const lastMonthRange = periodRange('last_month', todayInBogota(), { from: '', to: '' })
  const { summary: lastMonth, loading: lastMonthLoading } = useFinanceSummary(
    lastMonthRange ?? undefined,
  )
  // Without a range the summary is the month in course, as in the Resumen.
  const { summary: thisMonth, loading: thisMonthLoading } = useFinanceSummary()
  const location = useLocation()
  const { facilityId, activeFacility, facilities, loading: facilitiesLoading } = useActiveFacility()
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
  const { startTour } = useTour()
  const [onboardingReady, setOnboardingReady] = useState(false)
  const tenantStatus = useTenantStatus()
  const operationType = tenantStatus?.operation_type ?? null

  // Every figure comes from Dexie, the same data the modules show, so the panel
  // reflects what was done offline the moment it is saved and no request is
  // needed. The server's own aggregates are the same rules (`lib/localMetrics`
  // mirrors `dashboard/services.py`); the facility cut is `scopedToFacility`.
  const snapshot = useLiveQuery(() => readSnapshot(), [])
  const loading = snapshot === undefined
  // Back from Salud animal or Insumos ("Ir a ..."), the record's info is open again.
  const reopen = useReopen<{ animalId?: string; supplyId?: string }>()
  const [detailSupplyId, setDetailSupplyId] = useState<string | null>(
    () => reopen?.supplyId ?? null,
  )
  const [detailAnimalId, setDetailAnimalId] = useState<string | null>(reopen?.animalId ?? null)
  const [activityHasData, setActivityHasData] = useState(false)
  const leaveTo = useLeaveTo()

  const { metrics, animals, supplies, vaccines, batches, crops } = useMemo(() => {
    if (!snapshot) {
      return {
        metrics: null as DashboardMetrics | null,
        animals: [] as Animal[],
        supplies: [] as Supply[],
        vaccines: [] as VaccineRecord[],
        batches: [] as ProductionBatch[],
        crops: [] as Crop[],
      }
    }
    const today = todayInBogota()
    const animalFacility = new Map(snapshot.animals.map((a) => [a.id, a.facility ?? null]))
    // Same rule as `dashboardMetrics`: only animals still in the herd have a next dose.
    const herdIds = new Set(snapshot.animals.filter(isHerdAnimal).map((a) => a.id))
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
        .filter(
          (v) =>
            herdIds.has(v.animal) &&
            (facilityId === null || animalFacility.get(v.animal) === facilityId),
        )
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
      // A voided batch produced nothing: it is out of every production figure.
      batches: scopedToFacility(
        snapshot.batches.filter((b) => !b.voided_at),
        facilityId,
      ) as unknown as ProductionBatch[],
      crops: scopedToFacility(snapshot.crops ?? [], facilityId) as unknown as Crop[],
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

  // The first tour waits for the tenant status, the data, and the mandatory
  // onboarding steps: before the status, the menu shows every module; before the
  // 2 required steps, the blocking onboarding modal is open.
  const statusKnown = tenantStatus !== null
  useEffect(() => {
    if (!loading && statusKnown && onboardingReady) {
      const t = setTimeout(() => startTour(false, operationType), 600)
      return () => clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, statusKnown, onboardingReady])

  if (loading)
    return (
      <AppLayout activeNav="dashboard">
        <PageSkeleton label="Cargando panel…" />
      </AppLayout>
    )
  const animalById = Object.fromEntries(animals.map((a) => [a.id, a]))

  const CARD_ROUTES: Record<string, () => void> = {
    animales: () => navigate('/animales?exclude_dead=true'),
    produccion: () => navigate('/produccion?period=month'),
    insumos: () => navigate('/insumos'),
    alertas: () => navigate('/insumos?filter=critico'),
    vacunas: () => navigate('/salud-animal'),
    cultivos: () => navigate('/cultivos'),
    finanzas: () => navigate('/finanzas'),
    variacion: () => navigate('/finanzas?tab=resumen&focus=variacion'),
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

  const alertasCount = stockCritico || (metrics?.supplies_low_stock ?? 0)
  const thisMonthKey = todayInBogota().slice(0, 7)
  const batchesThisMonth = batches.filter((b) => String(b.date).slice(0, 7) === thisMonthKey).length
  const prodFigure = productionKpiFigure(batches, todayInBogota())
  const prodBreakdown = productionKpiBreakdown(batches, todayInBogota())
  const prodUnitsNote = prodFigure.mixedUnits
    ? `Suma de unidades distintas (${prodFigure.mixedUnits.join(', ')}): revisa el desglose del mes`
    : null

  // Cycles in course: a closed crop keeps its row but is no longer planted.
  const openCrops = crops.filter((c) => !isCropClosed(c))
  const cropHectares = openCrops.reduce((t, c) => t + activeArea(c), 0)
  const resultNow = thisMonth?.utilidad_estimada ?? null
  const resultPct = resultVariation(resultNow, lastMonth?.utilidad_estimada ?? null)
  const monthExpenses = (m: NonNullable<typeof thisMonth>) => m.gastos?.total ?? m.gastos_salud_mes

  // The body of each card: the bar, chips, rows and note of the shared summary
  // cards, with their own empty states. `open` is the summary toggle: the figure
  // and its line stay, the detail folds.
  const lastMonthName = new Date(
    `${lastMonthRange?.start ?? todayInBogota()}T12:00:00Z`,
  ).toLocaleDateString('es-CO', { month: 'long', timeZone: 'UTC' })
  // A month's result as a part of the bar: its size, coloured by gain or loss.
  const periodChip = (key: string, label: string, result: number, bar: string) => ({
    key,
    label,
    count: fmtMoney(result),
    value: Math.abs(result),
    icon: <Icon name="calendar-days" size={15} />,
    chipClass: 'bg-muted text-foreground',
    barClass: result < 0 ? 'bg-destructive' : bar,
  })
  const expiredBoosters = vaccines.filter((v) =>
    isNextDoseExpired(
      {
        proxima: String(v.expires_at ?? '').slice(0, 10),
        proximaAplicada: (v as { next_dose_applied?: boolean }).next_dose_applied === true,
      },
      todayInBogota(),
    ),
  )
  const expiredAnimals = new Set(expiredBoosters.map((v) => v.animal)).size
  const criticalSupplies = supplies.filter((s) => Number(s.quantity) < Number(s.min_quantity))
  const typeOf = (animalId: string) =>
    String((animalById[animalId] as { type?: string } | undefined)?.type ?? 'otro')
  const group = <T,>(rows: T[], key: (r: T) => string) =>
    rows.reduce<Record<string, T[]>>((acc, r) => {
      ;(acc[key(r)] ??= []).push(r)
      return acc
    }, {})
  const herdByType = group(herd as Array<{ type?: string; sex?: string | null }>, (a) =>
    String(a.type ?? 'otro'),
  )
  const sexCount = (rows: Array<{ sex?: string | null }>, sex: string) =>
    rows.filter((a) => a.sex === sex).length
  const herdRows = herd as Array<{ sex?: string | null }>
  const boostersByType = group(expiredBoosters, (v) => typeOf(v.animal))
  const cropsByType = group(openCrops, (c) => c.type)
  const supplyRows = supplies.map((s) => supplyFromRow(s as unknown as BackendSupply))
  const suppliesByType = group(supplyRows, (s) => s.categoria ?? 'Otro')
  const criticalIds = new Set(criticalSupplies.map((s) => s.id))
  const criticalByType = group(
    supplies.filter((s) => criticalIds.has(s.id)),
    (s) => supplyFromRow(s as unknown as BackendSupply).categoria ?? 'Otro',
  )
  const byCount = <T,>(m: Record<string, T[]>) =>
    Object.entries(m).sort((a, b) => b[1].length - a[1].length)
  const prodProducts = productionKpiProducts(batches, todayInBogota())
  const oneUnit = !prodFigure.mixedUnits
  const topExpenses = (m: NonNullable<typeof thisMonth>) =>
    EXPENSE_CATEGORIES.filter((c) => c.key !== 'total' && (m.gastos?.[c.key] ?? 0) > 0)
      .sort((a, b) => (m.gastos?.[b.key] ?? 0) - (m.gastos?.[a.key] ?? 0))
      .slice(0, 3)
      .map((c) => ({ label: c.label, value: fmtMoney(m.gastos?.[c.key] ?? 0) }))
  const margin =
    thisMonth && thisMonth.ingresos_mes > 0
      ? Math.round((thisMonth.utilidad_estimada / thisMonth.ingresos_mes) * 100)
      : null
  const resultDiff =
    thisMonth && lastMonth ? thisMonth.utilidad_estimada - lastMonth.utilidad_estimada : null

  const kpiBody = (open: boolean): Record<string, React.ReactNode> => ({
    finanzas: (
      <KpiDistribution
        open={open}
        label="Ingresos y gastos del mes"
        empty={<KpiEmpty>Sin movimientos este mes</KpiEmpty>}
        note="La misma cifra de «Este mes» en el Resumen de Finanzas."
        items={
          thisMonth
            ? [
                {
                  key: 'ingresos',
                  label: 'Ingresos',
                  count: fmtMoney(thisMonth.ingresos_mes),
                  value: thisMonth.ingresos_mes,
                  icon: <Icon name="arrow-down-left" size={15} />,
                  chipClass: 'bg-success-100 text-success-foreground',
                  barClass: 'bg-success',
                },
                {
                  key: 'gastos',
                  label: 'Gastos',
                  count: fmtMoney(monthExpenses(thisMonth)),
                  value: monthExpenses(thisMonth),
                  icon: <Icon name="arrow-up-right" size={15} />,
                  chipClass: 'bg-destructive-100 text-destructive-900',
                  barClass: 'bg-destructive',
                  tooltip:
                    topExpenses(thisMonth).length > 0 ? (
                      <ChartTooltip title="Gastos más altos" rows={topExpenses(thisMonth)} />
                    ) : undefined,
                },
              ]
            : []
        }
      />
    ),
    variacion: (
      <KpiDistribution
        open={open}
        label="Resultado de este mes y del anterior"
        empty={<KpiEmpty>Sin datos del mes anterior</KpiEmpty>}
        note="Compara con el resultado del mes anterior completo."
        items={
          thisMonth && lastMonth
            ? [
                periodChip('este-mes', 'Este mes', thisMonth.utilidad_estimada, 'bg-success'),
                periodChip('mes-anterior', 'Mes ant.', lastMonth.utilidad_estimada, 'bg-info'),
              ]
            : []
        }
      />
    ),
    produccion: (
      <KpiDistribution
        open={open}
        label={oneUnit ? 'Productos de este mes' : 'Lotes de este mes por producto'}
        empty={<KpiEmpty>Sin producción este mes</KpiEmpty>}
        note={prodUnitsNote ?? 'Lotes de este mes; los anulados no cuentan.'}
        items={prodProducts.map((p) =>
          productionTypeItem(
            p.type,
            p.label,
            p.value,
            // Quantities in different units do not add up: the bar splits the batches then.
            oneUnit ? p.total : p.lots,
            <ChartTooltip
              title={p.label}
              rows={[
                { label: 'Cantidad', value: p.value },
                { label: 'Lotes', value: String(p.lots) },
              ]}
            />,
          ),
        )}
      />
    ),
    alertas: (
      <KpiDistribution
        open={open}
        label="Stock crítico por tipo"
        empty={<KpiEmpty>Ningún insumo bajo su mínimo</KpiEmpty>}
        note="Existencias por debajo del mínimo de cada insumo."
        items={byCount(criticalByType).map(([t, rows]) => ({
          ...supplyTypeItem(t, rows.length, rows.length),
          tooltip: (
            <ChartTooltip
              title={`Stock crítico: ${t}`}
              rows={rows.slice(0, 6).map((s) => ({
                label: s.name,
                value: `${Number(s.quantity)} / ${Number(s.min_quantity)} ${s.unit}`,
              }))}
            />
          ),
        }))}
      />
    ),
    vacunas: (
      <KpiDistribution
        open={open}
        label="Refuerzos vencidos por tipo"
        empty={<KpiEmpty>Ningún refuerzo vencido</KpiEmpty>}
        note="Refuerzos con fecha pasada que no se aplicaron."
        items={ANIMAL_TYPES.map((t) =>
          animalTypeItem(
            t,
            boostersByType[t]?.length ?? 0,
            undefined,
            (boostersByType[t]?.length ?? 0) > 0 ? (
              <ChartTooltip
                title={`Refuerzos vencidos ${ANIMAL_TYPE_LABEL[t]}`}
                rows={boostersByType[t].slice(0, 6).map((v) => ({
                  label: v.vaccine_name,
                  value: animalById[v.animal]?.code ?? '',
                }))}
              />
            ) : undefined,
          ),
        )}
      />
    ),
    animales: (
      <KpiDistribution
        open={open}
        label="Animales activos por tipo"
        empty={<KpiEmpty>Sin animales activos</KpiEmpty>}
        note="No cuenta los fallecidos ni los dados de baja."
        items={ANIMAL_TYPES.map((t) =>
          animalTypeItem(
            t,
            herdByType[t]?.length ?? 0,
            undefined,
            (herdByType[t]?.length ?? 0) > 0 ? (
              <ChartTooltip
                title={ANIMAL_TYPE_LABEL[t]}
                rows={[
                  { label: 'Hembras', value: String(sexCount(herdByType[t], 'hembra')) },
                  { label: 'Machos', value: String(sexCount(herdByType[t], 'macho')) },
                ]}
              />
            ) : undefined,
          ),
        )}
      />
    ),
    cultivos: (
      <KpiDistribution
        open={open}
        label="Cultivos en curso por tipo"
        empty={<KpiEmpty>Ningún ciclo en curso</KpiEmpty>}
        note="Solo los ciclos abiertos; un ciclo cerrado sale del conteo."
        items={byCount(cropsByType).map(([t, rows]) =>
          cropTypeItem(
            t,
            rows.length,
            rows.length,
            <ChartTooltip
              title={cropTypeLabel(t)}
              rows={[
                { label: 'Ciclos en curso', value: String(rows.length) },
                {
                  label: 'Hectáreas',
                  value: `${fmtHa(rows.reduce((h, c) => h + activeArea(c), 0))} ha`,
                },
              ]}
            />,
          ),
        )}
      />
    ),
    insumos: (
      <KpiDistribution
        open={open}
        label="Insumos por tipo"
        empty={<KpiEmpty>Sin insumos registrados</KpiEmpty>}
        note="Todos los insumos registrados, con o sin existencias."
        items={byCount(suppliesByType).map(([t, rows]) =>
          supplyTypeItem(t, rows.length, rows.length),
        )}
      />
    ),
  })

  const allKpiCards = [
    {
      key: 'animales',
      show: access.animals,
      label: 'Animales activos',
      value: metrics ? String(animalesActivos) : '-',
      ...kpiSub(
        metrics ? animalesActivos : -1,
        'Sin animales registrados',
        `activo · ${plural(sexCount(herdRows, 'hembra'), 'hembra', 'hembras')}, ${plural(sexCount(herdRows, 'macho'), 'macho', 'machos')}`,
        `activos · ${plural(sexCount(herdRows, 'hembra'), 'hembra', 'hembras')}, ${plural(sexCount(herdRows, 'macho'), 'macho', 'machos')}`,
      ),
      icon: 'beef',
      tone: 'primary' as const,
      link: { label: 'Ver animales', icon: 'beef' },
    },
    {
      key: 'insumos',
      label: 'Insumos registrados',
      value: String(supplies.length),
      ...kpiSub(
        supplies.length,
        'Sin insumos registrados',
        `registrado · ${plural(Object.keys(suppliesByType).length, 'tipo', 'tipos')}`,
        `registrados · ${plural(Object.keys(suppliesByType).length, 'tipo', 'tipos')}`,
      ),
      icon: 'package',
      tone: 'info' as const,
      link: { label: 'Ver insumos', icon: 'package' },
    },
    {
      key: 'produccion',
      label: 'Producción del mes',
      value: prodFigure.value,
      ...kpiSub(
        batchesThisMonth,
        'Sin producción registrada',
        `en 1 lote · ${plural(prodProducts.length, 'producto', 'productos')}`,
        `en ${batchesThisMonth} lotes · ${plural(prodProducts.length, 'producto', 'productos')}`,
        batches.length,
      ),
      icon: 'trending-up',
      // Against the month before: above green, below red, the same white.
      status: {
        kind: 'compare',
        value: productionMonthTotal(batches, todayInBogota(), 0),
        reference: productionMonthTotal(batches, todayInBogota(), 1),
      } satisfies KpiStatus,
      link: { label: 'Ver producción', icon: 'trending-up' },
    },
    {
      key: 'alertas',
      label: 'Stock crítico',
      value: String(alertasCount),
      ...kpiSub(
        alertasCount,
        'Sin insumos registrados',
        `bajo su mínimo · de ${plural(supplies.length, 'insumo', 'insumos')}`,
        `bajo su mínimo · de ${plural(supplies.length, 'insumo', 'insumos')}`,
        supplies.length,
      ),
      icon: 'alert-triangle',
      status: { kind: 'alert', count: alertasCount } satisfies KpiStatus,
      // The alerts are supplies under their minimum: the link goes to Insumos
      // and carries that module's icon, the triangle stays the card's own.
      link: { label: 'Ver alertas', icon: 'package' },
    },
    {
      key: 'vacunas',
      show: access.animals,
      label: 'Refuerzos vencidos',
      value: String(vaccinesExpired),
      ...kpiSub(
        vaccinesExpired,
        'Sin vacunas registradas',
        `vencido · en ${plural(expiredAnimals, 'animal', 'animales')}`,
        `vencidos · en ${plural(expiredAnimals, 'animal', 'animales')}`,
        vaccines.length,
      ),
      icon: 'syringe',
      status: { kind: 'alert', count: vaccinesExpired } satisfies KpiStatus,
      link: { label: 'Ver vacunas', icon: 'stethoscope' },
    },
    {
      key: 'cultivos',
      show: access.crops,
      label: 'Cultivos en curso',
      value: String(openCrops.length),
      ...kpiSub(
        openCrops.length,
        'Sin cultivos registrados',
        `en curso · ${fmtHa(cropHectares)} ha`,
        `en curso · ${fmtHa(cropHectares)} ha`,
        crops.length,
      ),
      icon: 'sprout',
      tone: 'success' as const,
      link: { label: 'Ver cultivos', icon: 'sprout' },
    },
    {
      key: 'finanzas',
      label: 'Resultado del mes',
      value: thisMonth ? fmtMoney(thisMonth.utilidad_estimada) : fmtMoney(0),
      ...kpiSub(
        thisMonth ? 1 : 0,
        'Sin datos de finanzas',
        margin == null ? 'este mes' : `este mes · margen ${margin}%`,
      ),
      icon: 'dollar-sign',
      status: { kind: 'sign', value: resultNow } satisfies KpiStatus,
      link: { label: 'Ver finanzas', icon: 'dollar-sign' },
    },
    {
      key: 'variacion',
      label: 'Variación vs. mes anterior',
      value: fmtVariation(resultPct),
      ...kpiSub(
        resultDiff == null ? 0 : 1,
        'Sin datos de finanzas',
        resultDiff == null
          ? ''
          : `frente a ${lastMonthName} · ${resultDiff > 0 ? '+' : ''}${fmtMoney(resultDiff)}`,
      ),
      icon: 'dollar-sign',
      status: { kind: 'sign', value: resultPct } satisfies KpiStatus,
      link: { label: 'Ver finanzas', icon: 'dollar-sign' },
    },
  ]
  // Most important first: the money and what needs attention today, then what
  // was produced and the size of the farm. The red cards (critical stock, expired
  // boosters and a month at a loss) always sit together in the first row.
  const KPI_ORDER =
    resultNow != null && resultNow < 0
      ? ['finanzas', 'alertas', 'vacunas', 'variacion']
      : ['finanzas', 'variacion', 'alertas', 'vacunas']
  KPI_ORDER.push('produccion', 'animales', 'cultivos', 'insumos')
  const kpiCards = allKpiCards
    .filter((k) => !('show' in k) || k.show)
    .sort((a, b) => KPI_ORDER.indexOf(a.key) - KPI_ORDER.indexOf(b.key))
  // Rows of four (three when there are six), from the shared summary row.
  // An odd count stretches the last card across the free columns: on two columns
  // (below xl) and, with seven, on the second row of four.
  const lastKpiSpan = cn(
    kpiCards.length % 2 === 1 && 'max-xl:col-span-2',
    kpiCards.length === 7 && 'xl:col-span-2',
  )

  const vacunas = vaccines
    .filter((v) => v.is_due_soon)
    .sort((a, b) => String(a.expires_at).localeCompare(String(b.expires_at)))
    .slice(0, 5)
    .map((v) => ({
      vacuna: v.vaccine_name,
      animalId: v.animal,
      animalNombre: animalById[v.animal]?.name ?? '',
      animalCodigo: animalById[v.animal]?.code ?? v.animal,
      fecha: formatDateES(v.expires_at),
    }))

  // The detail modals of Insumos and Animales, fed from the same Dexie rows as the lists.
  const supplyRow = detailSupplyId
    ? snapshot?.supplies.find((r) => r.id === detailSupplyId)
    : undefined
  const animalRow = detailAnimalId
    ? snapshot?.animals.find((r) => r.id === detailAnimalId)
    : undefined
  const detailSupply = supplyRow ? supplyFromRow(supplyRow as unknown as BackendSupply) : null
  const detailAnimal = animalRow ? animalFromRow(animalRow as unknown as BackendAnimal) : null

  const stockBajo = lowStockRows(supplies)

  const animalCard = (
    <SectionCard
      title={`Animales activos por ${herdGrouping}`}
      subtitle={
        herdGrouping === 'tipo'
          ? 'Cuántos animales de cada tipo hay en la finca.'
          : herdGrouping === 'sexo'
            ? 'Cuántos machos y hembras hay en la finca.'
            : 'Cuántos animales hay en cada estado de salud.'
      }
      action={
        <TextAction onClick={() => navigate('/animales')} icon={<Icon name="beef" size={14} />}>
          Ver animales
        </TextAction>
      }
    >
      <AnimalDonut
        animals={herd}
        groupBy={herdGrouping}
        onGroupByChange={setHerdGrouping}
        onOpenList={navigate}
      />
    </SectionCard>
  )

  const cropCard = (
    <SectionCard
      title={`Cultivos por ${CROP_GROUPING_TITLE[cropGrouping]}`}
      subtitle={
        cropGrouping === 'ciclo'
          ? 'Cuántos cultivos siguen en curso y cómo terminaron los demás.'
          : cropGrouping === 'area'
            ? 'Hectáreas de los ciclos en curso de cada tipo.'
            : 'Cuántos ciclos de cada tipo están en curso.'
      }
      action={
        <TextAction onClick={() => navigate('/cultivos')} icon={<Icon name="sprout" size={14} />}>
          Ver cultivos
        </TextAction>
      }
    >
      <CropDonut crops={crops} groupBy={cropGrouping} onGroupByChange={setCropGrouping} />
    </SectionCard>
  )

  const financeLevel = knownLevel(thisMonth?.plan_level ?? lastMonth?.plan_level)
  const financeCard = (
    <FinanceChartCard
      snapshot={snapshot}
      level={financeLevel}
      facilityId={facilityId}
      today={todayInBogota()}
      period={financePeriod}
      onPeriodChange={setFinancePeriod}
      action={
        <TextAction
          onClick={() => navigate('/finanzas')}
          icon={<Icon name="dollar-sign" size={14} />}
        >
          Ver finanzas
        </TextAction>
      }
    />
  )

  const activeFacilities = facilities.filter((f) => f.is_active)
  const facilitiesCard = (
    <KpiCard
      label="Sedes"
      value={String(activeFacilities.length)}
      {...kpiSub(
        activeFacilities.length,
        'Sin sedes registradas',
        `activa · ${plural(facilities.length - activeFacilities.length, 'inactiva', 'inactivas')}`,
        `activas · ${plural(facilities.length - activeFacilities.length, 'inactiva', 'inactivas')}`,
        facilities.length,
      )}
      icon={<Icon name="building-2" size={20} />}
      tone="neutral"
      density="compact"
      link={{
        label: 'Ver sedes',
        icon: <Icon name="building-2" size={14} />,
        onClick: () => navigate('/sedes'),
      }}
    >
      <KpiRowList
        open={kpiOpen}
        note="La dirección de la sede da el clima del Panel."
        rows={activeFacilities.map((f) => ({
          key: f.id,
          label: f.name,
          detail: f.address?.trim() || 'Sin dirección',
        }))}
        empty={<KpiEmpty>Aquí verás las sedes de la finca y dónde quedan.</KpiEmpty>}
      />
    </KpiCard>
  )

  const activeUsers = usuarios.filter((u) => u.activo)
  const usersCard = (
    <KpiCard
      label="Usuarios"
      value={String(activeUsers.length)}
      {...kpiSub(
        activeUsers.length,
        'Sin usuarios registrados',
        `activo · ${plural(usuarios.length - activeUsers.length, 'inactivo', 'inactivos')}`,
        `activos · ${plural(usuarios.length - activeUsers.length, 'inactivo', 'inactivos')}`,
        usuarios.length,
      )}
      icon={<Icon name="users" size={20} />}
      tone="neutral"
      density="compact"
      link={{
        label: 'Ver usuarios',
        icon: <Icon name="users" size={14} />,
        onClick: () => navigate('/usuarios'),
      }}
    >
      <KpiDistribution
        open={kpiOpen}
        note="Solo lo ve un administrador."
        label="Usuarios activos por rol"
        empty={<KpiEmpty>Aquí verás el equipo por rol.</KpiEmpty>}
        items={USER_ROLES.map((r) => ({
          key: r.rol,
          label: r.label,
          count: activeUsers.filter((u) => u.rol === r.rol).length,
          icon: <Icon name={r.icon} size={15} />,
          chipClass: r.chip,
          barClass: r.bar,
          tooltip: (
            <ChartTooltip
              title={r.label}
              rows={activeUsers
                .filter((u) => u.rol === r.rol)
                .slice(0, 6)
                .map((u) => ({ label: u.nombre, value: u.position || '' }))}
            />
          ),
        }))}
      />
    </KpiCard>
  )

  const teamCards = (
    <div className="flex flex-col gap-4">
      {facilitiesLoading ? <KpiCardSkeleton /> : facilitiesCard}
      {isAdmin && (usersLoading && usuarios.length === 0 ? <KpiCardSkeleton /> : usersCard)}
    </div>
  )

  // Until the tenant status says what the farm produces, the donut slot waits.
  const chartSlotSkeleton = (
    <SectionCard>
      <ChartSkeleton label="Cargando gráfico…" />
    </SectionCard>
  )
  const thisMonthPending = !thisMonth && thisMonthLoading
  const lastMonthPending = !lastMonth && lastMonthLoading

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
                    timeZone: 'America/Bogota',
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
          subtitleClassName="max-w-none"
        />

        <OnboardingGuide onRequiredCompleteChange={setOnboardingReady} />

        {/* KPI cards on the shared summary row: its toggle folds every card's detail. */}
        <SummaryCards
          columns={kpiCards.length === 6 ? 3 : 4}
          open={kpiOpen}
          onOpenChange={setKpiOpen}
        >
          {(open) =>
            kpiCards.map((kpi, i) => {
              const prodEntries = kpi.key === 'produccion' ? prodBreakdown : []
              // A card whose figure still comes from the backend waits as a skeleton.
              const pending =
                !statusKnown ||
                (kpi.key === 'finanzas' && thisMonthPending) ||
                (kpi.key === 'variacion' && (thisMonthPending || lastMonthPending))
              return (
                <div
                  key={kpi.key}
                  data-tour={`kpi-${kpi.key}`}
                  className={cn('flex', i === kpiCards.length - 1 && lastKpiSpan)}
                >
                  {pending ? (
                    <KpiCardSkeleton className="w-full" />
                  ) : (
                    <KpiCard
                      label={kpi.label}
                      value={kpi.value}
                      sub={kpi.sub}
                      subEmpty={kpi.subEmpty}
                      icon={<Icon name={kpi.icon} size={20} />}
                      tone={'tone' in kpi ? kpi.tone : undefined}
                      status={'status' in kpi ? kpi.status : undefined}
                      density="compact"
                      link={{
                        label: kpi.link.label,
                        icon: <Icon name={kpi.link.icon} size={14} />,
                        onClick: CARD_ROUTES[kpi.key],
                      }}
                      tooltip={
                        prodEntries.length > 0 ? (
                          <ChartTooltip title="Desglose del mes" rows={prodEntries} />
                        ) : undefined
                      }
                      className="w-full"
                    >
                      {kpiBody(open)[kpi.key]}
                    </KpiCard>
                  )}
                </div>
              )
            })
          }
        </SummaryCards>

        {/* Most important first: the money beside what the farm has, then production
            and supplies. A mixed farm puts its second donut beside production, and the
            facilities and the team go beside the supplies. */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          {financeCard}
          {!statusKnown ? chartSlotSkeleton : access.animals ? animalCard : cropCard}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <SectionCard
            title={`Producción últimos ${prodPeriod} meses`}
            subtitle="Cantidad producida cada mes, por producto y origen."
            action={
              <TextAction
                onClick={() => navigate(`/produccion?period=${prodPeriod}m`)}
                icon={<Icon name="trending-up" size={14} />}
              >
                Ver producción
              </TextAction>
            }
          >
            <ProductionLineChart
              batches={batches}
              crops={(snapshot?.crops ?? []) as unknown as OriginCrop[]}
              animals={(snapshot?.animals ?? []) as unknown as OriginAnimal[]}
              period={prodPeriod}
              onPeriodChange={setProdPeriod}
            />
          </SectionCard>
          {!statusKnown ? chartSlotSkeleton : access.animals && access.crops ? cropCard : teamCards}
        </div>

        {access.animals && access.crops ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <SectionCard
              title={`Consumo de insumos últimos ${supplyPeriod} días`}
              subtitle="Insumos que usaron los lotes de producción."
              action={
                <TextAction
                  onClick={() => navigate('/insumos')}
                  icon={<Icon name="package" size={14} />}
                >
                  Ver insumos
                </TextAction>
              }
            >
              <SuppliesBarChart period={supplyPeriod} onPeriodChange={setSupplyPeriod} />
            </SectionCard>
            {teamCards}
          </div>
        ) : (
          <SectionCard
            title={`Consumo de insumos últimos ${supplyPeriod} días`}
            subtitle="Insumos que usaron los lotes de producción."
            action={
              <TextAction
                onClick={() => navigate('/insumos')}
                icon={<Icon name="package" size={14} />}
              >
                Ver insumos
              </TextAction>
            }
          >
            <SuppliesBarChart period={supplyPeriod} onPeriodChange={setSupplyPeriod} />
          </SectionCard>
        )}

        {/* Lists: 1 col mobile, 3 col desktop (2 without the animals' boosters). */}
        <div
          className={cn(
            'grid grid-cols-1 gap-4',
            access.animals ? 'lg:grid-cols-3' : 'lg:grid-cols-2',
          )}
        >
          {access.animals && (
            <SectionCard
              className="h-full"
              title="Próximos refuerzos"
              tone={vacunas.length > 0 ? 'info' : undefined}
              subtitle="Vacunas cuyo refuerzo vence en los próximos 30 días."
              action={
                <TextAction
                  onClick={() => navigate('/salud-animal')}
                  icon={<Icon name="stethoscope" size={14} />}
                >
                  Ver vacunas
                </TextAction>
              }
            >
              {vacunas.length === 0 ? (
                <EmptyState
                  icon="syringe"
                  title={
                    vaccines.length === 0 ? 'Sin vacunas registradas' : 'Sin refuerzos próximos'
                  }
                  description="Aquí verás las vacunas cuyo refuerzo vence en los próximos 30 días."
                  className="flex-1 justify-center"
                />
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
                    onClick={() => setDetailAnimalId(v.animalId)}
                  />
                ))
              )}
            </SectionCard>
          )}

          <SectionCard
            className="h-full"
            // Yellow while something is near its minimum: a thing to watch.
            tone={stockBajo.length > 0 ? 'warning' : undefined}
            title="Stock bajo"
            subtitle="Insumos cerca de su mínimo, todavía sin llegar a crítico."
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
              <EmptyState
                icon="package"
                title={
                  supplies.length === 0 ? 'Sin insumos registrados' : 'Sin insumos con stock bajo'
                }
                description="Aquí verás los insumos que se acercan a su stock mínimo."
                className="flex-1 justify-center"
              />
            ) : (
              stockBajo.map((s, i) => (
                <ListRow
                  key={i}
                  icon={<Icon name="package" size={16} />}
                  iconTone="warning"
                  title={s.nombre}
                  meta={`Mín: ${s.minimo} ${s.unidad}`}
                  trailing={
                    <Badge tone="warning" dot={false}>
                      {s.actual} {s.unidad}
                    </Badge>
                  }
                  onClick={() => setDetailSupplyId(s.id)}
                />
              ))
            )}
          </SectionCard>

          <SectionCard
            className="h-full"
            title="Actividad reciente"
            tone={activityHasData ? 'info' : undefined}
            subtitle="Últimas 5 acciones, primero las pendientes de sincronizar."
            action={
              <TextAction
                onClick={() => navigate('/actividad')}
                icon={<Icon name="history" size={14} />}
              >
                Ver historial
              </TextAction>
            }
          >
            <RecentActivity onHasDataChange={setActivityHasData} />
          </SectionCard>
        </div>
      </div>
      {detailSupply && (
        <SupplyDetailModal
          supply={detailSupply}
          isOpen
          onClose={() => setDetailSupplyId(null)}
          moreActions={[
            {
              label: 'Ir a Insumos',
              icon: 'package',
              onClick: () =>
                leaveTo(withSearch('/insumos?filter=stock_bajo', detailSupply.nombre), {
                  supplyId: detailSupplyId,
                }),
            },
          ]}
        />
      )}
      {detailAnimal && (
        <AnimalDetailModal
          animal={detailAnimal}
          isOpen
          onClose={() => setDetailAnimalId(null)}
          moreActions={[
            {
              label: 'Ir a Salud',
              icon: 'stethoscope',
              onClick: () =>
                leaveTo(
                  '/salud-animal',
                  { animalId: detailAnimalId },
                  { animalId: detailAnimalId },
                ),
            },
          ]}
        />
      )}
    </AppLayout>
  )
}
