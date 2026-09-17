import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
}))

import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import {
  FacilityLimitError,
  createFacility,
  deleteFacility,
  getFacilities,
  getFacilityPermissions,
  grantFacilityAccess,
  revokeFacilityAccess,
  updateFacility,
} from '@/features/facilities/facilitiesService'
import type { Facility, FacilityDraft } from '@/features/facilities/types'

const DRAFT: FacilityDraft = {
  name: 'Finca La Esperanza',
  type: 'farm',
  address: 'Km 4',
  is_active: true,
}

const FACILITY: Facility = {
  id: 'f-1',
  name: 'Finca La Esperanza',
  type: 'farm',
  address: 'Km 4',
  is_active: true,
  created_at: '2026-07-24T10:00:00Z',
}

function jsonResponse(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

async function captureError(run: () => Promise<unknown>): Promise<unknown> {
  let caught: unknown
  try {
    await run()
  } catch (e) {
    caught = e
  }
  if (caught === undefined) throw new Error('expected the call to reject')
  return caught
}

function lastCall() {
  const calls = vi.mocked(fetchWithAuth).mock.calls
  return calls[calls.length - 1]
}

describe('facilitiesService', () => {
  beforeEach(() => {
    vi.mocked(fetchWithAuth).mockReset()
    vi.mocked(fetchAllPages).mockReset()
  })

  it('lists facilities through the paginated helper', async () => {
    vi.mocked(fetchAllPages).mockResolvedValue([FACILITY])
    await expect(getFacilities()).resolves.toEqual([FACILITY])
    expect(fetchAllPages).toHaveBeenCalledWith('/api/v1/facilities/')
  })

  it('creates a facility with the draft as body', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(201, FACILITY))
    await expect(createFacility(DRAFT)).resolves.toEqual(FACILITY)

    const [url, init] = lastCall()
    expect(url).toBe('/api/v1/facilities/')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual(DRAFT)
  })

  it('turns the plan cap 400 into a FacilityLimitError carrying the upgrade url', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(400, {
        detail:
          'Alcanzaste el límite de 1 sede en tu plan SEMILLA. Mejora tu plan para agregar más.',
        current_count: 1,
        limit: 1,
        plan: 'SEMILLA',
        upgrade_url: 'https://terracoreapp.co/#precios',
      }),
    )

    const error = (await captureError(() => createFacility(DRAFT))) as FacilityLimitError
    expect(error).toBeInstanceOf(FacilityLimitError)
    expect(error.message).toContain('límite de 1 sede')
    expect(error.currentCount).toBe(1)
    expect(error.limit).toBe(1)
    expect(error.plan).toBe('SEMILLA')
    expect(error.upgradeUrl).toBe('https://terracoreapp.co/#precios')
  })

  it('keeps a plain validation 400 as a plain Error', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(400, {
        name: ['Ya existe una sede con este nombre.'],
      }),
    )

    const error = (await captureError(() => createFacility(DRAFT))) as Error
    expect(error).not.toBeInstanceOf(FacilityLimitError)
    expect(error.message).toBe('Ya existe una sede con este nombre.')
  })

  it('falls back to the status code when the body is not json', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error('not json')
      },
    } as unknown as Response)

    await expect(createFacility(DRAFT)).rejects.toThrow('500')
  })

  it('patches and deletes by id', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(200, FACILITY))
    await updateFacility('f-1', DRAFT)
    expect(lastCall()[0]).toBe('/api/v1/facilities/f-1/')
    expect(lastCall()[1]?.method).toBe('PATCH')

    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(204, null))
    await deleteFacility('f-1')
    expect(lastCall()[0]).toBe('/api/v1/facilities/f-1/')
    expect(lastCall()[1]?.method).toBe('DELETE')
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
