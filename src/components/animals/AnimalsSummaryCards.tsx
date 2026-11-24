import { useState, useEffect, useMemo } from 'react'
import { Icon } from '@/components/ui/icon'
import { SummaryCards } from '@/components/molecules/summary-cards'
import {
  KpiCard,
  KpiCardSkeleton,
  KpiDistribution,
  KpiEmpty,
} from '@/components/molecules/kpi-card'
import { ChartTooltip, type ChartTooltipRow } from '@/components/molecules/chart-tooltip'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { ANIMAL_TYPES, ANIMAL_TYPE_LABEL, animalTypeItem } from '@/components/molecules/type-items'
import type { BackendVaccineRecord, VacunaRecord } from '@/features/salud-animal/types'
import { fromBackend } from '@/features/salud-animal/saludService'
import { fetchWithAuth } from '@/services/auth'
import { withFacility } from '@/features/facilities/facilitiesService'
import { useActiveFacility } from '@/context/facility-context'
import { isExited, type Animal } from '@/features/animales/types'
import { daysUntil } from '@/features/animales/format'
import { isHerdAnimal } from '@/lib/localMetrics'

const TIPOS = ANIMAL_TYPES
const TIPOS_LABEL: Record<string, string> = ANIMAL_TYPE_LABEL
const SALUDES = ['sano', 'enfermo', 'en_tratamiento', 'cuarentena', 'fallecido'] as const
const SALUD_LABEL: Record<string, string> = {
  sano: 'Saludable',
  enfermo: 'Enfermo',
  en_tratamiento: 'En tratamiento',
  cuarentena: 'Cuarentena',
  fallecido: 'Fallecido',
}

const SALUD_DOT: Record<(typeof SALUDES)[number], string> = {
  sano: 'bg-success',
  enfermo: 'bg-destructive',
  en_tratamiento: 'bg-warning-dot',
  cuarentena: 'bg-info',
  fallecido: 'bg-muted-foreground',
}

interface StatsResponse {
  total: number
  by_type: Record<string, number>
  by_health: Record<string, number>
  /** type -> sex label ('Hembra', 'Macho' or '' when not recorded) -> count */
  by_type_sex: Record<string, Record<string, number>>
}

/** The look of a health chip: same pill as the type chips, with the colour of its state. */
const SALUD_CHIP: Record<(typeof SALUDES)[number], { icon: string; className: string }> = {
  sano: { icon: 'heart-pulse', className: 'bg-success-100 text-success-foreground' },
  enfermo: { icon: 'thermometer', className: 'bg-destructive-100 text-destructive-900' },
  en_tratamiento: { icon: 'pill', className: 'bg-warning-100 text-warning-foreground' },
  cuarentena: { icon: 'shield-alert', className: 'bg-info-100 text-info-foreground' },
  fallecido: { icon: 'circle-off', className: 'bg-muted text-muted-foreground' },
}

const typeItem = (t: (typeof TIPOS)[number], count: number) => animalTypeItem(t, count)

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const bump = (m: Record<string, Record<string, number>>, k: string, sub: string) => {
  m[k] ??= {}
  m[k][sub] = (m[k][sub] ?? 0) + 1
}

function sexRows(counts: Record<string, number> | undefined): ChartTooltipRow[] {
  const rows: ChartTooltipRow[] = [
    { label: 'Hembras', value: String(counts?.Hembra ?? 0) },
    { label: 'Machos', value: String(counts?.Macho ?? 0) },
  ]
  if (counts?.['']) rows.push({ label: 'Sin registrar', value: String(counts['']) })
  return rows
}

const TIPO_KEY: Record<string, string> = {
  Bovino: 'bovino',
  Porcino: 'porcino',
  Ovino: 'ovino',
  Caprino: 'caprino',
  Equino: 'equino',
  Avícola: 'avicola',
  Otro: 'otro',
}
const SALUD_KEY: Record<string, string> = {
  Saludable: 'sano',
  Enfermo: 'enfermo',
  'En tratamiento': 'en_tratamiento',
  Cuarentena: 'cuarentena',
  Fallecido: 'fallecido',
}

export interface AnimalsSummaryCardsProps {
  totalAnimals?: number
  animalsLoading: boolean
  refreshTrigger?: number
  filterQuery?: string
  animals?: Animal[]
}

/** The path and query of a DRF `next` link, so it goes through the same proxy. */
function nextPath(next: string): string {
  try {
    const u = new URL(next)
    return u.pathname + u.search
  } catch {
    return next
  }
}

export function AnimalsSummaryCards({
  totalAnimals,
  animalsLoading,
  refreshTrigger,
  filterQuery,
  animals,
}: AnimalsSummaryCardsProps) {
  const [vaccines, setVaccines] = useState<VacunaRecord[]>([])
  const [vacLoading, setVacLoading] = useState(true)
  const { facilityId } = useActiveFacility()

  const stats = useMemo<StatsResponse | null>(() => {
    if (!animals) return null
    const by_type: Record<string, number> = {}
    const by_health: Record<string, number> = {}
    const by_type_sex: Record<string, Record<string, number>> = {}
    for (const a of animals) {
      const tk = TIPO_KEY[a.tipo] ?? 'otro'
      const sk = SALUD_KEY[a.salud] ?? 'sano'
      by_type[tk] = (by_type[tk] ?? 0) + 1
      by_health[sk] = (by_health[sk] ?? 0) + 1
      bump(by_type_sex, tk, a.sexo ?? '')
    }
    return { total: animals.length, by_type, by_health, by_type_sex }
  }, [animals])

  // The type and herd status of every animal on the device, so boosters of
  // exited or deceased animals are excluded even if returned by the API.
  const animalMeta = useLiveQuery(async () => {
    const rows = await db.animals.toArray()
    const typeById = new Map<string, string>()
    const inactiveIds = new Set<string>()
    for (const r of rows) {
      const id = String(r.id)
      typeById.set(id, String(r.type))
      if (r.deleted_at || !isHerdAnimal(r)) inactiveIds.add(id)
    }
    return { typeById, inactiveIds }
  }, [])
  const typeById = animalMeta?.typeById
  const scopeNote =
    'Incluye animales activos y dados de baja de la sede. No sigue los filtros de la lista.'

  useEffect(() => {
    let alive = true
    setVacLoading(true)
    // Every page, and only the next doses the server counts as due (not applied,
    // today to 30 days, animal still in the herd): one page held 50 records,
    // newest applied first, so older records with a due booster were missed.
    ;(async () => {
      const raw: BackendVaccineRecord[] = []
      let url: string | null = withFacility('/api/v1/health/vaccines/?due_soon=true', facilityId)
      while (url) {
        const res = await fetchWithAuth(url)
        if (!res.ok) throw new Error(String(res.status))
        const data = await res.json()
        raw.push(...(Array.isArray(data) ? data : (data.results ?? [])))
        url = Array.isArray(data) || !data.next ? null : nextPath(data.next)
      }
      return raw
    })()
      .then((raw) => {
        if (alive) setVaccines(raw.map(fromBackend))
      })
      .catch(() => {
        if (alive) setVaccines([])
      })
      .finally(() => {
        if (alive) setVacLoading(false)
      })
    return () => {
      alive = false
    }
  }, [refreshTrigger, facilityId])

  const total = totalAnimals ?? stats?.total ?? 0
  const isLoading = animalsLoading

  const inactiveAnimalIds = useMemo(() => {
    const ids = new Set(animalMeta?.inactiveIds ?? [])
    for (const a of animals ?? []) {
      if (a._uuid && (isExited(a) || a.salud === 'Fallecido')) ids.add(a._uuid)
    }
    return ids
  }, [animalMeta?.inactiveIds, animals])

  const activeVaccines = useMemo(
    () => vaccines.filter((v) => !inactiveAnimalIds.has(v.animalId)),
    [vaccines, inactiveAnimalIds],
  )

  const upcoming = activeVaccines.filter((v) => {
    const d = daysUntil(v.proxima)
    return d >= 0 && d <= 30
  })
  const critical = activeVaccines.filter((v) => {
    const d = daysUntil(v.proxima)
    return d >= 0 && d < 5
  })
  const animalByUuid = new Map((animals ?? []).map((animal) => [animal._uuid, animal]))

  const boostersByType: Record<string, number> = {}
  for (const v of upcoming) {
    const t = typeById?.get(v.animalId) ?? 'otro'
    boostersByType[t] = (boostersByType[t] ?? 0) + 1
  }

  const females = animals?.filter((a) => a.sexo === 'Hembra').length ?? 0
  const males = animals?.filter((a) => a.sexo === 'Macho').length ?? 0

  const withAlerts =
    (stats?.by_health.enfermo ?? 0) +
    (stats?.by_health.en_tratamiento ?? 0) +
    (stats?.by_health.cuarentena ?? 0)

  return (
    <SummaryCards
      columns={3}
      tiles={[
        { value: isLoading ? '…' : total, label: 'Total' },
        { value: isLoading ? '…' : withAlerts, label: 'Con alertas', tone: 'error' },
        { value: vacLoading ? '…' : upcoming.length, label: 'Refuerzos', tone: 'warning' },
      ]}
    >
      {(open) => (
        <>
          {/* Card 1: total + por tipo */}
          {isLoading ? (
            <KpiCardSkeleton />
          ) : (
            <KpiCard
              label="Total de animales"
              icon={<Icon name="beef" size={20} />}
              value={total}
              sub={`registrados · ${plural(females, 'hembra', 'hembras')}, ${plural(males, 'macho', 'machos')}`}
            >
              <KpiDistribution
                label="Distribución por tipo"
                open={open}
                empty={<KpiEmpty>Ningún animal registrado</KpiEmpty>}
                note={scopeNote}
                items={TIPOS.map((t) => ({
                  ...typeItem(t, stats?.by_type[t] ?? 0),
                  tooltip: (
                    <ChartTooltip
                      title={`Animales ${TIPOS_LABEL[t]}`}
                      rows={[
                        ...(animals ?? [])
                          .filter((animal) => TIPO_KEY[animal.tipo] === t)
                          .slice(0, 5)
                          .map((animal) => ({
                            label: animal.nombre,
                            value: `${animal.id} · ${animal.raza || 'Raza sin registrar'}`,
                          })),
                        {
                          label: 'Distribución por sexo',
                          value: sexRows(stats?.by_type_sex[t])
                            .map((row) => `${row.value} ${row.label.toLocaleLowerCase('es-CO')}`)
                            .join(' · '),
                        },
                      ]}
                    />
                  ),
                }))}
              />
            </KpiCard>
          )}

          {/* Card 2: por salud */}
          {isLoading ? (
            <KpiCardSkeleton />
          ) : (
            <KpiCard
              label="Estado de salud"
              icon={<Icon name="activity" size={20} />}
              value={withAlerts}
              status={
                total === 0
                  ? { kind: 'alert', count: 0 }
                  : withAlerts > 0
                    ? { kind: 'alert', count: withAlerts }
                    : { kind: 'good', count: total }
              }
              sub={
                total === 0
                  ? 'con alertas'
                  : `con alertas · ${Math.round(((stats?.by_health.sano ?? 0) / total) * 100)}% saludable`
              }
            >
              <KpiDistribution
                label="Distribución por estado de salud"
                open={open}
                showZeroItems
                empty={
                  <KpiEmpty>Ningún animal registrado para mostrar su estado de salud</KpiEmpty>
                }
                note={`Estado actual de cada animal. ${scopeNote}`}
                items={SALUDES.map((s) => ({
                  key: s,
                  label: SALUD_LABEL[s],
                  count: stats?.by_health[s] ?? 0,
                  barClass: SALUD_DOT[s],
                  chipClass: SALUD_CHIP[s].className,
                  icon: <Icon name={SALUD_CHIP[s].icon} size={15} />,
                  tooltip: (
                    <ChartTooltip
                      title={`Animales: ${SALUD_LABEL[s]}`}
                      rows={(animals ?? [])
                        .filter((animal) => SALUD_KEY[animal.salud] === s)
                        .slice(0, 6)
                        .map((animal) => ({
                          label: animal.nombre,
                          value: `${TIPOS_LABEL[TIPO_KEY[animal.tipo]]} · ${animal.id}`,
                        }))}
                    />
                  ),
                }))}
              />
            </KpiCard>
          )}

          {/* Card 3: refuerzos de vacunas */}
          {vacLoading ? (
            <KpiCardSkeleton />
          ) : (
            <KpiCard
              tone="accent"
              label="Refuerzos próximos 30 días"
              icon={<Icon name="syringe" size={20} />}
              value={upcoming.length}
              sub={`por aplicar · ${critical.length} en menos de 5 días`}
            >
              <KpiDistribution
                label="Refuerzos por tipo"
                open={open}
                empty={
                  <KpiEmpty>
                    {activeVaccines.length === 0
                      ? 'Ninguna vacuna con refuerzo para el próximo mes'
                      : 'Ninguna vacuna registrada vence en los próximos 30 días'}
                  </KpiEmpty>
                }
                note="Dosis sin aplicar que vencen de hoy a 30 días, de los animales activos de la sede. No sigue los filtros de la lista."
                items={TIPOS.map((t) => ({
                  ...typeItem(t, boostersByType[t] ?? 0),
                  tooltip: (
                    <ChartTooltip
                      title={`Refuerzos ${TIPOS_LABEL[t]}`}
                      rows={upcoming
                        .filter((record) => (typeById?.get(record.animalId) ?? 'otro') === t)
                        .slice(0, 6)
                        .map((record) => ({
                          label: animalByUuid.get(record.animalId)?.nombre ?? record.vacuna,
                          value: `${record.vacuna} · ${record.proxima.slice(0, 10)}`,
                        }))}
                    />
                  ),
                }))}
              />
            </KpiCard>
          )}
        </>
      )}
    </SummaryCards>
  )
}
