import { useState, useEffect, useCallback } from 'react'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'
import type { AnimalSimple } from '@/features/salud-animal/types'
import type { VacunaRecord } from '@/features/salud-animal/types'
import { getDosisCalendario } from '@/features/salud-animal/saludService'
import { VacunacionesSemanal } from './VacunacionesSemanal'
import { VacunacionesMensual } from './VacunacionesMensual'
import {
  TODAY, getWeekStart, addDays, isoDateStr,
} from './utils'

type CalSubTab = 'semanal' | 'mensual'

interface CalendarioVacunacionesProps {
  animals: AnimalSimple[]
  onAnimalDetail: (a: AnimalSimple) => void
  /** Increment to trigger a data re-fetch (e.g. after registering a vaccine) */
  syncKey?: number
}

export function CalendarioVacunaciones({
  animals,
  onAnimalDetail,
  syncKey = 0,
}: CalendarioVacunacionesProps) {
  const [subTab, setSubTab]       = useState<CalSubTab>('semanal')
  const [weekStart, setWeekStart] = useState<Date>(() => getWeekStart(TODAY))
  const [monthView, setMonthView] = useState({ year: TODAY.getFullYear(), month: TODAY.getMonth() })
  const [records, setRecords]     = useState<VacunaRecord[]>([])
  const [loading, setLoading]     = useState(false)

  /** Compute current view date range */
  const getRange = useCallback((): { fechaMin: string; fechaMax: string } => {
    if (subTab === 'semanal') {
      return {
        fechaMin: isoDateStr(weekStart),
        fechaMax: isoDateStr(addDays(weekStart, 6)),
      }
    }
    const { year, month } = monthView
    const fechaMin = `${year}-${String(month + 1).padStart(2, '0')}-01`
    const lastDay  = new Date(year, month + 1, 0).getDate()
    const fechaMax = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
    return { fechaMin, fechaMax }
  }, [subTab, weekStart, monthView])

  /** Fetch doses for the visible window */
  useEffect(() => {
    let cancelled = false
    const { fechaMin, fechaMax } = getRange()
    setLoading(true)
    getDosisCalendario(fechaMin, fechaMax)
      .then(data => { if (!cancelled) setRecords(data) })
      .catch(() => { if (!cancelled) setRecords([]) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [getRange, syncKey])

  // ── Navigation ────────────────────────────────────────────────────────────
  const prevWeek  = () => setWeekStart(d => addDays(d, -7))
  const nextWeek  = () => setWeekStart(d => addDays(d, 7))
  const todayWeek = () => setWeekStart(getWeekStart(TODAY))

  const prevMonth  = () => setMonthView(({ year, month }) =>
    month === 0 ? { year: year - 1, month: 11 } : { year, month: month - 1 })
  const nextMonth  = () => setMonthView(({ year, month }) =>
    month === 11 ? { year: year + 1, month: 0 } : { year, month: month + 1 })
  const todayMonth = () => setMonthView({ year: TODAY.getFullYear(), month: TODAY.getMonth() })

  // ── Tab styles ─────────────────────────────────────────────────────────────
  const subTabCls = (t: CalSubTab) => cn(
    'px-3 py-1.5 text-xs font-semibold border-b-2 -mb-px transition-colors cursor-pointer whitespace-nowrap',
    subTab === t
      ? 'border-primary text-primary'
      : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border',
  )

  return (
    <section className="pt-6 border-t border-border">
      {/* Section heading */}
      <div className="flex items-center gap-2 mb-4">
        <Icon name="calendar-days" size={15} className="text-muted-foreground" />
        <h3 className="text-sm font-semibold text-foreground">Calendario de Vacunaciones</h3>
        {loading && (
          <span className="ml-auto text-[10px] text-muted-foreground animate-pulse">Actualizando…</span>
        )}
      </div>

      {/* Sub-tabs */}
      <div className="flex border-b border-border mb-4">
        <button className={subTabCls('semanal')} onClick={() => setSubTab('semanal')}>
          Semanal
        </button>
        <button className={subTabCls('mensual')} onClick={() => setSubTab('mensual')}>
          Mensual
        </button>
      </div>

      {subTab === 'semanal' && (
        <VacunacionesSemanal
          weekStart={weekStart}
          records={records}
          animals={animals}
          loading={loading}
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
          loading={loading}
          onPrev={prevMonth}
          onNext={nextMonth}
          onToday={todayMonth}
          onAnimalDetail={onAnimalDetail}
        />
      )}
    </section>
  )
}
