import type { Facility, FacilityPermission } from '@/features/facilities/types'
import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import { ApiError, toApiError } from '@/lib/apiError'
import { readStatusCache } from '@/lib/statusCache'
import { resolvePlanLimit, type PlanLimits } from '@/lib/plan'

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
  /** Plan to upgrade to (`profesional`, `enterprise`), or null when there is none. */
  readonly nextPlan: string | null

  constructor(body: {
    detail: string
    current_count: number
    limit: number
    plan: string
    upgrade_url: string
    next_plan?: string | null
  }) {
    super(body.detail)
    this.name = 'FacilityLimitError'
    this.currentCount = body.current_count
    this.limit = body.limit
    this.plan = body.plan
    this.upgradeUrl = body.upgrade_url
    this.nextPlan = body.next_plan ?? null
  }
}

function isLimitBody(body: unknown): body is ConstructorParameters<typeof FacilityLimitError>[0] {
  if (typeof body !== 'object' || body === null) return false
  const b = body as Record<string, unknown>
  // `code` is the stable key; the shape check keeps answering for a body from
  // before the backend sent it.
  return (
    typeof b.detail === 'string' &&
    (b.code === 'plan_limit_reached' ||
      (typeof b.limit === 'number' && typeof b.upgrade_url === 'string'))
  )
}

async function throwApiError(response: Response): Promise<never> {
  const error = await toApiError(response)
  if (response.status === 400 && isLimitBody(error.body)) throw new FacilityLimitError(error.body)
  throw error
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

/** A facility as Dexie and `/sync/` carry it, in the shape the screens use. */
export function facilityFromRow(row: Record<string, unknown>): Facility {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    type: (row.type ?? 'other') as Facility['type'],
    address: String(row.address ?? ''),
    is_active: row.is_active !== false,
    created_at: typeof row.created_at === 'string' ? row.created_at : '',
    _dirty: row._dirty === true ? true : undefined,
  }
}

/**
 * Turns the 400 `plan_limit_reached` of a create into the `FacilityLimitError`
 * the page opens the upgrade modal with; any other error passes through.
 */
export function toFacilityError(error: unknown): unknown {
  if (error instanceof ApiError && error.status === 400 && isLimitBody(error.body)) {
    return new FacilityLimitError(error.body)
  }
  return error
}

/**
 * The cap check of a creation made without a connection, from the last status
 * the app saw (`limits.facilities`, or the plan table for a status that
 * predates it). The server counts again when the facility syncs: a facility it
 * refuses lands in the rejections tray with the upgrade hint.
 */
export function offlineFacilityLimitError(currentCount: number): FacilityLimitError | null {
  const status = readStatusCache<{
    plan: string
    limits?: Partial<PlanLimits> | null
  }>()
  const cap = resolvePlanLimit(status, 'facilities', currentCount, true)
  if (!cap?.reached || cap.limit === null) return null
  const next = cap.next_plan
  return new FacilityLimitError({
    detail: `Tu plan permite hasta ${cap.limit} ${cap.limit === 1 ? 'sede' : 'sedes'}.`,
    current_count: currentCount,
    limit: cap.limit,
    plan: (status?.plan ?? '').toLowerCase(),
    upgrade_url: '/suscripcion',
    next_plan: next,
  })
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
