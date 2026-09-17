const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * Long Spanish date for values coming from the API.
 *
 * Django `DateField`s serialize as `YYYY-MM-DD`, which `new Date()` reads as
 * UTC midnight and renders one day early in Colombia (UTC-5). Those are parsed
 * as local dates instead; full timestamps keep the normal parsing.
 */
export function fmtLongDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const dateOnly = DATE_ONLY.exec(iso)
  const value = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(iso)
  if (Number.isNaN(value.getTime())) return '—'
  return new Intl.DateTimeFormat('es-CO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(value)
}
