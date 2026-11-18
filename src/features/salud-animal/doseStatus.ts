/**
 * The two dates of a vaccine record and their independent states.
 *
 * 1. The applied dose (`aplicada`, never in the future) with its outcome
 *    (`resultado`: exitoso or reacción adversa).
 * 2. The next dose (`proxima`, `expires_at` in the backend) with its own state:
 *    `proximaAplicada` says it was already given. Overdue, due soon and the
 *    KPIs all come from the next-dose date and that flag, never from the
 *    outcome of the first dose.
 *
 * Mirrors the backend: expired = not applied and expires_at < today; due soon =
 * not applied and today <= expires_at <= today + 30. "Today" is the local date
 * (not UTC), so it also works offline from Dexie.
 */
export type NextDoseState = 'aplicada' | 'vencida' | 'por-vencer' | 'pendiente' | 'sin-fecha'

/**
 * `enHato: false` marks a record whose animal left the herd (given de baja,
 * dead or deleted): its next dose is never given, so it is neither expired nor
 * due soon, the same rule as the backend's `VaccineRecord.animal_in_herd`.
 */
type DoseLike = { proxima: string; proximaAplicada?: boolean | null; enHato?: boolean }

const pad = (n: number) => String(n).padStart(2, '0')

/** Local calendar date as YYYY-MM-DD. */
export function localToday(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** `iso` plus `n` days, as YYYY-MM-DD (local calendar, no UTC shift). */
export function addDaysISO(iso: string, n: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  const dt = new Date(y, m - 1, d + n)
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`
}

/** The day of the next dose, or null when there is none. */
export function nextDoseDay(r: DoseLike): string | null {
  const p = (r.proxima ?? '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(p) ? p : null
}

function datePassed(r: DoseLike, today: string): boolean {
  const p = nextDoseDay(r)
  return !r.proximaAplicada && p !== null && p < today
}

function dateWithin(r: DoseLike, days: number, today: string): boolean {
  const p = nextDoseDay(r)
  return !r.proximaAplicada && p !== null && p >= today && p <= addDaysISO(today, days)
}

/** Not applied, the date has passed and the animal is still in the herd. */
export function isNextDoseExpired(r: DoseLike, today: string = localToday()): boolean {
  return r.enHato !== false && datePassed(r, today)
}

/** Not applied, between today and today + `days` (both included), animal in the herd. */
export function isNextDoseDueWithin(
  r: DoseLike,
  days: number,
  today: string = localToday(),
): boolean {
  return r.enHato !== false && dateWithin(r, days, today)
}

/** The state of the date itself, shown on the record even once its animal left the herd. */
export function nextDoseState(
  r: DoseLike,
  today: string = localToday(),
  horizonDays = 30,
): NextDoseState {
  if (nextDoseDay(r) === null) return 'sin-fecha'
  if (r.proximaAplicada) return 'aplicada'
  if (datePassed(r, today)) return 'vencida'
  if (dateWithin(r, horizonDays, today)) return 'por-vencer'
  return 'pendiente'
}

export const NEXT_DOSE_LABEL: Record<NextDoseState, string> = {
  aplicada: 'Aplicada',
  vencida: 'Vencida',
  'por-vencer': 'Por vencer',
  pendiente: 'Pendiente',
  'sin-fecha': '-',
}

/** The next dose still needs attention: overdue, or due within `days`. An applied one never does. */
export function isNextDoseAlert(r: DoseLike, days = 30, today: string = localToday()): boolean {
  return isNextDoseExpired(r, today) || isNextDoseDueWithin(r, days, today)
}
