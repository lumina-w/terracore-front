import { useState, useEffect, useMemo } from 'react'
import { Collapse } from '@/components/molecules/collapse'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { TextAction } from '@/components/ui/text-action'
import { SummaryCard } from '@/components/molecules/summary-card'
import { ANIMAL_TYPE_TONE } from '@/components/ui/animal-icons'
import type { BackendVaccineRecord, VacunaRecord } from '@/features/salud-animal/types'
import { fromBackend } from '@/features/salud-animal/saludService'
import { fetchWithAuth } from '@/services/auth'
import { withFacility } from '@/features/facilities/facilitiesService'
import { useActiveFacility } from '@/context/facility-context'
import type { Animal } from '@/features/animales/types'

const TIPOS = ['bovino', 'porcino', 'ovino', 'caprino', 'equino', 'avicola', 'otro'] as const
const TIPOS_LABEL: Record<string, string> = {
  bovino: 'Bovino',
  porcino: 'Porcino',
  ovino: 'Ovino',
  caprino: 'Caprino',
  equino: 'Equino',
  avicola: 'Avícola',
  otro: 'Otro',
}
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
}

function daysUntil(iso: string): number {
  const d = new Date(iso + 'T12:00:00')
  const now = new Date()
  now.setHours(12, 0, 0, 0)
  return Math.round((d.getTime() - now.getTime()) / 86400000)
}

function SummarySkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-3.5 rounded-xl border border-border bg-white px-5 py-[18px]">
      <div className="h-3.5 w-28 rounded bg-muted" />
      <div className="h-[30px] w-14 rounded bg-muted" />
      <div className="flex flex-wrap gap-1.5">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-5 w-16 rounded-pill bg-muted" />
        ))}
      </div>
    </div>
  )
}

function EmptyNote({ children }: { children: React.ReactNode }) {
  return <span className="text-xs italic text-muted-foreground">{children}</span>
}

function MobileTile({
  value,
  label,
  tone,
}: {
  value: React.ReactNode
  label: string
  tone?: 'error' | 'accent'
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-0.5 rounded-xl border px-3 py-2.5',
        tone === 'accent' ? 'border-accent-100 bg-accent-50' : 'border-border bg-white',
      )}
    >
      <span
        className={cn(
          'text-xl font-bold tabular-nums',
          tone === 'error' && 'text-destructive-900',
          tone === 'accent' && 'text-accent-900',
        )}
      >
        {value}
      </span>
      <span
        className={cn('text-2xs', tone === 'accent' ? 'text-accent-800' : 'text-muted-foreground')}
      >
        {label}
      </span>
    </div>
  )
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

export function AnimalsSummaryCards({
  totalAnimals,
  animalsLoading,
  refreshTrigger,
  animals,
}: AnimalsSummaryCardsProps) {
  const [open, setOpen] = useState(true)
  const [vaccines, setVaccines] = useState<VacunaRecord[]>([])
  const [vacLoading, setVacLoading] = useState(true)
  const { facilityId } = useActiveFacility()

  const stats = useMemo<StatsResponse | null>(() => {
    if (!animals) return null
    const by_type: Record<string, number> = {}
    const by_health: Record<string, number> = {}
    for (const a of animals) {
      const tk = TIPO_KEY[a.tipo] ?? 'otro'
      const sk = SALUD_KEY[a.salud] ?? 'sano'
      by_type[tk] = (by_type[tk] ?? 0) + 1
      by_health[sk] = (by_health[sk] ?? 0) + 1
    }
    return { total: animals.length, by_type, by_health }
  }, [animals])

  useEffect(() => {
    setVacLoading(true)
    fetchWithAuth(withFacility('/api/v1/health/vaccines/', facilityId))
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status))
        const data = await res.json()
        const raw: BackendVaccineRecord[] = data.results ?? data
        setVaccines(raw.map(fromBackend))
      })
      .catch(() => setVaccines([]))
      .finally(() => setVacLoading(false))
  }, [refreshTrigger, facilityId])

  const total = totalAnimals ?? stats?.total ?? 0
  const isLoading = animalsLoading

  const upcoming = vaccines.filter((v) => {
    const d = daysUntil(v.proxima)
    return d >= 0 && d <= 30
  })
  const critical = vaccines.filter((v) => {
    const d = daysUntil(v.proxima)
    return d >= 0 && d < 5
  })

  const healthSegments = SALUDES.filter((s) => (stats?.by_health[s] ?? 0) > 0)
  const withAlerts =
    (stats?.by_health.enfermo ?? 0) +
    (stats?.by_health.en_tratamiento ?? 0) +
    (stats?.by_health.cuarentena ?? 0)

  return (
    <div className="flex flex-col gap-2">
      {/* Mobile: three compact tiles */}
      <div className="grid grid-cols-3 gap-2 md:hidden">
        <MobileTile value={isLoading ? '…' : total} label="Total" />
        <MobileTile value={isLoading ? '…' : withAlerts} label="Con alertas" tone="error" />
        <MobileTile value={vacLoading ? '…' : upcoming.length} label="Refuerzos" tone="accent" />
      </div>

      {/* Desktop: full summary cards */}
      <div className="flex justify-end max-md:hidden">
        <TextAction
          onClick={() => setOpen((o) => !o)}
          icon={
            <Icon
              name="chevron-down"
              size={13}
              className={cn('transition-transform duration-300', open && 'rotate-180')}
            />
          }
          className="text-xs"
        >
          {open ? 'Colapsar resumen' : 'Ver resumen'}
        </TextAction>
      </div>
      <div className="grid grid-cols-1 gap-4 max-md:hidden md:grid-cols-3">
        {/* Card 1: total + por tipo */}
        {isLoading ? (
          <SummarySkeleton />
        ) : (
          <SummaryCard
            label="Total de animales"
            icon={<Icon name="beef" size={18} />}
            value={total}
          >
            <Collapse open={open}>
              {total === 0 ? (
                <EmptyNote>No hay animales registrados</EmptyNote>
              ) : (
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {TIPOS.filter((t) => (stats?.by_type[t] ?? 0) > 0).map((t) => (
                    <span
                      key={t}
                      className={cn(
                        'rounded-pill px-[9px] py-[3px]',
                        ANIMAL_TYPE_TONE[TIPOS_LABEL[t] as Animal['tipo']],
                      )}
                    >
                      {TIPOS_LABEL[t]}{' '}
                      <strong className="font-semibold">{stats!.by_type[t]}</strong>
                    </span>
                  ))}
                </div>
              )}
            </Collapse>
          </SummaryCard>
        )}

        {/* Card 2: por salud */}
        {isLoading ? (
          <SummarySkeleton />
        ) : (
          <SummaryCard label="Estado de salud" icon={<Icon name="activity" size={18} />}>
            {total === 0 ? (
              <EmptyNote>No hay animales registrados</EmptyNote>
            ) : (
              // The bar stays when collapsed: it is the summary at a glance; the
              // legend with the counts folds away.
              <div>
                <div
                  className="flex h-2.5 gap-0.5 overflow-hidden rounded-pill"
                  role="img"
                  aria-label="Distribución por estado de salud"
                >
                  {healthSegments.map((s) => (
                    <span key={s} className={SALUD_DOT[s]} style={{ flex: stats!.by_health[s] }} />
                  ))}
                </div>
                <Collapse open={open}>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-3.5 text-xs text-muted-foreground">
                    {healthSegments.map((s) => (
                      <span key={s} className="flex items-center gap-1.5">
                        <span className={cn('size-2 rounded-pill', SALUD_DOT[s])} />
                        {SALUD_LABEL[s]}
                        <strong className="ml-auto font-semibold text-foreground">
                          {stats!.by_health[s]}
                        </strong>
                      </span>
                    ))}
                  </div>
                </Collapse>
              </div>
            )}
          </SummaryCard>
        )}

        {/* Card 3: refuerzos de vacunas */}
        {vacLoading ? (
          <SummarySkeleton />
        ) : (
          <SummaryCard
            tone="accent"
            label="Refuerzos próximos 30 días"
            icon={<Icon name="syringe" size={18} />}
            value={upcoming.length}
          >
            <Collapse open={open}>
              {vaccines.length === 0 ? (
                <EmptyNote>No hay vacunas registradas</EmptyNote>
              ) : upcoming.length === 0 ? (
                <EmptyNote>Sin refuerzos próximos</EmptyNote>
              ) : (
                <span
                  className={cn(
                    'flex items-center gap-1.5 text-xs font-semibold',
                    critical.length > 0 ? 'text-accent-800' : 'text-muted-foreground',
                  )}
                >
                  <Icon name="circle-alert" size={14} />
                  {critical.length} {critical.length === 1 ? 'crítico' : 'críticos'} en menos de 5
                  días
                </span>
              )}
            </Collapse>
          </SummaryCard>
        )}
      </div>
    </div>
  )
}
