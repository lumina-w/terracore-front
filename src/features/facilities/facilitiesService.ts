import type { Facility, FacilityDraft, FacilityPermission } from './types'
import { fetchWithAuth, fetchAllPages } from '@/services/auth'

const BASE = '/api/v1/facilities'

/**
 * The 400 the backend returns when the tenant already has as many facilities as
 * its plan allows (trial/semilla 1, profesional 5, enterprise unlimited). It is
 * a distinct type because the UI has to offer the upgrade link, not just show
 * the message.
 */
export class FacilityLimitError extends Error {
  readonly currentCount: number
  readonly limit: number
  readonly plan: string
  readonly upgradeUrl: string

  constructor(body: {
    detail: string
    current_count: number
    limit: number
    plan: string
    upgrade_url: string
  }) {
    super(body.detail)
    this.name = 'FacilityLimitError'
    this.currentCount = body.current_count
    this.limit = body.limit
    this.plan = body.plan
    this.upgradeUrl = body.upgrade_url
  }
}

function isLimitBody(body: unknown): body is ConstructorParameters<typeof FacilityLimitError>[0] {
  if (typeof body !== 'object' || body === null) return false
  const b = body as Record<string, unknown>
  return (
    typeof b.detail === 'string' && typeof b.limit === 'number' && typeof b.upgrade_url === 'string'
  )
}

async function throwApiError(response: Response): Promise<never> {
  let message = String(response.status)
  try {
    const body = await response.json()
    if (response.status === 400 && isLimitBody(body)) throw new FacilityLimitError(body)
    if (typeof body === 'object' && body !== null) {
      const first = Object.values(body)[0]
      message = Array.isArray(first) ? first[0] : String(first)
    }
  } catch (e) {
    if (e instanceof FacilityLimitError) throw e
    /* fall back to the status code */
  }
  throw new Error(message)
}

/**
 * Adds `?facility=` to an API url when a facility is active. With no facility
 * the url is left alone, which is what makes the backend answer consolidated.
 */
export function withFacility(url: string, facilityId: string | null): string {
  if (!facilityId) return url
  return `${url}${url.includes('?') ? '&' : '?'}facility=${encodeURIComponent(facilityId)}`
}

/**
 * The offline-first lists (animals, supplies, tools, production batches) read
 * from Dexie, not from the API, so `withFacility` has nothing to append to.
 * This is the same cut applied locally: it mirrors `?facility=` on the backend,
 * where a record with no facility only shows up in the consolidated view.
 */
export function scopedToFacility<T>(rows: T[], facilityId: string | null): T[] {
  if (!facilityId) return rows
  return rows.filter((r) => String((r as Record<string, unknown>).facility ?? '') === facilityId)
}

export async function getFacilities(): Promise<Facility[]> {
  return fetchAllPages<Facility>(`${BASE}/`)
}

export async function createFacility(draft: FacilityDraft): Promise<Facility> {
  const res = await fetchWithAuth(`${BASE}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draft),
  })
  if (!res.ok) await throwApiError(res)
  return res.json()
}

export async function updateFacility(id: string, draft: FacilityDraft): Promise<Facility> {
  const res = await fetchWithAuth(`${BASE}/${id}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draft),
  })
  if (!res.ok) await throwApiError(res)
  return res.json()
}

export async function deleteFacility(id: string): Promise<void> {
  const res = await fetchWithAuth(`${BASE}/${id}/`, { method: 'DELETE' })
  if (!res.ok) await throwApiError(res)
}

export async function getFacilityPermissions(): Promise<FacilityPermission[]> {
  return fetchAllPages<FacilityPermission>(`${BASE}/permissions/`)
}

/**
 * The endpoint has no update: to change an access you delete it and create it
 * again. `role` is left to the backend default on purpose, see FacilityPermission.
 */
export async function grantFacilityAccess(
  userId: string,
  facilityId: string,
): Promise<FacilityPermission> {
  const res = await fetchWithAuth(`${BASE}/permissions/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user: userId, facility: facilityId }),
  })
  if (!res.ok) await throwApiError(res)
  return res.json()
}

export async function revokeFacilityAccess(permissionId: string): Promise<void> {
  const res = await fetchWithAuth(`${BASE}/permissions/${permissionId}/`, { method: 'DELETE' })
  if (!res.ok) await throwApiError(res)
}
