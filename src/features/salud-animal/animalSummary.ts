import { parseISO } from '@/features/salud-animal/dates'
import {
  isNextDoseDueWithin,
  isNextDoseExpired,
  localToday,
} from '@/features/salud-animal/doseStatus'
import type { AnimalSimple, VacunaRecord } from '@/features/salud-animal/types'

/** The "Por animal" row of Salud animal: one animal and what its vaccine records add up to. */
export interface AnimalHealthSummary {
  /** Every record of the animal: each one is a vaccine already applied. */
  aplicadas: number
  /** Records whose next dose passed without being given. */
  vencidas: number
  ultima: string | null
  /** Date of the next pending dose, today or later. */
  proxima: string | null
  /** Vaccine of that next dose. */
  proximaVacuna: string | null
  /** Name of the veterinarian of the latest record that has one. */
  responsable: string
  /** The note of the latest record that has one. */
  notas: string
  hasExpired: boolean
  hasDueSoon: boolean
}

export function buildAnimalSummary(
  animal: Pick<AnimalSimple, '_uuid'>,
  historial: VacunaRecord[],
  today: string = localToday(),
  /** Turns the record's `veterinario` (a user id) into the name shown on screen. */
  userName: (id: string) => string = (id) => id,
): AnimalHealthSummary {
  const own = historial.filter((h) => h.animalId === animal._uuid)
  const sorted = [...own].sort((a, b) => (a.aplicada < b.aplicada ? 1 : -1))
  const todayDate = parseISO(today)!
  const next = own
    .filter((h) => !h.proximaAplicada)
    .map((h) => ({ p: h.proxima, d: parseISO(h.proxima), vacuna: h.vacuna }))
    .filter((x) => x.d && x.d >= todayDate)
    .sort((a, b) => a.d!.getTime() - b.d!.getTime())
  const vencidas = own.filter((h) => isNextDoseExpired(h, today)).length
  return {
    aplicadas: own.length,
    vencidas,
    ultima: sorted[0]?.aplicada || null,
    proxima: next[0]?.p || null,
    proximaVacuna: next[0]?.vacuna || null,
    responsable: userName(sorted.find((h) => h.veterinario.trim())?.veterinario ?? ''),
    notas: sorted.find((h) => (h.notas ?? '').trim())?.notas ?? '',
    hasExpired: vencidas > 0,
    hasDueSoon: own.some((h) => isNextDoseDueWithin(h, 30, today)),
  }
}
