/**
 * Dates of the Salud Animal screens.
 *
 * `applied_at` reaches the client in three shapes, and `new Date()` reads all
 * three as the right instant:
 * - `2026-01-20T08:30:00-05:00` from `/health/vaccines/` and `/sync/`, ISO 8601
 *   with the offset of the backend's zone (the REST endpoint used to print
 *   Bogota time followed by a literal `Z`, five hours off once parsed).
 * - `2026-01-20T08:30:00` from a record created offline and not synced yet,
 *   which is local time, the same wall clock the user typed.
 * - `2026-01-20`, a plain date, read as local midnight instead of UTC midnight.
 */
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

export function fmtDateTime(iso: string): string {
  if (!iso || iso === '-') return '-'
  const d = parseISO(iso)
  if (!d) return '-'
  const date = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
  if (!iso.includes('T')) return date
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return `${date} ${time}`
}
