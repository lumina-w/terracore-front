import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  getStoredToken: () => localStorage.getItem('tc_access'),
}))

import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import {
  FacilityLimitError,
  facilityFromRow,
  getFacilityPermissions,
  grantFacilityAccess,
  offlineFacilityLimitError,
  revokeFacilityAccess,
  toFacilityError,
} from '@/features/facilities/facilitiesService'
import { ApiError } from '@/lib/apiError'
import { writeStatusCache } from '@/lib/statusCache'

function jsonResponse(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

function lastCall() {
  const calls = vi.mocked(fetchWithAuth).mock.calls
  return calls[calls.length - 1]
}

/** A `<tenant>:<user>` token so the saved status has an owner to belong to. */
function saveStatus(status: Record<string, unknown>) {
  const claims = btoa(JSON.stringify({ user_id: 'u-1', tenant_id: 't-1' }))
  localStorage.setItem('tc_access', `h.${claims}.s`)
  writeStatusCache(status)
}

function LIMIT(plan: string, limit: number | null, used: number) {
  return {
    limit,
    used,
    remaining: limit === null ? null : Math.max(0, limit - used),
    reached: limit !== null && used >= limit,
    next_plan: plan === 'semilla' ? 'profesional' : plan === 'profesional' ? 'enterprise' : null,
  }
}

describe('facility limit errors', () => {
  beforeEach(() => localStorage.clear())

  const LIMIT_BODY = {
    detail: 'Alcanzaste el límite de 1 sede en tu plan SEMILLA. Mejora tu plan para agregar más.',
    current_count: 1,
    limit: 1,
    plan: 'SEMILLA',
    upgrade_url: 'https://terracoreapp.co/#precios',
  }

  it('turns the plan cap 400 into a FacilityLimitError carrying the upgrade url', () => {
    const error = toFacilityError(new ApiError(400, LIMIT_BODY.detail, LIMIT_BODY))
    expect(error).toBeInstanceOf(FacilityLimitError)
    const limit = error as FacilityLimitError
    expect(limit.message).toContain('límite de 1 sede')
    expect(limit.currentCount).toBe(1)
    expect(limit.limit).toBe(1)
    expect(limit.plan).toBe('SEMILLA')
    expect(limit.upgradeUrl).toBe('https://terracoreapp.co/#precios')
  })

  it('keeps a plain validation 400 and any other error as they are', () => {
    const plain = new ApiError(400, 'Ya existe una sede con este nombre.', {
      name: ['Ya existe una sede con este nombre.'],
    })
    expect(toFacilityError(plain)).toBe(plain)
    const other = new Error('x')
    expect(toFacilityError(other)).toBe(other)
  })

  it('the cap of a creation made offline comes from the last known limits', () => {
    saveStatus({ plan: 'semilla', limits: { facilities: LIMIT('semilla', 1, 1) } })
    const blocked = offlineFacilityLimitError(1)
    expect(blocked).toBeInstanceOf(FacilityLimitError)
    expect(blocked?.limit).toBe(1)
    expect(blocked?.nextPlan).toBe('profesional')
  })

  it('counts the facilities on this device, not the served count, when checking offline', () => {
    saveStatus({ plan: 'profesional', limits: { facilities: LIMIT('profesional', 5, 2) } })
    // The server said 2 used, but this device already holds 5 (3 created offline).
    expect(offlineFacilityLimitError(5)).toBeInstanceOf(FacilityLimitError)
    expect(offlineFacilityLimitError(2)).toBeNull()
  })

  it('does not block when the plan has no cap or nothing is known yet', () => {
    expect(offlineFacilityLimitError(9)).toBeNull()
    saveStatus({ plan: 'enterprise', limits: { facilities: LIMIT('enterprise', null, 9) } })
    expect(offlineFacilityLimitError(9)).toBeNull()
  })
})

describe('facilityFromRow', () => {
  it('reads a Dexie row and flags the ones waiting to sync', () => {
    expect(
      facilityFromRow({
        id: 'f-1',
        name: 'La Esperanza',
        type: 'farm',
        address: null,
        _dirty: true,
      }),
    ).toMatchObject({ id: 'f-1', address: '', is_active: true, _dirty: true })
    expect(facilityFromRow({ id: 'f-2', name: 'x', is_active: false })).toMatchObject({
      is_active: false,
      _dirty: undefined,
    })
  })
})

describe('facility permissions', () => {
  beforeEach(() => {
    vi.mocked(fetchWithAuth).mockReset()
    vi.mocked(fetchAllPages).mockReset()
  })

  it('lists permissions', async () => {
    vi.mocked(fetchAllPages).mockResolvedValue([])
    await getFacilityPermissions()
    expect(fetchAllPages).toHaveBeenCalledWith('/api/v1/facilities/permissions/')
  })

  it('grants access without sending a role, which the backend does not enforce yet', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(201, {
        id: 'p-1',
        user: 'u-1',
        facility: 'f-1',
        created_at: '2026-07-24T10:00:00Z',
      }),
    )

    await grantFacilityAccess('u-1', 'f-1')

    const [url, init] = lastCall()
    expect(url).toBe('/api/v1/facilities/permissions/')
    expect(init?.method).toBe('POST')
    const body = JSON.parse(String(init?.body))
    expect(body).toEqual({ user: 'u-1', facility: 'f-1' })
    expect(body).not.toHaveProperty('role')
  })

  it('revokes access by permission id', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(204, null))
    await revokeFacilityAccess('p-1')
    expect(lastCall()[0]).toBe('/api/v1/facilities/permissions/p-1/')
    expect(lastCall()[1]?.method).toBe('DELETE')
  })

  it('surfaces the duplicate-access error from the backend', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(400, {
        detail: 'Este usuario ya tiene acceso a esta sede.',
      }),
    )
    await expect(grantFacilityAccess('u-1', 'f-1')).rejects.toThrow(
      'Este usuario ya tiene acceso a esta sede.',
    )
  })
})
