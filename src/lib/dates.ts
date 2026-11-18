const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * Long Spanish date for values coming from the API.
 *
 * Django `DateField`s serialize as `YYYY-MM-DD`, which `new Date()` reads as
 * UTC midnight and renders one day early in Colombia (UTC-5). Those are parsed
 * as local dates instead; full timestamps keep the normal parsing.
 */
export function fmtLongDate(iso: string | null | undefined): string {
  if (!iso) return '-'
  const dateOnly = DATE_ONLY.exec(iso)
  const value = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(iso)
  if (Number.isNaN(value.getTime())) return '-'
  return new Intl.DateTimeFormat('es-CO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(value)
}

const BOGOTA_DAY = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/**
 * Today as `YYYY-MM-DD` in Colombia, whatever time zone the browser is in.
 *
 * The backend rejects a future date against its own "today": `date.today()` in
 * `core/validators.py`, which Django evaluates in `TIME_ZONE = "America/Bogota"`
 * (`config/settings/base.py`). `new Date().toISOString()` is the UTC day
 * instead, one day ahead from 19:00 to 24:00 in Colombia: a form prefilled or
 * capped with it offers a date the backend answers as future.
 */
export function todayInBogota(now: Date = new Date()): string {
  const parts = BOGOTA_DAY.formatToParts(now)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

/** How long ago `iso` was, as the activity feeds say it: "Ahora mismo", "Hace 5 min", "Hace 3h", "Hace 2d". */
export function relativeTime(iso: string, now: number = Date.now()): string {
  const min = Math.floor((now - new Date(iso).getTime()) / 60000)
  if (min < 1) return 'Ahora mismo'
  if (min < 60) return `Hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `Hace ${h}h`
  return `Hace ${Math.floor(h / 24)}d`
}
