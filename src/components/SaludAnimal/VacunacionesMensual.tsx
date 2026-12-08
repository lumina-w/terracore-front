import { useState, useMemo } from 'react'
import { ModalLayer } from '@/components/molecules/modal-layer'
import { ModalCloseButton } from '@/components/molecules/modal-close'
import { createPortal } from 'react-dom'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { TextAction } from '@/components/ui/text-action'
import { cn } from '@/lib/utils'
import type { VacunaRecord, AnimalSimple } from '@/features/salud-animal/types'
import { VacCalCard } from '@/components/SaludAnimal/VacCalCard'
import {
  todayISO,
  CAL_DAYS_ES,
  MONTH_NAMES_ES,
  fmtDate,
  calBadge,
} from '@/components/SaludAnimal/utils'

interface VacunacionesMensualProps {
  monthView: { year: number; month: number }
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
      id: '-',
      nombre: '-',
      especie: '-',
      raza: '-',
      estado: '-',
    }
  )
}

export function VacunacionesMensual({
  monthView,
  records,
  animals,
  loading,
  onPrev,
  onNext,
  onToday,
  onAnimalDetail,
}: VacunacionesMensualProps) {
  const [expandedDay, setExpandedDay] = useState<string | null>(null)

  const byDate = useMemo(() => {
    const map = new Map<string, VacunaRecord[]>()
    records.forEach((r) => {
      if (!r.proxima || r.proxima === '-') return
      // A next dose already applied is not pending: it is not on the calendar. An
      // unapplied one sits on its day, today or later, or is overdue if it passed.
      if (r.proximaAplicada) return
      // The animal left the herd: that dose will never be given.
      if (r.enHato === false) return
      const key = r.proxima.slice(0, 10)
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(r)
    })
    return map
  }, [records])

  const { year, month } = monthView
  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array(firstDow).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]

  return (
    <div>
      {/* Navigation */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-1">
          <IconButton
            variant="ghost"
            size="sm"
            aria-label="Mes anterior"
            className="border border-border max-md:size-10"
            onClick={onPrev}
          >
            <Icon name="chevron-left" size={14} />
          </IconButton>
          <span className="text-md font-semibold text-foreground min-w-[130px] text-center select-none">
            {MONTH_NAMES_ES[month]} {year}
          </span>
          <IconButton
            variant="ghost"
            size="sm"
            aria-label="Mes siguiente"
            className="border border-border max-md:size-10"
            onClick={onNext}
          >
            <Icon name="chevron-right" size={14} />
          </IconButton>
        </div>
        <TextAction icon={<Icon name="calendar" size={14} />} onClick={onToday}>
          Mes actual
        </TextAction>
      </div>

      {/* Day-of-week headers */}
      <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-1">
        {CAL_DAYS_ES.map((d) => (
          <div
            key={d}
            className="text-center text-[9px] sm:text-2xs font-semibold text-muted-foreground uppercase tracking-[0.06em] py-1 select-none"
          >
            {d}
          </div>
        ))}
      </div>

      {/* Month grid */}
      <div
        className={cn(
          'grid grid-cols-7 gap-1 sm:gap-2 transition-opacity',
          loading && 'opacity-50 pointer-events-none',
        )}
      >
        {cells.map((day, i) => {
          if (day === null) return <div key={`e-${i}`} />
          const mm = String(month + 1).padStart(2, '0')
          const dd = String(day).padStart(2, '0')
          const iso = `${year}-${mm}-${dd}`
          const recs = byDate.get(iso) ?? []
          const isToday = iso === todayISO()
          const badge = recs.length > 0 ? calBadge(iso) : null

          return (
            <div
              key={iso}
              onClick={() => recs.length > 0 && setExpandedDay(iso)}
              className={cn(
                'flex flex-col rounded-xl border transition-colors',
                'p-1 sm:p-2.5',
                'gap-1 sm:gap-1.5',
                isToday ? 'border-primary bg-primary-50' : 'border-border bg-white',
                recs.length > 0 && 'cursor-pointer hover:border-primary/40',
              )}
            >
              {/* Day number */}
              <div className="flex items-center justify-between pb-1 sm:pb-1.5 sm:border-b sm:border-border shrink-0">
                <span
                  className={cn(
                    'font-bold rounded-full flex items-center justify-center',
                    'text-xs w-6 h-6 sm:text-sm sm:w-7 sm:h-7',
                    isToday ? 'bg-primary text-primary-foreground' : 'text-foreground',
                  )}
                >
                  {day}
                </span>
                {recs.length > 0 && (
                  <span className="text-[10px] font-medium text-muted-foreground leading-none hidden sm:block">
                    {recs.length}
                  </span>
                )}
              </div>

              {/* Dot indicators (mobile) */}
              {recs.length > 0 && (
                <div className="flex flex-wrap gap-0.5 justify-center sm:hidden">
                  {recs.slice(0, 3).map((r) => (
                    <span
                      key={r._uuid}
                      className={cn(
                        'w-1.5 h-1.5 rounded-full',
                        badge === 'overdue'
                          ? 'bg-destructive-300'
                          : badge === 'today'
                            ? 'bg-warning-300'
                            : badge === 'soon'
                              ? 'bg-orange-300'
                              : 'bg-border',
                      )}
                    />
                  ))}
                </div>
              )}

              {/* Cards (desktop): compact in month cells */}
              {recs.length === 0 ? (
                <p className="text-[10px] text-muted-foreground/40 text-center pt-1 hidden sm:block">
                  -
                </p>
              ) : (
                <div className="hidden sm:flex flex-col gap-1 overflow-y-auto max-h-[180px]">
                  {recs.map((r) => {
                    const a = animalById(r.animalId, animals)
                    return (
                      <VacCalCard
                        key={r._uuid}
                        animalNombre={a.nombre}
                        vacuna={r.vacuna}
                        badge={badge!}
                        onClick={() => onAnimalDetail(a)}
                        compact
                      />
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Expanded day modal */}
      {expandedDay &&
        createPortal(
          <ModalLayer
            className="z-[70] p-4 bg-primary-900/40"
            onBackdropClick={() => setExpandedDay(null)}
          >
            <div
              className="bg-white rounded-2xl shadow-xl w-full max-w-[480px] max-h-[80vh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
                <div>
                  <h3 className="text-lg font-bold text-foreground">{fmtDate(expandedDay)}</h3>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    {(byDate.get(expandedDay) ?? []).length} vacunación
                    {(byDate.get(expandedDay) ?? []).length !== 1 ? 'es' : ''} programada
                    {(byDate.get(expandedDay) ?? []).length !== 1 ? 's' : ''}
                  </p>
                </div>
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
              <div className="flex justify-end border-t border-border px-5 py-3.5 shrink-0 max-md:[&>button]:flex-1">
                <ModalCloseButton onClick={() => setExpandedDay(null)} />
              </div>
            </div>
          </ModalLayer>,
          document.body,
        )}
    </div>
  )
}
