/** "$1.250.000", or "-" when there is no amount. */
export function fmtCOP(v?: number | null): string {
  return v != null ? `$${Number(v).toLocaleString('es-CO')}` : '-'
}

/** Whole days from today to `iso` (negative when it is past), both taken at noon. */
export function daysUntil(iso: string, now: Date = new Date()): number {
  const d = new Date(iso.slice(0, 10) + 'T12:00:00')
  const today = new Date(now)
  today.setHours(12, 0, 0, 0)
  return Math.round((d.getTime() - today.getTime()) / 86400000)
}
