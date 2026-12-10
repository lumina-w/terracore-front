import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

// "Dar de baja": the animal leaves the herd without being deleted. Reason, sale
// value and date travel together; a death also marks it fallecido; reverting
// clears the three. All of it works offline through the outbox.
const online = vi.hoisted(() => ({ value: false }))

vi.mock('dexie-react-hooks', () => ({ useLiveQuery: () => [] }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: null }),
}))
vi.mock('@/hooks/useWriteFacility', () => ({
  useWriteFacility: () => (c?: string | null) => c ?? 'f1',
  useStampImportFacility: () => (rows: unknown) => rows,
}))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => online.value }))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  getStoredToken: () => null,
}))
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { db } from '@/lib/db'
import { applyAnimalFilters, useAnimales } from '@/hooks/useAnimales'
import {
  exitPayload,
  fromBackend,
  revertExitPayload,
  toBackend,
} from '@/features/animales/animalesService'
import type { Animal, BackendAnimal } from '@/features/animales/types'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

const ROW = {
  id: 'an-1',
  code: 'BOV-001',
  name: 'Lola',
  type: 'bovino',
  breed: 'Holstein',
  birth_date: '2024-01-10',
  weight_kg: '400',
  health_status: 'sano',
  location: 'Establo',
  facility: 'f1',
  purchase_price: '2500000',
  acquired_at: '2024-03-01',
  deleted_at: null,
  version: 3,
}

beforeEach(async () => {
  resetFakeDb(fake)
  online.value = false
  await fake.animals.put({ ...ROW })
})

describe('exit payloads', () => {
  it('a sale sends reason, value and date together', () => {
    expect(exitPayload({ reason: 'venta', saleValue: 3000000, exitedAt: '2026-09-05' })).toEqual({
      exit_reason: 'venta',
      sale_value: 3000000,
      exited_at: '2026-09-05',
      exit_note: '',
    })
  })

  it('anything but a sale has value 0, and a death also sets fallecido', () => {
    expect(
      exitPayload({ reason: 'otro', saleValue: 999, exitedAt: '2026-09-05', note: ' Se donó ' }),
    ).toEqual({
      exit_reason: 'otro',
      sale_value: 0,
      exited_at: '2026-09-05',
      exit_note: 'Se donó',
    })
    expect(exitPayload({ reason: 'muerte', saleValue: 0, exitedAt: '2026-09-05' })).toMatchObject({
      exit_reason: 'muerte',
      health_status: 'fallecido',
    })
  })

  it('any reason keeps its note', () => {
    expect(
      exitPayload({ reason: 'muerte', saleValue: 0, exitedAt: '2026-09-05', note: ' Rayo ' })
        .exit_note,
    ).toBe('Rayo')
  })

  it('revert clears the exit fields and the note', () => {
    expect(revertExitPayload()).toEqual({
      exit_reason: null,
      sale_value: null,
      exited_at: null,
      exit_note: '',
      health_before_exit: '',
    })
  })

  it('a death keeps the health it had, and reverting it gives that health back', () => {
    expect(
      exitPayload({ reason: 'muerte', saleValue: 0, exitedAt: '2026-09-05' }, 'enfermo'),
    ).toMatchObject({ health_status: 'fallecido', health_before_exit: 'enfermo' })
    expect(
      exitPayload({ reason: 'venta', saleValue: 1, exitedAt: '2026-09-05' }, 'enfermo'),
    ).not.toHaveProperty('health_before_exit')
    expect(
      revertExitPayload({ health_status: 'fallecido', health_before_exit: 'enfermo' }),
    ).toMatchObject({ health_status: 'enfermo', health_before_exit: '' })
    expect(revertExitPayload({ health_status: 'sano' })).not.toHaveProperty('health_status')
  })

  it('reads and sends the acquisition date, and leaves it out when empty', () => {
    const animal = fromBackend(ROW as unknown as BackendAnimal)
    expect(animal.acquired_at).toBe('2024-03-01')
    expect(toBackend(animal).acquired_at).toBe('2024-03-01')
    expect(toBackend({ ...animal, acquired_at: '' }).acquired_at).toBeUndefined()
    expect(toBackend({ ...animal, acquired_at: null }).acquired_at).toBeUndefined()
  })
})

describe('registering an exit without connection', () => {
  it('queues one update with the three fields and reflects it on the row', async () => {
    const { result } = renderHook(() => useAnimales())
    await result.current.registerExit('an-1', {
      reason: 'venta',
      saleValue: 3000000,
      exitedAt: '2026-09-05',
    })

    const row = await fake.animals.get('an-1')
    expect(row).toMatchObject({
      exit_reason: 'venta',
      sale_value: 3000000,
      exited_at: '2026-09-05',
      health_status: 'sano',
      facility: 'f1',
      _dirty: true,
    })
    const [entry, ...rest] = fake.outbox.rows().filter((e) => e.model === 'animals')
    expect(rest).toEqual([])
    expect(entry).toMatchObject({ operation: 'update', record_id: 'an-1' })
    expect(entry.payload).toMatchObject({
      exit_reason: 'venta',
      sale_value: 3000000,
      exited_at: '2026-09-05',
    })
  })

  it('a death marks the animal fallecido on this device too', async () => {
    const { result } = renderHook(() => useAnimales())
    await result.current.registerExit('an-1', {
      reason: 'muerte',
      saleValue: 0,
      exitedAt: '2026-09-06',
    })
    expect(await fake.animals.get('an-1')).toMatchObject({
      exit_reason: 'muerte',
      sale_value: 0,
      health_status: 'fallecido',
    })
  })

  it('reverting clears the exit on the row and queues the null', async () => {
    const { result } = renderHook(() => useAnimales())
    await result.current.registerExit('an-1', {
      reason: 'venta',
      saleValue: 10,
      exitedAt: '2026-09-05',
    })
    await result.current.revertExit('an-1')
    const row = await fake.animals.get('an-1')
    expect(row).toMatchObject({ exit_reason: null, sale_value: null, exited_at: null })
    const entries = fake.outbox.rows().filter((e) => e.model === 'animals')
    expect(entries.at(-1)?.payload).toMatchObject({ exit_reason: null })
  })
})

describe('the list of animals given de baja', () => {
  const rows = [
    { ...ROW, id: 'a', exit_reason: null },
    { ...ROW, id: 'b', exit_reason: 'venta', sale_value: '5', exited_at: '2026-09-01' },
    { ...ROW, id: 'c', exit_reason: 'muerte', health_status: 'fallecido' },
  ] as unknown as BackendAnimal[]

  it('filters ?exited=true and ?exited=false like the REST list', () => {
    expect(applyAnimalFilters(rows, new URLSearchParams('exited=true')).map((r) => r.id)).toEqual([
      'b',
      'c',
    ])
    expect(applyAnimalFilters(rows, new URLSearchParams('exited=false')).map((r) => r.id)).toEqual([
      'a',
    ])
    expect(applyAnimalFilters(rows, new URLSearchParams('')).map((r) => r.id)).toEqual([
      'a',
      'b',
      'c',
    ])
  })
})

describe('Animal type', () => {
  it('keeps the exit fields on the mapped animal', () => {
    const animal: Animal = fromBackend({
      ...ROW,
      exit_reason: 'venta',
      sale_value: '3000000.00',
      exited_at: '2026-09-05',
    } as unknown as BackendAnimal)
    expect(animal).toMatchObject({
      exit_reason: 'venta',
      sale_value: 3000000,
      exited_at: '2026-09-05',
    })
  })
})
