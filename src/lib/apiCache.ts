import { useSyncExternalStore } from 'react'
import { db } from '@/lib/db'

/**
 * Read cache of the REST API, the offline support of the screens that are not
 * part of the Dexie/outbox sync (Panel, Sedes, Usuarios, Finanzas, Suscripción,
 * Cultivos, notificaciones).
 *
 * `fetchWithAuth` stores every good JSON answer of a GET here, and when a later
 * GET cannot reach the server it answers with the last stored body instead of
 * failing. The screens do not know the difference: they keep their own loading
 * and error code, and the layout says once, for all of them, that what is on
 * screen is the last saved data (`useStaleData`).
 *
 * Writes are never cached or queued here: those endpoints enforce plan, role
 * and validation rules the sync endpoint does not, so offline they fail with an
 * `OfflineError` whose message tells the user to retry with a connection.
 */

/** Header set on the synthetic response built from the cache. */
export const STALE_HEADER = 'X-TC-Stale'

/** Paths whose answers must never be served from the cache. */
const NEVER_CACHED = [
  /\/sync\//,
  /\/exports?\//,
  /\/export(\/|\?|$)/,
  /\/auth\/(login|refresh|logout)/,
]

/**
 * A request that did not reach the server, with a message that is safe to show.
 * It extends `TypeError` on purpose: `isNetworkError` (offlineMutation) and the
 * sync code recognise a lost connection by that class, and still do.
 */
export class OfflineError extends TypeError {
  constructor(message = OFFLINE_WRITE_MESSAGE) {
    super(message)
    this.name = 'OfflineError'
  }
}

export const OFFLINE_WRITE_MESSAGE =
  'Sin conexión. Esta acción necesita internet: inténtalo de nuevo cuando vuelvas a conectarte.'
export const OFFLINE_NO_DATA_MESSAGE =
  'Sin conexión y todavía no hay datos guardados de esta pantalla. Ábrela una vez con internet.'

/** Path plus query, the same for `/api/v1/x/` and `https://host/api/v1/x/`. */
export function cacheKey(url: string): string {
  try {
    const parsed = new URL(url, 'http://local.invalid')
    return parsed.pathname + parsed.search
  } catch {
    return url
  }
}

export function isCacheable(url: string, method: string): boolean {
  if (method.toUpperCase() !== 'GET') return false
  const key = cacheKey(url)
  return !NEVER_CACHED.some((re) => re.test(key))
}

/** Stores the body of a good JSON answer. Never throws and never blocks the caller. */
export function storeResponse(url: string, res: Response): void {
  if (!res.ok || typeof res.clone !== 'function') return
  const type = res.headers?.get?.('content-type') ?? ''
  if (!type.includes('json')) return
  const key = cacheKey(url)
  res
    .clone()
    .text()
    .then((body) => db.api_cache.put({ key, body, cached_at: new Date().toISOString() }))
    .catch(() => {})
}

/** The last stored answer as a `Response`, or null when there is none. */
export async function readCached(url: string): Promise<Response | null> {
  try {
    const row = await db.api_cache.get(cacheKey(url))
    if (!row) return null
    return new Response(row.body, {
      status: 200,
      headers: { 'Content-Type': 'application/json', [STALE_HEADER]: row.cached_at },
    })
  } catch {
    return null
  }
}

/**
 * Saved answers that describe the session and not a record of a facility. A
 * cold start with no connection needs them to know the user and the plan.
 */
const SESSION_READS = ['/api/v1/auth/users/me/', '/api/v1/billing/status/']

/**
 * Forgets every saved answer that may hold records of a facility, for when the
 * facilities this user may see changed (`pullFromServer` in `lib/sync.ts`): a
 * list, a summary or a history saved under the old scope would keep showing
 * offline what the server no longer lets them read. Everything goes except the
 * session reads; the screens ask again and `warmApiCache` saves the lists anew.
 */
export async function dropFacilityScopedReads(): Promise<void> {
  await db.api_cache.filter((row) => !SESSION_READS.includes(row.key.split('?')[0])).delete()
}

// ---------------------------------------------------------------------------
// "Showing saved data" flag, read by the layout.
// ---------------------------------------------------------------------------

let stale = false
const listeners = new Set<() => void>()

function setStale(next: boolean) {
  if (stale === next) return
  stale = next
  listeners.forEach((l) => l())
}

/** A GET was answered from the cache. */
export function markStale(): void {
  setStale(true)
}

/** A GET reached the server again: what is on screen is current. */
export function markFresh(): void {
  setStale(false)
}

export function isStale(): boolean {
  return stale
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** True while at least one screen is showing the last saved answer. */
export function useStaleData(): boolean {
  return useSyncExternalStore(subscribe, isStale, () => false)
}

/**
 * What `fetchWithAuth` does when the request never reached the server: a GET
 * gets the saved answer (or an error that says there is none), anything else
 * fails with the offline message.
 */
export async function offlineFallback(url: string, method: string): Promise<Response> {
  if (method.toUpperCase() !== 'GET') throw new OfflineError(OFFLINE_WRITE_MESSAGE)
  // The sync endpoint and the exports are never served from the cache.
  if (!isCacheable(url, method)) throw new OfflineError('Sin conexión. Verifica tu red.')
  const cached = await readCached(url)
  if (!cached) throw new OfflineError(OFFLINE_NO_DATA_MESSAGE)
  markStale()
  return cached
}

/**
 * Every saved page of a paginated list, following `next` through the cache.
 * Returns null when the first page was never saved. `fetchAllPages` stores each
 * page under its own url, so this walks the same chain it did.
 */
export async function readCachedList<T>(firstUrl: string): Promise<T[] | null> {
  const all: T[] = []
  let next: string | null = firstUrl
  let first = true
  const seen = new Set<string>()
  while (next && !seen.has(cacheKey(next))) {
    seen.add(cacheKey(next))
    const res = await readCached(next)
    if (!res) return first ? null : all
    first = false
    const data = await res.json()
    all.push(...((Array.isArray(data) ? data : (data.results ?? [])) as T[]))
    next = Array.isArray(data) ? null : (data.next ?? null)
  }
  return all
}
