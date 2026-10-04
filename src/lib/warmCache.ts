/**
 * Saves the answers of the screens that read the REST API (Usuarios, accesos
 * por sede, Suscripción, notificaciones, historial de movimientos...) while
 * there is a connection, so each one opens offline even if the user never
 * visited it before: the screens read them through the saved GETs of
 * `lib/apiCache.ts`, which only has what was asked for once.
 *
 * Best effort and quiet: an endpoint the role or the plan does not open answers
 * 403 and is skipped, and nothing here ever shows an error. It runs after a
 * successful sync, at most once every `EVERY_MS`.
 */
type Fetcher = (url: string, options?: RequestInit) => Promise<Response>
type PagesFetcher = <T>(url: string) => Promise<T[]>

const SINGLE = [
  '/api/v1/auth/users/me/',
  '/api/v1/billing/status/',
  '/api/v1/notifications/recent/',
  '/api/v1/notifications/?global=true',
  '/api/v1/notifications/',
  '/api/v1/notifications/preferences/',
  '/api/v1/billing/payments/?page=1',
]

const LISTS = [
  '/api/v1/auth/users/',
  '/api/v1/facilities/permissions/',
  '/api/v1/finance/statements/',
  '/api/v1/inventory/movements/?page_size=500',
]

const EVERY_MS = 30 * 60 * 1000
let lastRun: number | null = null

/** Forgets the throttle: the next call warms again (used on login and by tests). */
export function resetWarmCache(): void {
  lastRun = null
}

export async function warmApiCache(
  fetch: Fetcher,
  fetchAllPages: PagesFetcher,
  now: number = Date.now(),
): Promise<void> {
  if (lastRun !== null && now - lastRun < EVERY_MS) return
  lastRun = now
  await Promise.allSettled([
    ...SINGLE.map((url) => fetch(url)),
    ...LISTS.map((url) => fetchAllPages(url)),
  ])
}
