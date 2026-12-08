import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('@/test/liveQuery')).liveQueryModule())
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: null,
    facilities: [],
    loading: false,
    setFacilityId: vi.fn(),
    activeFacility: null,
  }),
}))
const online = vi.hoisted(() => ({ value: false }))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => online.value }))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  getStoredToken: () => null,
}))
vi.mock('@/lib/sync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sync')>()),
  pullFromServer: vi.fn(),
}))

import { db } from '@/lib/db'
import { fetchWithAuth } from '@/services/auth'
import { pullFromServer } from '@/lib/sync'
import { readLiveSupplies } from '@/lib/localEffects'
import { useProduccion } from '@/hooks/useProduccion'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'
import type { LoteProd } from '@/features/produccion/types'

const fake = db as unknown as FakeDb
const LOTE = { _uuid: 'b-1', id: 'LCH-001' } as unknown as LoteProd

async function seed() {
  await fake.facilities.put({ id: 'f-1', name: 'Finca', is_active: true, deleted_at: null })
  await fake.supplies.put({
    id: 's-1',
    code: 'INS-1',
    name: 'Sal',
    category: 'alimento',
    unit: 'kg',
    quantity: '6',
    facility: 'f-1',
    deleted_at: null,
  })
  await fake.production_batches.put({
    id: 'b-1',
    batch_code: 'LCH-001',
    product_type: 'leche',
    product: 'Leche',
    date: '2026-11-01',
    unit: 'L',
    facility: 'f-1',
    quantity: '10',
    supplies_used: [{ name: 'Sal', quantity: 4, unit: 'kg', supply_id: 's-1' }],
    status: 'disponible',
    version: 3,
    deleted_at: null,
  })
  await fake.sales.put({ id: 'sale-1', batch: 'b-1', version: 1, deleted_at: null })
  await fake.sales.put({ id: 'sale-other', batch: 'b-2', version: 1, deleted_at: null })
  await fake.expenses.put({ id: 'exp-1', batch: 'b-1', version: 1, deleted_at: null })
  await fake.payments.put({ id: 'pay-1', sale: 'sale-1', expense: null, deleted_at: null })
  await fake.payments.put({ id: 'pay-2', sale: null, expense: 'exp-1', deleted_at: null })
  await fake.batch_movements.put({ id: 'mov-1', batch: 'b-1', deleted_at: null })
  // A sale made offline and not sent yet: the void cancels it.
  await fake.sales.put({ id: 'sale-new', batch: 'b-1', deleted_at: null, _dirty: true })
  await fake.outbox.add({
    model: 'sales',
    operation: 'create',
    record_id: 'sale-new',
    payload: { id: 'sale-new', batch: 'b-1' },
    created_at: '',
  })
}

beforeEach(async () => {
  resetFakeDb(fake)
  vi.mocked(fetchWithAuth).mockReset()
  vi.mocked(pullFromServer).mockReset()
  online.value = false
  await seed()
})

describe('voidBatch', () => {
  it('offline, queues the void and drops its sales, expenses, payments and exits', async () => {
    const { result } = renderHook(() => useProduccion())
    await act(async () => {
      await result.current.voidBatch(LOTE, 'Duplicado')
    })

    expect(fetchWithAuth).not.toHaveBeenCalled()
    const entries = fake.outbox.rows()
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      model: 'production_batches',
      operation: 'update',
      record_id: 'b-1',
      payload: { void_reason: 'Duplicado', version: 3 },
    })
    expect((entries[0].payload as Record<string, unknown>).voided_at).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(fake.production_batches.store.get('b-1')).toMatchObject({ status: 'anulado' })
    expect(fake.sales.rows().map((r) => r.id)).toEqual(['sale-other'])
    expect(fake.expenses.rows()).toEqual([])
    expect(fake.payments.rows()).toEqual([])
    expect(fake.batch_movements.rows()).toEqual([])
    // The supplies come back on this device while the void waits.
    const sal = (await readLiveSupplies()).find((r) => r.id === 's-1')
    expect(Number(sal?.quantity)).toBe(10)
  })

  it('online, posts the void, drops the same records and pulls the stock', async () => {
    online.value = true
    vi.mocked(fetchWithAuth).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 'b-1', status: 'anulado', voided_at: '2026-11-25', version: 4 }),
    } as Response)

    const { result } = renderHook(() => useProduccion())
    await act(async () => {
      await result.current.voidBatch(LOTE, 'Duplicado')
    })

    expect(vi.mocked(fetchWithAuth).mock.calls[0][0]).toBe('/api/v1/production/batches/b-1/void/')
    expect(fake.production_batches.store.get('b-1')).toMatchObject({ status: 'anulado' })
    expect(fake.sales.rows().map((r) => r.id)).toEqual(['sale-other'])
    expect(fake.outbox.rows()).toEqual([])
    expect(pullFromServer).toHaveBeenCalled()
  })

  it('a void the server refuses keeps every record', async () => {
    online.value = true
    vi.mocked(fetchWithAuth).mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ detail: 'No tienes permiso.' }),
      headers: new Headers(),
      clone() {
        return this
      },
    } as unknown as Response)

    const { result } = renderHook(() => useProduccion())
    await expect(result.current.voidBatch(LOTE, 'Duplicado')).rejects.toThrow()

    expect(fake.sales.rows()).toHaveLength(3)
    expect(fake.payments.rows()).toHaveLength(2)
  })
})
