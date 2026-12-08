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
 *
 * The payment history is the administrator's (`ADMIN_ONLY`): it is only asked
 * for when the caller says the user is one, so the other roles never request it.
 */
import { db } from '@/lib/db'

type Fetcher = (url: string, options?: RequestInit) => Promise<Response>
type PagesFetcher = <T>(url: string) => Promise<T[]>

const SINGLE = [
  '/api/v1/auth/users/me/',
  '/api/v1/billing/status/',
  '/api/v1/notifications/recent/',
  '/api/v1/notifications/?global=true',
  '/api/v1/notifications/',
  '/api/v1/notifications/preferences/',
]

const ADMIN_ONLY = ['/api/v1/billing/payments/?page=1']

const LISTS = [
  '/api/v1/auth/users/',
  '/api/v1/facilities/permissions/',
  '/api/v1/finance/statements/',
  '/api/v1/inventory/movements/?page_size=500',
]

const STATEMENTS = '/api/v1/finance/statements/'

/**
 * The url Histórico asks for a facility: the same `withFacility` builds, since a
 * saved read is found by its exact path and query (`test/warmCache` pins it).
 */
export function facilityStatementsUrl(facilityId: string): string {
  return `${STATEMENTS}?facility=${encodeURIComponent(facilityId)}`
}

/**
 * Histórico is saved once per scope: `LISTS` has the consolidated history, and
 * each facility the header can pick has its own list under its own url, so one
 * never opens offline showing the other's. Below two pickable facilities there
 * is no picker and only the consolidated url is ever asked (same rule as
 * `canChooseFacility` in the facility context). A facility the account may not
 * see answers 403 and is skipped like any other closed endpoint.
 */
async function facilityStatementLists(): Promise<string[]> {
  try {
    const rows = await db.facilities.toArray()
    const pickable = rows.filter((f) => !f.deleted_at && f.is_active !== false)
    if (pickable.length < 2) return []
    return pickable.map((f) => facilityStatementsUrl(String(f.id)))
  } catch {
    return []
  }
}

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
  { isAdmin = false }: { isAdmin?: boolean } = {},
): Promise<void> {
  if (lastRun !== null && now - lastRun < EVERY_MS) return
  lastRun = now
  const perFacility = await facilityStatementLists()
  await Promise.allSettled([
    ...SINGLE.map((url) => fetch(url)),
    ...(isAdmin ? ADMIN_ONLY : []).map((url) => fetch(url)),
    ...[...LISTS, ...perFacility].map((url) => fetchAllPages(url)),
  ])
}
