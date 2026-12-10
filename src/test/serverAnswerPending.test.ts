import { describe, it, expect, vi, beforeEach } from 'vitest'

// What the server answers to a write made online, stored over a row whose
// offline change still waits in the outbox (`applyServerAnswer`).
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  getStoredToken: () => null,
}))

import { fetchWithAuth } from '@/services/auth'
import { db } from '@/lib/db'
import { addToOutbox } from '@/lib/outbox'
import { offlineMutation } from '@/lib/offlineMutation'
import { adjustStock, invertStockMovement } from '@/features/insumos/insumosService'
import { jsonResponse, resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

beforeEach(() => {
  resetFakeDb(fake)
  vi.mocked(fetchWithAuth).mockReset()
})

/** An offline edit as `queueLocally` makes it: outbox first, then the row. */
async function editOffline(
  model: 'animals' | 'supplies',
  id: string,
  fields: Record<string, unknown>,
) {
  await addToOutbox(model, 'update', id, { id, ...fields })
  const row = await fake[model].get(id)
  await fake[model].put({ ...row, ...fields, _dirty: true })
}

function editOnline(id: string, body: Record<string, unknown>, answer: Record<string, unknown>) {
  return offlineMutation({
    model: 'animals',
    operation: 'update',
    record_id: id,
    payload: { id, ...body },
    apiCall: async () => jsonResponse(200, answer),
    isOnline: true,
  })
}

describe('an online edit of a record with an offline edit pending', () => {
  it('lets the answer win and settles the entry when the server moved past it', async () => {
    await fake.animals.put({ id: 'a1', name: 'Lola', breed: 'Criollo', version: 2 })
    await editOffline('animals', 'a1', { breed: 'Holstein' })

    await editOnline(
      'a1',
      { name: 'Lolita' },
      { id: 'a1', name: 'Lolita', breed: 'Criollo', version: 3 },
    )

    // The push would lose it anyway: its version 2 is behind the server's 3.
    expect(await fake.outbox.count()).toBe(0)
    expect(await fake.animals.get('a1')).toMatchObject({
      name: 'Lolita',
      breed: 'Criollo',
      version: 3,
      _dirty: false,
    })
  })

  it('keeps the entry and the edit on screen when the server did not move its version', async () => {
    // An older backend, whose REST update leaves `version` as it was.
    await fake.animals.put({ id: 'a1', name: 'Lola', breed: 'Criollo', version: 2 })
    await editOffline('animals', 'a1', { breed: 'Holstein' })

    await editOnline(
      'a1',
      { name: 'Lolita' },
      { id: 'a1', name: 'Lolita', breed: 'Criollo', version: 2 },
    )

    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toEqual({ id: 'a1', breed: 'Holstein', version: 2 })
    expect(await fake.animals.get('a1')).toMatchObject({
      name: 'Lolita',
      breed: 'Holstein',
      version: 2,
      _dirty: true,
    })
  })
})

describe('a stock movement made online on a supply with an offline edit pending', () => {
  it('stores the stock and keeps a pending edit that is not a stock adjustment', async () => {
    await fake.supplies.put({ id: 's1', name: 'Urea', nota: 'Vieja', quantity: 10, version: 1 })
    await editOffline('supplies', 's1', { nota: 'Revisar' })
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(200, { cantidad_anterior: 10, cantidad_nueva: 6, version: 2, movement: null }),
    )

    await adjustStock('s1', 'salida', 4, '')

    // The answer carries the stock, not the record: the note stays queued for
    // the push and the pull to settle against a whole copy.
    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toEqual({ id: 's1', nota: 'Revisar', version: 1 })
    expect(await fake.supplies.get('s1')).toMatchObject({
      nota: 'Revisar',
      quantity: 6,
      version: 1,
      _dirty: true,
    })
  })

  it('rebases a pending adjustment on the stock and the version an entrada answers', async () => {
    await fake.supplies.put({ id: 's1', name: 'Urea', quantity: 10, version: 1 })
    await addToOutbox('supplies', 'update', 's1', {
      id: 's1',
      quantity: 15,
      quantity_base: 10,
      adjustment_id: 'adj-1',
    })
    await fake.supplies.update('s1', { quantity: 15 })
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(200, { supply: { id: 's1', name: 'Urea', quantity: '12.00', version: 2 } }),
    )

    // An entrada answers the whole supply: past the entry's version, only the
    // relative +5 stays, now on the 12 the server has and on its version.
    await adjustStock('s1', 'entrada', 2, '')

    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toEqual({
      id: 's1',
      quantity: 17,
      quantity_base: 12,
      adjustment_id: 'adj-1',
      version: 2,
    })
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: 17, version: 2, _dirty: true })
  })

  it('rebases a pending adjustment on the stock a reversal answers, which has no version', async () => {
    await fake.supplies.put({ id: 's1', name: 'Urea', quantity: 10, version: 1 })
    await addToOutbox('supplies', 'update', 's1', {
      id: 's1',
      quantity: 15,
      quantity_base: 10,
      adjustment_id: 'adj-1',
    })
    await fake.supplies.update('s1', { quantity: 15 })
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(201, { id: 'm-2', supply: 's1', cantidad_nueva: '8.00' }),
    )

    await invertStockMovement('m-1')

    // The entry keeps its version, and so the way the push settles it; only
    // its base moves to the 8 the server has, with the same +5 on top.
    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toEqual({
      id: 's1',
      quantity: 13,
      quantity_base: 8,
      adjustment_id: 'adj-1',
      version: 1,
    })
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: 13, version: 1, _dirty: true })
  })
})
