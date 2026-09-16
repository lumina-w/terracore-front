import { useState, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'
import type { VacunaRecord, AnimalSimple } from '@/features/salud-animal/types'
import { VacCalCard } from './VacCalCard'
import { TODAY_ISO, CAL_DAYS_ES, fmtDate, fmtShort, isoDateStr, addDays, calBadge } from './utils'

interface VacunacionesSemanalProps {
  weekStart: Date
  records: VacunaRecord[]
  animals: AnimalSimple[]
  loading?: boolean
  onPrev: () => void
  onNext: () => void
  onToday: () => void
  onAnimalDetail: (a: AnimalSimple) => void
}

function animalById(id: string, animals: AnimalSimple[]): AnimalSimple {
  return (
    animals.find((a) => a._uuid === id) ?? {
      _uuid: id,
      id: '—',
      nombre: '—',
      especie: '—',
      raza: '—',
      estado: '—',
    }
  )
}

export function VacunacionesSemanal({
  weekStart,
  records,
  animals,
  loading,
  onPrev,
  onNext,
  onToday,
  onAnimalDetail,
}: VacunacionesSemanalProps) {
  const [expandedDay, setExpandedDay] = useState<string | null>(null)

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart],
  )

  const byDate = useMemo(() => {
    const map = new Map<string, VacunaRecord[]>()
    records.forEach((r) => {
      if (!r.proxima || r.proxima === '—') return
      const key = r.proxima.slice(0, 10)
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(r)
    })
    return map
  }, [records])

  return (
    <div>
      {/* Navigation */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-1">
          <button
            onClick={onPrev}
            className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <Icon name="chevron-left" size={15} />
          </button>
          <span className="text-xs font-semibold text-foreground min-w-[160px] text-center select-none">
            {fmtShort(isoDateStr(weekStart))} – {fmtShort(isoDateStr(addDays(weekStart, 6)))}{' '}
            {weekStart.getFullYear()}
          </span>
          <button
            onClick={onNext}
            className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <Icon name="chevron-right" size={15} />
          </button>
        </div>
        <button
          onClick={onToday}
          className="text-xs text-accent hover:underline px-2 py-1 rounded hover:bg-muted transition-colors cursor-pointer"
        >
          Semana actual
        </button>
      </div>

      {/* 7-column grid */}
      <div
        className={cn(
          'grid grid-cols-7 gap-1 sm:gap-2 transition-opacity',
          loading && 'opacity-50 pointer-events-none',
        )}
      >
        {weekDays.map((day, i) => {
          const iso = isoDateStr(day)
          const recs = byDate.get(iso) ?? []
          const isToday = iso === TODAY_ISO
          const badge = recs.length > 0 ? calBadge(iso) : null

          return (
            <div
              key={iso}
              onClick={() => recs.length > 0 && setExpandedDay(iso)}
              className={cn(
                'flex flex-col gap-1.5 rounded-lg border transition-colors',
                'p-1.5 sm:p-2.5',
                isToday ? 'border-primary bg-primary-50' : 'border-border bg-card',
                recs.length > 0 && 'cursor-pointer hover:border-primary/40',
              )}
            >
              {/* Day header */}
              <div className="flex flex-col items-center gap-0.5 pb-1.5 sm:pb-2 border-b border-border shrink-0">
                <span className="text-[9px] sm:text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                  {CAL_DAYS_ES[i]}
                </span>
                <span
                  className={cn(
                    'font-bold rounded-full flex items-center justify-center',
                    'text-xs w-6 h-6 sm:text-sm sm:w-7 sm:h-7',
                    isToday ? 'bg-primary text-primary-foreground' : 'text-foreground',
                  )}
                >
                  {day.getDate()}
                </span>
              </div>

              {/* Dot indicators (mobile) */}
              {recs.length > 0 && (
                <div className="flex flex-wrap gap-0.5 justify-center sm:hidden mt-0.5">
                  {recs.slice(0, 3).map((r) => (
                    <span
                      key={r._uuid}
                      className={cn(
                        'w-1.5 h-1.5 rounded-full',
                        badge === 'overdue'
                          ? 'bg-destructive-600'
                          : badge === 'today'
                            ? 'bg-warning-500'
                            : badge === 'soon'
                              ? 'bg-orange-500'
                              : 'bg-yellow-500',
                      )}
                    />
                  ))}
                  {recs.length > 3 && (
                    <span className="text-[8px] text-muted-foreground leading-none self-center">
                      +{recs.length - 3}
                    </span>
                  )}
                </div>
              )}

              {/* Cards (desktop) — large (non-compact) */}
              {recs.length === 0 ? (
                <p className="text-[10px] text-muted-foreground/40 text-center pt-1 hidden sm:block">
                  —
                </p>
              ) : (
                <div className="hidden sm:flex flex-col gap-2 overflow-y-auto max-h-[280px]">
                  {recs.map((r) => {
                    const a = animalById(r.animalId, animals)
                    return (
                      <VacCalCard
                        key={r._uuid}
                        animalNombre={a.nombre}
                        vacuna={r.vacuna}
                        badge={badge!}
                        onClick={() => onAnimalDetail(a)}
                      />
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Expanded day modal (mobile) */}
      {expandedDay &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-primary-900/40"
            onClick={() => setExpandedDay(null)}
          >
            <div
              className="bg-card rounded-xl shadow-xl w-full max-w-[480px] max-h-[80vh] flex flex-col overflow-hidden animate-tc-fade-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
                <div>
                  <h3 className="text-sm font-bold text-foreground">{fmtDate(expandedDay)}</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {(byDate.get(expandedDay) ?? []).length} vacunación
                    {(byDate.get(expandedDay) ?? []).length !== 1 ? 'es' : ''} programada
                    {(byDate.get(expandedDay) ?? []).length !== 1 ? 's' : ''}
                  </p>
                </div>
                <button
                  onClick={() => setExpandedDay(null)}
                  className="w-8 h-8 flex items-center justify-center rounded-md text-muted-foreground hover:bg-muted transition-colors cursor-pointer"
                >
                  <Icon name="x" size={15} />
                </button>
              </div>
              <div className="p-4 flex flex-col gap-2.5 overflow-y-auto flex-1">
                {(byDate.get(expandedDay) ?? []).map((r) => {
                  const a = animalById(r.animalId, animals)
                  return (
                    <VacCalCard
                      key={r._uuid}
                      animalNombre={a.nombre}
                      vacuna={r.vacuna}
                      badge={calBadge(expandedDay)}
                      onClick={() => {
                        setExpandedDay(null)
                        onAnimalDetail(a)
                      }}
                    />
                  )
                })}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
