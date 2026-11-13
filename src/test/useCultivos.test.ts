import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('./liveQuery')).liveQueryModule())
const facility = vi.hoisted(() => ({ id: null as string | null }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: facility.id,
    facilities: [
      { id: 'f-1', name: 'Finca', type: 'farm', address: '', is_active: true, created_at: '' },
    ],
  }),
}))
const online = vi.hoisted(() => ({ value: true }))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => online.value }))
vi.mock('@/services/auth', () => ({ fetchWithAuth: vi.fn(), getStoredToken: () => null }))

import { db } from '@/lib/db'
import { fetchWithAuth } from '@/services/auth'
import { useCultivos } from '@/hooks/useCultivos'
import type { CropDraft } from '@/features/cultivos/types'
import { jsonResponse, resetFakeDb, type FakeDb } from './fakeDexie'

const fake = db as unknown as FakeDb

function row(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    code: id.toUpperCase(),
    type: 'cereales',
    name: 'Maíz',
    location: 'Lote 1',
    variety: '',
    area_hectares: '1.00',
    planting_date: '2026-01-01',
    status: 'activo',
    facility: null,
    note: '',
    version: 1,
    updated_at: '2026-09-01T00:00:00Z',
    deleted_at: null,
    _dirty: false,
    _synced_at: '2026-09-01T00:00:00Z',
    created_at: '2026-09-01T00:00:00Z',
    ...over,
  }
}

const DRAFT: CropDraft = {
  code: 'CAC-001',
  type: 'bebidas',
  name: 'Cacao',
  location: 'Lote 1',
  variety: 'CCN-51',
  area_hectares: '1.75',
  planting_date: '2026-02-01',
  status: 'activo',
  facility: null,
  note: '',
}

beforeEach(() => {
  resetFakeDb(fake)
  vi.mocked(fetchWithAuth).mockReset()
  facility.id = null
  online.value = true
})
afterEach(() => vi.restoreAllMocks())

describe('useCultivos list', () => {
  it('reads the live crops from Dexie, newest first, and leaves out the deleted ones', async () => {
    await fake.crops.put(row('a', { created_at: '2026-09-01T00:00:00Z' }))
    await fake.crops.put(row('b', { created_at: '2026-09-02T00:00:00Z' }))
    await fake.crops.put(row('gone', { deleted_at: '2026-09-03T00:00:00Z' }))

    const { result } = renderHook(() => useCultivos())

    await waitFor(() => expect(result.current.crops.map((c) => c.id)).toEqual(['b', 'a']))
  })

  it('cuts the list by the facility on screen and by the search filters', async () => {
    await fake.crops.put(row('a', { facility: 'f-1', type: 'bebidas' }))
    await fake.crops.put(row('b', { facility: 'f-2' }))
    await fake.crops.put(row('c', { facility: null }))
    facility.id = 'f-1'

    const { result } = renderHook(() => useCultivos({ type: 'bebidas' }))

    await waitFor(() => expect(result.current.crops.map((c) => c.id)).toEqual(['a']))
  })
})

describe('useCultivos writes', () => {
  it('offline: creates the crop in Dexie and the outbox, stamped with the facility on screen', async () => {
    online.value = false
    facility.id = 'f-1'
    const { result } = renderHook(() => useCultivos())

    await act(async () => {
      await result.current.create(DRAFT)
    })

    expect(fetchWithAuth).not.toHaveBeenCalled()
    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ model: 'crops', operation: 'create' })
    expect(entry.payload).toMatchObject({ code: 'CAC-001', facility: 'f-1' })
    await waitFor(() => expect(result.current.crops).toHaveLength(1))
    expect(result.current.crops[0]).toMatchObject({ code: 'CAC-001', _dirty: true })
  })

  it('offline: edits merge into the row and keep its version in the outbox entry', async () => {
    online.value = false
    await fake.crops.put(row('a', { version: 3 }))
    const { result } = renderHook(() => useCultivos())
    await waitFor(() => expect(result.current.crops).toHaveLength(1))

    await act(async () => {
      await result.current.update('a', { ...DRAFT, code: 'A', note: 'regado' })
    })

    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ model: 'crops', operation: 'update', record_id: 'a' })
    expect(entry.payload).toMatchObject({ note: 'regado', version: 3 })
    await waitFor(() => expect(result.current.crops[0].note).toBe('regado'))
  })

  it('online: a create goes to the API and the server copy lands in Dexie', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(201, { ...row('srv-1', { code: 'CAC-001', type: 'bebidas' }) }),
    )
    const { result } = renderHook(() => useCultivos())

    await act(async () => {
      await result.current.create(DRAFT)
    })

    expect(fetchWithAuth).toHaveBeenCalledWith(
      '/api/v1/crops/',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(await fake.outbox.count()).toBe(0)
    await waitFor(() => expect(result.current.crops.map((c) => c.id)).toEqual(['srv-1']))
  })

  it('a rejection from the server is shown, never queued', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(400, { detail: 'Ya existe un cultivo con este código.' }),
    )
    const { result } = renderHook(() => useCultivos())

    await expect(result.current.create(DRAFT)).rejects.toThrow('Ya existe un cultivo')
    expect(await fake.outbox.count()).toBe(0)
  })

  it('bulkRemove deletes each crop on its own and reports the ones that failed', async () => {
    await fake.crops.put(row('a'))
    await fake.crops.put(row('b'))
    await fake.crops.put(row('c'))
    vi.mocked(fetchWithAuth).mockImplementation(async (url: string) => {
      if (String(url).includes('/b/')) return jsonResponse(403, { detail: 'Sin permiso.' })
      return jsonResponse(204, null)
    })
    const { result } = renderHook(() => useCultivos())
    await waitFor(() => expect(result.current.crops).toHaveLength(3))

    let outcome: Awaited<ReturnType<typeof result.current.bulkRemove>> | undefined
    await act(async () => {
      outcome = await result.current.bulkRemove(['a', 'b', 'c'])
    })

    expect(outcome?.deleted).toEqual(['a', 'c'])
    expect(outcome?.failed.map((f) => f.id)).toEqual(['b'])
    await waitFor(() => expect(result.current.crops.map((c) => c.id)).toEqual(['b']))
  })

  it('offline bulk delete queues one delete per crop', async () => {
    online.value = false
    await fake.crops.put(row('a'))
    await fake.crops.put(row('b'))
    const { result } = renderHook(() => useCultivos())
    await waitFor(() => expect(result.current.crops).toHaveLength(2))

    await act(async () => {
      await result.current.bulkRemove(['a', 'b'])
    })

    const entries = await fake.outbox.toArray()
    expect(entries.map((e) => [e.model, e.operation]).flat()).toEqual([
      'crops',
      'delete',
      'crops',
      'delete',
    ])
    await waitFor(() => expect(result.current.crops).toHaveLength(0))
  })
})
