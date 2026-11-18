// Shared date helpers for SaludAnimal calendar components
import { localToday } from '@/features/salud-animal/doseStatus'

// The local calendar date, not UTC: after 7 pm in Colombia the UTC date is already tomorrow.
// Read on every call so a tab left open past midnight moves to the new day.
export const todayISO = (): string => localToday()
export const todayDate = (): Date => new Date(localToday() + 'T00:00:00')

export type CalBadge = 'overdue' | 'today' | 'soon' | 'future'

export function parseISO(s: string): Date | null {
  if (!s || s === '-') return null
  if (s.includes('T')) {
    const d = new Date(s)
    return isNaN(d.getTime()) ? null : d
  }
  const parts = s.split('-').map(Number)
  if (parts.length < 3) return null
  return new Date(parts[0], parts[1] - 1, parts[2])
}

export function fmtDate(iso: string): string {
  if (!iso || iso === '-') return '-'
  const d = parseISO(iso)
  if (!d) return '-'
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
}

export function fmtShort(iso: string): string {
  const dt = parseISO(iso)
  if (!dt) return '-'
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
  return `${dt.getDate()} ${meses[dt.getMonth()]}`
}

export function daysBetween(iso: string): number | null {
  const dt = parseISO(iso)
  if (!dt) return null
  return Math.round((dt.getTime() - todayDate().getTime()) / 86_400_000)
}

export function calBadge(iso: string): CalBadge {
  const d = daysBetween(iso)
  if (d === null) return 'future'
  if (d < 0) return 'overdue'
  if (d === 0) return 'today'
  if (d <= 3) return 'soon'
  return 'future'
}

export function getWeekStart(d: Date): Date {
  const diff = (d.getDay() + 6) % 7
  const start = new Date(d)
  start.setDate(d.getDate() - diff)
  start.setHours(0, 0, 0, 0)
  return start
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d)
  r.setDate(r.getDate() + n)
  return r
}

/** Local calendar date of `d`; `toISOString` would give the UTC one. */
export function isoDateStr(d: Date): string {
  return localToday(d)
}

export const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]

export const CAL_DAYS_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
