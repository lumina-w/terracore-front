import { SummaryCard } from '@/components/molecules/summary-card'
import { SummaryCards, SummaryDetail } from '@/components/molecules/summary-cards'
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

function EmptyNote({ children }: { children: string }) {
  return <p className="m-0 text-xs text-muted-foreground">{children}</p>
}

/** Up to three rows "animal · vacuna · fecha", then "y N más". */
function DoseList({ rows, animals }: { rows: VacunaRecord[]; animals: AnimalSimple[] }) {
  if (rows.length === 0) return <EmptyNote>Ninguna</EmptyNote>
  const name = (id: string) => animals.find((a) => a._uuid === id)?.nombre ?? 'Animal'
  const sorted = [...rows].sort((a, b) => (a.proxima < b.proxima ? -1 : 1))
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0 text-xs">
      {sorted.slice(0, 3).map((r) => (
        <li key={r._uuid} className="flex justify-between gap-2">
          <span className="truncate text-foreground">
            {name(r.animalId)} <span className="text-muted-foreground">· {r.vacuna}</span>
          </span>
          <span className="shrink-0 tabular-nums text-muted-foreground">{fmt(r.proxima)}</span>
        </li>
      ))}
      {sorted.length > 3 && <li className="text-muted-foreground">y {sorted.length - 3} más</li>}
    </ul>
  )
}

/** Counts per vaccine name, as pills. */
function ByVaccine({ rows }: { rows: VacunaRecord[] }) {
  if (rows.length === 0) return <EmptyNote>Ninguna</EmptyNote>
  const counts = new Map<string, number>()
  for (const r of rows) counts.set(r.vacuna, (counts.get(r.vacuna) ?? 0) + 1)
  return (
    <div className="flex flex-wrap gap-1.5 text-xs">
      {[...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([v, n]) => (
          <span key={v} className="rounded-pill bg-muted px-[9px] py-[3px] text-foreground">
            {v} <strong className="font-semibold">{n}</strong>
          </span>
        ))}
    </div>
  )
}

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
          <SummaryCard
            label="Vacunas vencidas"
            icon={<Icon name="circle-alert" size={18} />}
            value={expired.length}
            tone={expired.length > 0 ? 'accent' : 'default'}
          >
            <SummaryDetail open={open}>
              <DoseList rows={expired} animals={animals} />
            </SummaryDetail>
          </SummaryCard>
          <SummaryCard
            label="Vencen en 5 días"
            icon={<Icon name="clock" size={18} />}
            value={inFive.length}
          >
            <SummaryDetail open={open}>
              <DoseList rows={inFive} animals={animals} />
            </SummaryDetail>
          </SummaryCard>
          <SummaryCard
            label="Próximos 30 días"
            icon={<Icon name="calendar-days" size={18} />}
            value={inThirty.length}
          >
            <SummaryDetail open={open}>
              <ByVaccine rows={inThirty} />
            </SummaryDetail>
          </SummaryCard>
          <SummaryCard
            label="Aplicadas este mes"
            icon={<Icon name="circle-check" size={18} />}
            value={appliedThisMonth.length}
          >
            <SummaryDetail open={open}>
              <ByVaccine rows={appliedThisMonth} />
            </SummaryDetail>
          </SummaryCard>
        </>
      )}
    </SummaryCards>
  )
}
