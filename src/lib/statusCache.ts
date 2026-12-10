import { ownerFromToken } from '@/lib/localData'

/**
 * Last known `/billing/status/` of the signed-in user, kept in localStorage so
 * it can be read synchronously: the menu and the route guards decide from the
 * plan and the operation type, and without this a cold start with no
 * connection had no plan to decide from.
 *
 * It belongs to one `<tenant>:<user>` (the token's claims). Another user, or a
 * session that ended, never reads it, and `clearStatusCache` runs on logout.
 */
const KEY = 'tc_status_cache'

interface Stored<T> {
  owner: string
  status: T
}

function currentOwner(): string | null {
  try {
    const token = localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')
    return ownerFromToken(token)
  } catch {
    return null
  }
}

export function readStatusCache<T>(): T | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const stored = JSON.parse(raw) as Stored<T>
    const owner = currentOwner()
    if (!owner || stored.owner !== owner) return null
    return stored.status ?? null
  } catch {
    return null
  }
}

export function writeStatusCache<T>(status: T): void {
  try {
    const owner = currentOwner()
    if (!owner) return
    localStorage.setItem(KEY, JSON.stringify({ owner, status } satisfies Stored<T>))
  } catch {
    // Storage full or blocked: the menu falls back to the live request.
  }
}

export function clearStatusCache(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing to clear.
  }
}
