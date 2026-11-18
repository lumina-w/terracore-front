import {
  KpiCard,
  KpiDistribution,
  KpiEmpty,
  KpiRowList,
  type KpiDistributionItem,
  type KpiRow,
} from '@/components/molecules/kpi-card'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { Icon } from '@/components/ui/icon'
import {
  isNextDoseDueWithin,
  isNextDoseExpired,
  localToday,
} from '@/features/salud-animal/doseStatus'
import type { AnimalSimple, VacunaRecord } from '@/features/salud-animal/types'

const fmt = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return y && m && d ? `${d}/${m}` : '-'
}

/** Up to three rows "animal · vacuna · fecha", soonest first, then "y N más". */
function doseRows(rows: VacunaRecord[], animals: AnimalSimple[]): KpiRow[] {
  const name = (id: string) => animals.find((a) => a._uuid === id)?.nombre ?? 'Animal'
  return [...rows]
    .sort((a, b) => (a.proxima < b.proxima ? -1 : 1))
    .map((r) => ({
      key: r._uuid,
      label: (
        <>
          {name(r.animalId)} <span className="text-muted-foreground">· {r.vacuna}</span>
        </>
      ),
      detail: fmt(r.proxima),
    }))
}

/** Counts per vaccine name, as chips, most frequent first. */
function byVaccine(rows: VacunaRecord[]): KpiDistributionItem[] {
  const counts = new Map<string, number>()
  for (const r of rows) counts.set(r.vacuna, (counts.get(r.vacuna) ?? 0) + 1)
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([v, n]) => ({
      key: v,
      label: v,
      count: n,
      icon: <Icon name="syringe" size={15} />,
      chipClass: 'bg-supply-vacuna text-supply-vacuna-foreground',
    }))
}

const none = <KpiEmpty>Ninguna</KpiEmpty>

/**
 * The four KPI cards of Salud animal. Due states come from the next-dose date and its
 * applied flag only (`doseStatus.ts`), never from the result of the first dose.
 */
export function HealthSummaryCards({
  historial,
  animals,
}: {
  historial: VacunaRecord[]
  animals: AnimalSimple[]
}) {
  const today = localToday()
  const expired = historial.filter((r) => isNextDoseExpired(r, today))
  const inFive = historial.filter((r) => isNextDoseDueWithin(r, 5, today))
  const inThirty = historial.filter((r) => isNextDoseDueWithin(r, 30, today))
  const month = today.slice(0, 7)
  const appliedThisMonth = historial.filter((r) => r.aplicada.startsWith(month))

  return (
    <SummaryCards>
      {(open) => (
        <>
          <KpiCard
            label="Vacunas vencidas"
            icon={<Icon name="circle-alert" size={20} />}
            value={expired.length}
            status={{ kind: 'alert', count: expired.length }}
          >
            <KpiRowList
              open={open}
              rows={doseRows(expired, animals)}
              empty={none}
              note="Próximas dosis sin aplicar cuya fecha ya pasó, de animales en el hato."
            />
          </KpiCard>
          <KpiCard
            label="Vencen en 5 días"
            icon={<Icon name="clock" size={20} />}
            value={inFive.length}
            status={{ kind: 'warn', count: inFive.length }}
          >
            <KpiRowList
              open={open}
              rows={doseRows(inFive, animals)}
              empty={none}
              note="Próximas dosis sin aplicar de hoy a 5 días."
            />
          </KpiCard>
          <KpiCard
            label="Próximos 30 días"
            icon={<Icon name="calendar-days" size={20} />}
            value={inThirty.length}
            status={{ kind: 'info' }}
          >
            <KpiDistribution
              bar={false}
              label="Próximas dosis por vacuna"
              open={open}
              items={byVaccine(inThirty)}
              empty={none}
              note="Próximas dosis sin aplicar de hoy a 30 días, por vacuna."
            />
          </KpiCard>
          <KpiCard
            label="Aplicadas este mes"
            icon={<Icon name="circle-check" size={20} />}
            value={appliedThisMonth.length}
            status={{ kind: 'info' }}
          >
            <KpiDistribution
              bar={false}
              label="Aplicadas este mes por vacuna"
              open={open}
              items={byVaccine(appliedThisMonth)}
              empty={none}
              note="Dosis aplicadas en el mes en curso, por vacuna."
            />
          </KpiCard>
        </>
      )}
    </SummaryCards>
  )
}
