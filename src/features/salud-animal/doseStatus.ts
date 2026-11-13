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

type DoseLike = { proxima: string; proximaAplicada?: boolean | null }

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

/** Not applied and the date has passed. */
export function isNextDoseExpired(r: DoseLike, today: string = localToday()): boolean {
  const p = nextDoseDay(r)
  return !r.proximaAplicada && p !== null && p < today
}

/** Not applied and between today and today + `days` (both included). */
export function isNextDoseDueWithin(
  r: DoseLike,
  days: number,
  today: string = localToday(),
): boolean {
  const p = nextDoseDay(r)
  return !r.proximaAplicada && p !== null && p >= today && p <= addDaysISO(today, days)
}

export function nextDoseState(
  r: DoseLike,
  today: string = localToday(),
  horizonDays = 30,
): NextDoseState {
  if (nextDoseDay(r) === null) return 'sin-fecha'
  if (r.proximaAplicada) return 'aplicada'
  if (isNextDoseExpired(r, today)) return 'vencida'
  if (isNextDoseDueWithin(r, horizonDays, today)) return 'por-vencer'
  return 'pendiente'
}

export const NEXT_DOSE_LABEL: Record<NextDoseState, string> = {
  aplicada: 'Aplicada',
  vencida: 'Vencida',
  'por-vencer': 'Por vencer',
  pendiente: 'Pendiente',
  'sin-fecha': '-',
}
