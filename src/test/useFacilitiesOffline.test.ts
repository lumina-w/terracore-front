import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('@/test/liveQuery')).liveQueryModule())
const online = vi.hoisted(() => ({ value: true }))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => online.value }))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  getStoredToken: () => localStorage.getItem('tc_access'),
}))

import { db } from '@/lib/db'
import { fetchWithAuth } from '@/services/auth'
import { useFacilities } from '@/hooks/useFacilities'
import { FacilityLimitError } from '@/features/facilities/facilitiesService'
import { writeStatusCache } from '@/lib/statusCache'
import { TENANT_STATUS_CHANGED } from '@/lib/operation'
import { jsonResponse, resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb
const DRAFT = { name: 'Finca Norte', type: 'farm' as const, address: 'Km 4', is_active: true }

function row(id: string, name: string, over: Record<string, unknown> = {}) {
  return {
    id,
    name,
    type: 'farm',
    address: '',
    is_active: true,
    created_at: '2026-07-01T00:00:00Z',
    version: 1,
    deleted_at: null,
    ...over,
  }
}

function knowPlan(plan: string, limit: number | null, used: number) {
  localStorage.setItem('tc_access', `h.${btoa(JSON.stringify({ user_id: 'u', tenant_id: 't' }))}.s`)
  writeStatusCache({
    plan,
    limits: {
      facilities: {
        limit,
        used,
        remaining: limit === null ? null : Math.max(0, limit - used),
        reached: limit !== null && used >= limit,
        next_plan: plan === 'semilla' ? 'profesional' : null,
      },
    },
  })
}

beforeEach(() => {
  resetFakeDb(fake)
  localStorage.clear()
  online.value = true
  vi.mocked(fetchWithAuth).mockReset()
})
afterEach(() => localStorage.clear())

describe('useFacilities list', () => {
  it('reads the live facilities from Dexie sorted by name, without the deleted ones', async () => {
    await fake.facilities.put(row('f-b', 'Sur'))
    await fake.facilities.put(row('f-a', 'Norte'))
    await fake.facilities.put(row('f-x', 'Vieja', { deleted_at: '2026-08-01T00:00:00Z' }))

    const { result } = renderHook(() => useFacilities())

    await waitFor(() =>
      expect(result.current.facilities.map((f) => f.name)).toEqual(['Norte', 'Sur']),
    )
    expect(result.current.loading).toBe(false)
  })

  it('stays empty and not loading when disabled (no session yet)', () => {
    const { result } = renderHook(() => useFacilities(false))
    expect(result.current.facilities).toEqual([])
    expect(result.current.loading).toBe(false)
  })

  it('flags the ones waiting to sync', async () => {
    await fake.facilities.put(row('f-a', 'Norte', { _dirty: true }))
    const { result } = renderHook(() => useFacilities())
    await waitFor(() => expect(result.current.facilities[0]?._dirty).toBe(true))
  })
})

describe('useFacilities writes offline', () => {
  beforeEach(() => {
    online.value = false
  })

  it('creates a facility in Dexie and the outbox, and asks for the plan counters again', async () => {
    knowPlan('profesional', 5, 1)
    const changed = vi.fn()
    window.addEventListener(TENANT_STATUS_CHANGED, changed)
    const { result } = renderHook(() => useFacilities())

    let created: Awaited<ReturnType<typeof result.current.create>> | undefined
    await act(async () => {
      created = await result.current.create(DRAFT)
    })

    expect(fetchWithAuth).not.toHaveBeenCalled()
    expect(created).toMatchObject({ name: 'Finca Norte', _dirty: true })
    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ model: 'facilities', operation: 'create' })
    expect(entry.payload).toMatchObject({ name: 'Finca Norte', address: 'Km 4', is_active: true })
    await waitFor(() => expect(result.current.facilities).toHaveLength(1))
    expect(changed).toHaveBeenCalled()
    window.removeEventListener(TENANT_STATUS_CHANGED, changed)
  })

  it('checks the cap with the last known limits: a Semilla tenant at its single facility is stopped', async () => {
    knowPlan('semilla', 1, 1)
    await fake.facilities.put(row('f-1', 'Única'))
    const { result } = renderHook(() => useFacilities())
    await waitFor(() => expect(result.current.facilities).toHaveLength(1))

    await expect(result.current.create(DRAFT)).rejects.toBeInstanceOf(FacilityLimitError)
    expect(await fake.outbox.count()).toBe(0)
  })

  it('counts the facilities created offline against the cap, not the count the server last served', async () => {
    knowPlan('profesional', 5, 3)
    for (const n of [1, 2, 3, 4, 5]) await fake.facilities.put(row(`f-${n}`, `Sede ${n}`))
    const { result } = renderHook(() => useFacilities())
    await waitFor(() => expect(result.current.facilities).toHaveLength(5))

    await expect(result.current.create(DRAFT)).rejects.toMatchObject({ nextPlan: null, limit: 5 })
  })

  it('does not stop a plan without cap, nor a device that knows nothing yet', async () => {
    knowPlan('enterprise', null, 9)
    const { result } = renderHook(() => useFacilities())
    await act(async () => {
      await result.current.create(DRAFT)
    })
    expect(await fake.outbox.count()).toBe(1)
  })

  it('activates and deactivates: an edit merged into the row, with the version it had', async () => {
    await fake.facilities.put(row('f-1', 'Norte', { version: 4 }))
    const { result } = renderHook(() => useFacilities())
    await waitFor(() => expect(result.current.facilities).toHaveLength(1))

    await act(async () => {
      await result.current.update('f-1', { ...DRAFT, name: 'Norte', is_active: false })
    })

    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ operation: 'update', record_id: 'f-1' })
    expect(entry.payload).toMatchObject({ is_active: false, version: 4 })
    await waitFor(() => expect(result.current.facilities[0].is_active).toBe(false))
  })

  it('deletes: gone from the list at once and a delete queued', async () => {
    await fake.facilities.put(row('f-1', 'Norte'))
    const { result } = renderHook(() => useFacilities())
    await waitFor(() => expect(result.current.facilities).toHaveLength(1))

    await act(async () => {
      await result.current.remove('f-1')
    })

    expect((await fake.outbox.toArray())[0]).toMatchObject({
      model: 'facilities',
      operation: 'delete',
    })
    await waitFor(() => expect(result.current.facilities).toHaveLength(0))
  })

  it('a facility created and deleted before it synced is never sent', async () => {
    const { result } = renderHook(() => useFacilities())
    let id = ''
    await act(async () => {
      id = (await result.current.create(DRAFT)).id
    })
    await act(async () => {
      await result.current.remove(id)
    })
    expect(await fake.outbox.count()).toBe(0)
  })
})

describe('useFacilities writes online', () => {
  it('turns the plan cap 400 into the error the page opens the upgrade modal with', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(400, {
        detail: 'Alcanzaste el límite de 1 sede.',
        code: 'plan_limit_reached',
        current_count: 1,
        limit: 1,
        plan: 'semilla',
        upgrade_url: '/suscripcion',
        next_plan: 'profesional',
      }),
    )
    const { result } = renderHook(() => useFacilities())

    const error = await result.current.create(DRAFT).catch((e) => e)

    expect(error).toBeInstanceOf(FacilityLimitError)
    expect(error.nextPlan).toBe('profesional')
    expect(await fake.outbox.count()).toBe(0)
  })

  it('stores the server copy of a create', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(201, row('srv-1', 'Finca Norte')))
    const { result } = renderHook(() => useFacilities())

    await act(async () => {
      await result.current.create(DRAFT)
    })

    await waitFor(() => expect(result.current.facilities.map((f) => f.id)).toEqual(['srv-1']))
    expect(await fake.outbox.count()).toBe(0)
  })
})
