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
  fmtDate,
  fmtShort,
  isoDateStr,
  addDays,
  calBadge,
} from '@/components/SaludAnimal/utils'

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
      id: '-',
      nombre: '-',
      especie: '-',
      raza: '-',
      estado: '-',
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

  return (
    <div>
      {/* Navigation */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-1">
          <IconButton
            variant="ghost"
            size="sm"
            aria-label="Semana anterior"
            className="border border-border max-md:size-10"
            onClick={onPrev}
          >
            <Icon name="chevron-left" size={14} />
          </IconButton>
          <span className="text-md font-semibold text-foreground min-w-[160px] text-center select-none">
            {fmtShort(isoDateStr(weekStart))} – {fmtShort(isoDateStr(addDays(weekStart, 6)))}{' '}
            {weekStart.getFullYear()}
          </span>
          <IconButton
            variant="ghost"
            size="sm"
            aria-label="Semana siguiente"
            className="border border-border max-md:size-10"
            onClick={onNext}
          >
            <Icon name="chevron-right" size={14} />
          </IconButton>
        </div>
        <TextAction icon={<Icon name="calendar" size={14} />} onClick={onToday}>
          Semana actual
        </TextAction>
      </div>

      {/* Day list (mobile) */}
      <div
        className={cn(
          'flex flex-col gap-2.5 md:hidden transition-opacity',
          loading && 'opacity-50 pointer-events-none',
        )}
      >
        {weekDays.map((day, i) => {
          const iso = isoDateStr(day)
          const recs = byDate.get(iso) ?? []
          const isToday = iso === todayISO()
          return (
            <div
              key={iso}
              className={cn(
                'flex gap-3 rounded-xl border px-3 py-2.5',
                isToday ? 'border-primary bg-primary-50' : 'border-border bg-white',
              )}
            >
              <div className="flex w-10 shrink-0 flex-col items-center gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                  {CAL_DAYS_ES[i]}
                </span>
                <span
                  className={cn(
                    'flex size-[30px] items-center justify-center rounded-full text-md font-bold',
                    isToday ? 'bg-primary text-primary-foreground' : 'text-foreground',
                  )}
                >
                  {day.getDate()}
                </span>
              </div>
              <div className="flex flex-1 flex-col justify-center gap-1.5">
                {recs.length === 0 ? (
                  <span className="text-xs text-placeholder">Sin vacunas programadas</span>
                ) : (
                  recs.map((r) => {
                    const a = animalById(r.animalId, animals)
                    return (
                      <VacCalCard
                        key={r._uuid}
                        animalNombre={a.nombre}
                        vacuna={r.vacuna}
                        badge={calBadge(iso)}
                        onClick={() => onAnimalDetail(a)}
                      />
                    )
                  })
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* 7-column grid */}
      <div
        className={cn(
          'hidden md:grid grid-cols-7 gap-2 transition-opacity',
          loading && 'opacity-50 pointer-events-none',
        )}
      >
        {weekDays.map((day, i) => {
          const iso = isoDateStr(day)
          const recs = byDate.get(iso) ?? []
          const isToday = iso === todayISO()
          const badge = recs.length > 0 ? calBadge(iso) : null

          return (
            <div
              key={iso}
              onClick={() => recs.length > 0 && setExpandedDay(iso)}
              className={cn(
                'flex min-h-[200px] flex-col gap-2 rounded-xl border p-2.5 transition-colors',
                isToday ? 'border-primary bg-primary-50' : 'border-border bg-white',
                recs.length > 0 && 'cursor-pointer hover:border-primary/40',
              )}
            >
              {/* Day header */}
              <div className="flex items-center justify-between pb-2 border-b border-border shrink-0">
                <span className="text-2xs font-semibold text-muted-foreground uppercase tracking-[0.06em]">
                  {CAL_DAYS_ES[i]}
                </span>
                <span
                  className={cn(
                    'font-bold rounded-full flex items-center justify-center',
                    'text-sm size-7',
                    isToday ? 'bg-primary text-primary-foreground' : 'text-foreground',
                  )}
                >
                  {day.getDate()}
                </span>
              </div>

              {/* Cards */}
              {recs.length === 0 ? (
                <p className="text-[10px] text-muted-foreground/40 text-center pt-1">-</p>
              ) : (
                <div className="flex flex-col gap-2 overflow-y-auto max-h-[280px]">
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
