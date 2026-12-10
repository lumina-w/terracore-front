import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Transaction } from 'dexie'

// jsdom has no IndexedDB, so the Dexie upgrade itself cannot be opened here.
// The tables are the in-memory fake, and the real upgrade function is kept so
// the test drives the same code that Dexie runs when a v2 database opens.
vi.mock('@/lib/db', async (importOriginal) => {
  const { dropOutboxBookkeeping } = await importOriginal<typeof import('@/lib/db')>()
  return { ...(await import('@/test/fakeDexie')).fakeDbModule(), dropOutboxBookkeeping }
})

import { db, dropOutboxBookkeeping } from '@/lib/db'
import { addToOutbox } from '@/lib/outbox'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

beforeEach(() => resetFakeDb(fake))

type Row = Record<string, unknown>

/**
 * The slice of a Dexie upgrade transaction the function uses:
 * `table(name).toCollection().modify(fn)`, which runs `fn` on every stored row
 * and writes the row back, as Dexie does.
 */
function upgradeTransaction(outbox: Row[]) {
  const tables: string[] = []
  const tx = {
    table(name: string) {
      tables.push(name)
      return {
        toCollection: () => ({
          modify: async (fn: (row: Row) => void) => {
            for (const row of outbox) fn(row)
            return outbox.length
          },
        }),
      }
    },
  } as unknown as Transaction
  return { tx, tables }
}

describe('outbox upgrade to version 3', () => {
  // How a version 2 database holds its pending changes: every entry carries the
  // two fields that were never read.
  const pendingV2 = (): Row[] => [
    {
      id: 1,
      model: 'animals',
      operation: 'create',
      record_id: 'a-1',
      payload: { id: 'a-1', name: 'Lola', version: 1 },
      created_at: '2026-09-28T10:00:00.000Z',
      attempts: 0,
      last_error: null,
    },
    {
      id: 2,
      model: 'supplies',
      operation: 'update',
      record_id: 's-1',
      payload: { id: 's-1', quantity: 12, quantity_base: 15, adjustment_id: 'adj-1', version: 3 },
      created_at: '2026-09-28T11:30:00.000Z',
      attempts: 0,
      last_error: null,
    },
    {
      id: 3,
      model: 'production_batches',
      operation: 'delete',
      record_id: 'b-1',
      payload: { id: 'b-1', deleted_at: '2026-09-28T12:00:00.000Z' },
      created_at: '2026-09-28T12:00:00.000Z',
      // Not something the app ever wrote, but a row like this must survive too.
      attempts: 4,
      last_error: 'Failed to fetch',
    },
  ]

  it('keeps every pending entry and drops only the two unused fields', async () => {
    const before = pendingV2()
    const outbox = pendingV2()
    const { tx, tables } = upgradeTransaction(outbox)

    await dropOutboxBookkeeping(tx)

    expect(tables).toEqual(['outbox'])
    expect(outbox).toHaveLength(before.length)
    const expected = before.map((row) => {
      const { attempts: _attempts, last_error: _lastError, ...rest } = row
      return rest
    })
    // toStrictEqual: an entry that kept `attempts: undefined` would not match.
    expect(outbox).toStrictEqual(expected)
  })

  it('leaves an entry that never had them as it is', async () => {
    const entry: Row = {
      id: 9,
      model: 'tools',
      operation: 'update',
      record_id: 't-1',
      payload: { id: 't-1', name: 'Pala' },
      created_at: '2026-09-28T09:00:00.000Z',
    }
    const outbox = [structuredClone(entry)]
    const { tx } = upgradeTransaction(outbox)

    await dropOutboxBookkeeping(tx)

    expect(outbox).toStrictEqual([entry])
  })
})

describe('addToOutbox rows', () => {
  it('are stored without the fields the upgrade removes', async () => {
    await fake.animals.put({ id: 'a-1', version: 1 })
    await addToOutbox('animals', 'create', 'a-1', { id: 'a-1', name: 'Lola' })
    await addToOutbox('animals', 'update', 'a-1', { id: 'a-1', name: 'Lola II' })
    await fake.supplies.put({ id: 's-1', quantity: 5, version: 1 })
    await addToOutbox('supplies', 'update', 's-1', { id: 's-1', nota: 'Revisar' })

    const entries = await fake.outbox.toArray()
    expect(entries).toHaveLength(2)
    for (const entry of entries) {
      expect(Object.keys(entry).sort()).toEqual([
        'created_at',
        'id',
        'model',
        'operation',
        'payload',
        'record_id',
      ])
    }
  })
})
