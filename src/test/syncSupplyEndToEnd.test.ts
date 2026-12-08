import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

// An offline stock adjustment of a supply, a REST edit of the same supply and
// the push of that adjustment, end to end: the hook that makes each change,
// the outbox, the push and the pull, against a server that follows the rules
// of /sync/ and of the REST endpoints (`FakeSupplyServer`).
const online = vi.hoisted(() => ({ value: false }))

vi.mock('dexie-react-hooks', () => ({ useLiveQuery: () => [] }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: null }),
}))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => online.value }))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  getStoredToken: () => null,
}))
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { fetchWithAuth } from '@/services/auth'
import { db } from '@/lib/db'
import { pullFromServer, pushToServer, syncAll } from '@/lib/sync'
import { useInsumos } from '@/hooks/useInsumos'
import { fromBackend } from '@/features/insumos/insumosService'
import type { BackendSupply } from '@/features/insumos/types'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'
import { FakeSupplyServer } from '@/test/fakeSupplyServer'

const fake = db as unknown as FakeDb

let server: FakeSupplyServer

beforeEach(async () => {
  resetFakeDb(fake)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  online.value = false
  server = new FakeSupplyServer()
  server.seed({
    id: 's1',
    code: 'IN-1',
    name: 'Urea',
    category: 'fertilizantes',
    quantity: 10,
    min_quantity: '5.00',
    unit: 'kg',
    supplier: 'Agro',
    nota: 'Inicial',
  })
  vi.mocked(fetchWithAuth).mockReset()
  vi.mocked(fetchWithAuth).mockImplementation(server.fetch)
  // The device starts in sync with the server.
  await pullFromServer(server.fetch)
})

/** The Insumo the screen shows for the local row. */
async function onScreen(id: string) {
  return fromBackend((await fake.supplies.get(id)) as unknown as BackendSupply)
}

async function adjustOffline(tipo: 'entrada' | 'salida', cantidad: number) {
  online.value = false
  const { result } = renderHook(() => useInsumos())
  await result.current.adjust('s1', tipo, cantidad, '')
}

describe('an offline stock adjustment and a REST edit of the same supply', () => {
  it('the adjustment reaches the server once and leaves the fields edited by REST alone', async () => {
    await adjustOffline('entrada', 5)
    // The whole row travels in the entry: name and note as they were.
    const [entry] = await fake.outbox.toArray()
    const queued = entry.payload as Record<string, unknown>
    expect(queued).toMatchObject({ name: 'Urea', nota: 'Inicial', version: 1 })

    // Another device edits the supply over REST: the server moves to version 2.
    server.restPatch('s1', { name: 'Urea 46%', nota: 'Revisada', min_quantity: '8.00' })

    // The old push goes through the conflict path.
    online.value = true
    const result = await syncAll(server.fetch)

    expect(result).toMatchObject({ success: true, conflicts: 1, rejected: 0 })
    expect(server.copy('s1')).toMatchObject({
      name: 'Urea 46%',
      nota: 'Revisada',
      min_quantity: '8.00',
      quantity: '15.00',
      version: 2,
    })
    expect(server.movements).toEqual([{ id: queued.adjustment_id, delta: 5 }])
    expect(await fake.outbox.count()).toBe(0)
    expect(await fake.supplies.get('s1')).toMatchObject({
      name: 'Urea 46%',
      nota: 'Revisada',
      quantity: '15.00',
      version: 2,
      _dirty: false,
    })
  })

  it('a push retried after its answer was lost does not add the adjustment twice', async () => {
    await adjustOffline('salida', 3)
    server.restPatch('s1', { nota: 'Revisada' })

    // The server applies the push, but the answer never reaches the device.
    const lost = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        await server.fetch(url, init)
        throw new TypeError('Failed to fetch')
      }
      return server.fetch(url, init)
    })
    await expect(pushToServer(lost)).rejects.toThrow('Failed to fetch')
    expect(await fake.outbox.count()).toBe(1)

    online.value = true
    await syncAll(server.fetch)

    expect(server.movements.map((m) => m.delta)).toEqual([-3])
    expect(server.copy('s1')).toMatchObject({ nota: 'Revisada', quantity: '7.00' })
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: '7.00', _dirty: false })
    expect(await fake.outbox.count()).toBe(0)
  })

  it('a REST edit made on this device keeps the pending adjustment, which then syncs once', async () => {
    await adjustOffline('entrada', 5)

    online.value = true
    const { result } = renderHook(() => useInsumos())
    await result.current.update({ ...(await onScreen('s1')), nombre: 'Urea 46%' })

    // The edit is on screen and the pending +5 is still counted in the stock.
    expect(await fake.supplies.get('s1')).toMatchObject({
      name: 'Urea 46%',
      quantity: 15,
      _dirty: true,
    })

    await syncAll(server.fetch)

    expect(server.copy('s1')).toMatchObject({
      name: 'Urea 46%',
      nota: 'Inicial',
      quantity: '15.00',
    })
    expect(server.movements.map((m) => m.delta)).toEqual([5])
    expect(await fake.outbox.count()).toBe(0)
    expect(await fake.supplies.get('s1')).toMatchObject({
      name: 'Urea 46%',
      quantity: '15.00',
      _dirty: false,
    })
  })
})

describe('an online edit of a record with a change still in the outbox', () => {
  it('keeps the pending adjustment through the pull, and a later offline one adds up', async () => {
    await adjustOffline('entrada', 5)

    online.value = true
    const { result } = renderHook(() => useInsumos())
    await result.current.update({ ...(await onScreen('s1')), nombre: 'Urea 46%' })

    // The pull brings the server's copy (still 10: the +5 was not pushed yet).
    await pullFromServer(server.fetch)
    expect(await fake.supplies.get('s1')).toMatchObject({
      name: 'Urea 46%',
      quantity: 15,
      _dirty: true,
    })

    // Another +2 offline, on top of the 15 on screen.
    await adjustOffline('entrada', 2)
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: 17 })

    online.value = true
    await syncAll(server.fetch)

    expect(server.copy('s1')).toMatchObject({ name: 'Urea 46%', quantity: '17.00' })
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: '17.00', _dirty: false })
    expect(await fake.outbox.count()).toBe(0)
  })

  it('without a pending change the row takes the answer and is clean, as before', async () => {
    online.value = true
    const { result } = renderHook(() => useInsumos())
    await result.current.update({ ...(await onScreen('s1')), nombre: 'Urea 46%' })

    expect(await fake.supplies.get('s1')).toMatchObject({
      name: 'Urea 46%',
      quantity: '10.00',
      version: 2,
      _dirty: false,
    })
    expect(await fake.outbox.count()).toBe(0)
  })
})

describe('a stock movement made online', () => {
  it('stores the version decrease-stock answers', async () => {
    online.value = true
    const { result } = renderHook(() => useInsumos())
    await result.current.adjust('s1', 'salida', 4, '')

    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: 6, version: 2 })

    // An offline edit made right after goes out on that version: no conflict.
    online.value = false
    const { result: offline } = renderHook(() => useInsumos())
    await offline.current.patchNote('s1', 'Revisar')
    online.value = true
    const synced = await syncAll(server.fetch)

    expect(synced).toMatchObject({ success: true, pushed: 1, conflicts: 0 })
    expect(server.copy('s1')).toMatchObject({ nota: 'Revisar', quantity: '6.00' })
  })

  it('keeps a pending offline adjustment on top of the stock it answers', async () => {
    await adjustOffline('entrada', 5)

    online.value = true
    const { result } = renderHook(() => useInsumos())
    await result.current.adjust('s1', 'salida', 3, '')

    // Server: 10 - 3 = 7. On screen: 7 plus the pending +5.
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: 12, _dirty: true })

    await adjustOffline('entrada', 1)
    online.value = true
    await syncAll(server.fetch)

    expect(server.copy('s1')).toMatchObject({ quantity: '13.00' })
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: '13.00', _dirty: false })
  })
})
