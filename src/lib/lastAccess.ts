/** What the Usuarios screens show for `last_login` of a user. */

export const NO_ACCESS_TEXT = 'Sin accesos'
export const NOT_SHARED_TEXT = '—'

export type LastAccess = { abs: string; rel: string }

const pad = (n: number) => String(n).padStart(2, '0')

/** Relative text: "ahora mismo", "hace 5 min", "hace 2 h", "hace 3 d", "hace 2 meses". */
export function relativeAccess(diffMs: number): string {
  const min = Math.floor(Math.max(0, diffMs) / 60000)
  if (min < 1) return 'ahora mismo'
  if (min < 60) return `hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `hace ${h} h`
  const d = Math.floor(h / 24)
  if (d < 30) return `hace ${d} d`
  const months = Math.floor(d / 30)
  if (months < 12) return months === 1 ? 'hace 1 mes' : `hace ${months} meses`
  const years = Math.floor(d / 365)
  return years <= 1 ? 'hace 1 año' : `hace ${years} años`
}

/**
 * The instant of the last login in the viewer's local time (`dd/mm/yyyy · hh:mm`)
 * plus the relative text. Null when there is no usable value.
 */
export function formatLastAccess(iso: string | null | undefined, now: Date): LastAccess | null {
  if (!iso) return null
  const dt = new Date(iso)
  if (isNaN(dt.getTime())) return null
  const abs = `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}/${dt.getFullYear()} · ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
  return { abs, rel: relativeAccess(now.getTime() - dt.getTime()) }
}

/** Local calendar day (`YYYY-MM-DD`) of a login instant, for the date-range filter. */
export function localDay(iso: string | null | undefined): string {
  if (!iso) return ''
  const dt = new Date(iso)
  if (isNaN(dt.getTime())) return ''
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`
}

/** Epoch ms of a login instant; 0 when there is none (never signed in sorts first ascending). */
export function accessTime(iso: string | null | undefined): number {
  if (!iso) return 0
  const t = new Date(iso).getTime()
  return isNaN(t) ? 0 : t
}

/** Empty-state text: the reduced directory of non-admins carries no dates at all. */
export function noAccessText(shared: boolean): string {
  return shared ? NO_ACCESS_TEXT : NOT_SHARED_TEXT
}
