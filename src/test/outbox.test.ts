import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { db } from '@/lib/db'
import { addToOutbox } from '@/lib/outbox'
import { offlineMutation } from '@/lib/offlineMutation'
import { jsonResponse, resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

beforeEach(() => resetFakeDb(fake))

describe('addToOutbox', () => {
  it('keeps the stock base of the first offline adjustment', async () => {
    await fake.supplies.put({ id: 's1', quantity: 10, version: 3 })
    await addToOutbox('supplies', 'update', 's1', {
      id: 's1',
      quantity: 15,
      quantity_base: 10,
      adjustment_id: 'adj-1',
    })

    await addToOutbox('supplies', 'update', 's1', {
      id: 's1',
      quantity: 12,
      quantity_base: 15,
      adjustment_id: 'adj-2',
    })
    await addToOutbox('supplies', 'update', 's1', { id: 's1', nota: 'Revisar' })

    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toEqual({
      id: 's1',
      quantity: 12,
      quantity_base: 10,
      adjustment_id: 'adj-2',
      nota: 'Revisar',
      version: 3,
    })
  })

  it('sends a supply created offline with its absolute quantity', async () => {
    await fake.supplies.put({ id: 'n1', quantity: 4, version: 1 })
    await addToOutbox('supplies', 'create', 'n1', { id: 'n1', quantity: 4 })

    await addToOutbox('supplies', 'update', 'n1', {
      id: 'n1',
      quantity: 6,
      quantity_base: 4,
      adjustment_id: 'adj-1',
    })

    const [entry] = await fake.outbox.toArray()
    expect(entry.operation).toBe('create')
    expect(entry.payload).toEqual({ id: 'n1', quantity: 6, version: 1 })
  })

  it('keeps an adjustment queued without a base absolute', async () => {
    await fake.supplies.put({ id: 's1', quantity: 10, version: 2 })
    // Queued by a previous version of the app: absolute quantity, no base.
    await addToOutbox('supplies', 'update', 's1', { id: 's1', quantity: 7 })

    await addToOutbox('supplies', 'update', 's1', {
      id: 's1',
      quantity: 5,
      quantity_base: 7,
      adjustment_id: 'adj-1',
    })

    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toEqual({ id: 's1', quantity: 5, version: 2 })
  })

  it('drops a create that is deleted before it syncs', async () => {
    await fake.animals.put({ id: 'n1', version: 1 })
    await addToOutbox('animals', 'create', 'n1', { id: 'n1', name: 'Nueva' })

    await addToOutbox('animals', 'delete', 'n1', { id: 'n1', deleted_at: 'now' })

    expect(await fake.outbox.count()).toBe(0)
  })

  it('keeps an edit of an unsynced record as its creation, with every field', async () => {
    await fake.animals.put({ id: 'n1', version: 1 })
    await addToOutbox('animals', 'create', 'n1', { id: 'n1', name: 'Nueva', code: 'A1' })

    await addToOutbox('animals', 'update', 'n1', { id: 'n1', name: 'Lola', code: undefined })

    const [entry] = await fake.outbox.toArray()
    expect(entry.operation).toBe('create')
    expect(entry.payload).toEqual({ id: 'n1', name: 'Lola', code: 'A1', version: 1 })
  })

  it('records the version the row had when it was first edited', async () => {
    await fake.animals.put({ id: 'a1', version: 4 })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', name: 'Una' })
    await fake.animals.update('a1', { version: 9 })

    await addToOutbox('animals', 'update', 'a1', { id: 'a1', weight_kg: '300' })

    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toEqual({ id: 'a1', name: 'Una', weight_kg: '300', version: 4 })
  })
})

describe('offlineMutation keeps the fields the form does not send', () => {
  const row = {
    id: 'a1',
    name: 'Old',
    type: 'bovino',
    facility: 'f1',
    version: 3,
    _dirty: false,
  }

  it('merges an offline update into the row instead of replacing it', async () => {
    await fake.animals.put(row)

    await offlineMutation({
      model: 'animals',
      operation: 'update',
      record_id: 'a1',
      payload: { id: 'a1', name: 'New', type: undefined },
      apiCall: async () => jsonResponse(200, {}),
      isOnline: false,
    })

    expect(await fake.animals.get('a1')).toMatchObject({
      name: 'New',
      type: 'bovino',
      facility: 'f1',
      version: 3,
      _dirty: true,
    })
    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toMatchObject({ name: 'New', version: 3 })
  })

  it('keeps the version when the REST answer does not carry it', async () => {
    await fake.animals.put(row)

    await offlineMutation({
      model: 'animals',
      operation: 'update',
      record_id: 'a1',
      payload: { id: 'a1', name: 'New' },
      apiCall: async () => jsonResponse(200, { id: 'a1', name: 'New', facility: 'f1' }),
      isOnline: true,
    })

    expect(await fake.animals.get('a1')).toMatchObject({
      name: 'New',
      version: 3,
      type: 'bovino',
      _dirty: false,
    })
  })

  it('removes the row when a delete is queued after the connection drops', async () => {
    await fake.animals.put(row)

    const result = await offlineMutation({
      model: 'animals',
      operation: 'delete',
      record_id: 'a1',
      payload: { id: 'a1', deleted_at: 'now' },
      apiCall: () => Promise.reject(new TypeError('Failed to fetch')),
      isOnline: true,
    })

    expect(result).toEqual({ success: false, offline: true })
    expect(await fake.animals.get('a1')).toBeUndefined()
    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ operation: 'delete', payload: { id: 'a1', version: 3 } })
  })
})
