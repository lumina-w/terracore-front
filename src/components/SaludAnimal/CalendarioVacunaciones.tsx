import { useState, useMemo } from 'react'
import { Icon } from '@/components/ui/icon'
import { Segmented, Segment } from '@/components/molecules/segmented'
import { useActiveFacility } from '@/context/facility-context'
import type { AnimalSimple, VacunaRecord } from '@/features/salud-animal/types'
import { VacunacionesSemanal } from '@/components/SaludAnimal/VacunacionesSemanal'
import { VacunacionesMensual } from '@/components/SaludAnimal/VacunacionesMensual'
import { todayDate, getWeekStart, addDays, isoDateStr } from '@/components/SaludAnimal/utils'

type CalSubTab = 'semanal' | 'mensual'

interface CalendarioVacunacionesProps {
  animals: AnimalSimple[]
  onAnimalDetail: (a: AnimalSimple) => void
  vaccineRecords?: VacunaRecord[]
  syncKey?: number
}

export function CalendarioVacunaciones({
  animals,
  onAnimalDetail,
  vaccineRecords = [],
}: CalendarioVacunacionesProps) {
  const [subTab, setSubTab] = useState<CalSubTab>('semanal')
  const [weekStart, setWeekStart] = useState<Date>(() => getWeekStart(todayDate()))
  const [monthView, setMonthView] = useState(() => {
    const t = todayDate()
    return { year: t.getFullYear(), month: t.getMonth() }
  })

  const { fechaMin, fechaMax } = useMemo(() => {
    if (subTab === 'semanal') {
      return {
        fechaMin: isoDateStr(weekStart),
        fechaMax: isoDateStr(addDays(weekStart, 6)),
      }
    }
    const { year, month } = monthView
    const pad = (n: number) => String(n).padStart(2, '0')
    return {
      fechaMin: `${year}-${pad(month + 1)}-01`,
      fechaMax: `${year}-${pad(month + 1)}-${pad(new Date(year, month + 1, 0).getDate())}`,
    }
  }, [subTab, weekStart, monthView])

  const { facilityId } = useActiveFacility()
  const animalIdsInScope = useMemo(() => new Set(animals.map((a) => a._uuid)), [animals])
  const records = useMemo(
    () =>
      vaccineRecords.filter((r) => {
        const inCurrentHerdScope = !facilityId || animalIdsInScope.has(r.animalId)
        const inHistoricalScope =
          !facilityId || (r.sede ? r.sede === facilityId : animalIdsInScope.has(r.animalId))
        const p =
          inCurrentHerdScope &&
          r.enHato !== false &&
          !r.proximaAplicada &&
          r.proxima &&
          r.proxima !== '-'
            ? r.proxima.slice(0, 10)
            : null
        const a =
          inHistoricalScope && r.aplicada && r.aplicada !== '-' ? r.aplicada.slice(0, 10) : null
        return (p && p >= fechaMin && p <= fechaMax) || (a && a >= fechaMin && a <= fechaMax)
      }),
    [vaccineRecords, fechaMin, fechaMax, facilityId, animalIdsInScope],
  )

  // ── Navigation ────────────────────────────────────────────────────────────
  const prevWeek = () => setWeekStart((d) => addDays(d, -7))
  const nextWeek = () => setWeekStart((d) => addDays(d, 7))
  const todayWeek = () => setWeekStart(getWeekStart(todayDate()))

  const prevMonth = () =>
    setMonthView(({ year, month }) =>
      month === 0 ? { year: year - 1, month: 11 } : { year, month: month - 1 },
    )
  const nextMonth = () =>
    setMonthView(({ year, month }) =>
      month === 11 ? { year: year + 1, month: 0 } : { year, month: month + 1 },
    )
  const todayMonth = () => {
    const t = todayDate()
    setMonthView({ year: t.getFullYear(), month: t.getMonth() })
  }

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 md:px-5">
        <div className="flex items-center gap-2">
          <Icon name="calendar-days" size={15} className="text-muted-foreground" />
          <h3 className="text-md font-semibold text-foreground">Calendario de Vacunaciones</h3>
        </div>
        <Segmented
          value={subTab}
          onValueChange={(v) => setSubTab(v as CalSubTab)}
          ariaLabel="Vista del calendario"
          className="max-md:w-full"
        >
          <Segment value="semanal">Semanal</Segment>
          <Segment value="mensual">Mensual</Segment>
        </Segmented>
      </div>
      <div key={subTab} className="flex animate-tc-fade-up flex-col gap-3.5 px-4 pt-4 pb-5 md:px-5">
        {subTab === 'semanal' && (
          <VacunacionesSemanal
            weekStart={weekStart}
            records={records}
            animals={animals}
            onPrev={prevWeek}
            onNext={nextWeek}
            onToday={todayWeek}
            onAnimalDetail={onAnimalDetail}
          />
        )}

        {subTab === 'mensual' && (
          <VacunacionesMensual
            monthView={monthView}
            records={records}
            animals={animals}
            onPrev={prevMonth}
            onNext={nextMonth}
            onToday={todayMonth}
            onAnimalDetail={onAnimalDetail}
          />
        )}
      </div>
    </section>
  )
}
