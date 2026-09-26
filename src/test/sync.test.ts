import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())
vi.mock('@/services/auth', () => ({ getStoredToken: () => null }))

import { db } from '@/lib/db'
import { addToOutbox } from '@/lib/outbox'
import { pullFromServer, pushToServer, syncAll } from '@/lib/sync'
import { seedLocalDB } from '@/lib/seed'
import { jsonResponse, resetFakeDb, type FakeDb } from './fakeDexie'

const fake = db as unknown as FakeDb

function serverRow(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    name: `Row ${id}`,
    version: 1,
    updated_at: '2026-09-25T10:00:00.000000+00:00',
    deleted_at: null,
    ...extra,
  }
}

function emptyPage(extra: Record<string, unknown> = {}) {
  return {
    server_timestamp: '2026-09-25T12:00:00.654321+00:00',
    animals: [],
    supplies: [],
    tools: [],
    production_batches: [],
    vaccine_records: [],
    ...extra,
  }
}

type Call = { url: string; init?: RequestInit }

/** A fetch that answers POST /sync/ with `push` and each GET with the next page. */
function fakeFetch(push: Response | null, pages: unknown[] = [emptyPage()]) {
  const calls: Call[] = []
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    if (init?.method === 'POST') return push ?? jsonResponse(500, {})
    const page = pages.shift()
    return page ? jsonResponse(200, page) : jsonResponse(500, {})
  })
  const pushedBody = () => {
    const post = calls.find((c) => c.init?.method === 'POST')
    return JSON.parse(String(post?.init?.body))
  }
  const gets = () =>
    calls.filter((c) => c.init?.method !== 'POST').map((c) => new URL(c.url, 'http://x'))
  return { fetch, calls, pushedBody, gets }
}

beforeEach(() => {
  resetFakeDb(fake)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('pushToServer', () => {
  it('reads the flat accepted list, sends the version and moves the row one version up', async () => {
    await fake.animals.put({ id: 'a1', name: 'Old', version: 3, facility: 'f1', _dirty: false })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', name: 'New' })
    const { fetch, pushedBody } = fakeFetch(
      jsonResponse(200, { accepted: ['a1'], conflicts: [], rejected: [] }),
    )

    const result = await pushToServer(fetch)

    expect(pushedBody().animals).toEqual([{ id: 'a1', name: 'New', version: 3 }])
    expect(result).toMatchObject({ pushed: 1, conflicts: 0, rejected: 0 })
    expect(await fake.outbox.count()).toBe(0)
    expect(await fake.animals.get('a1')).toMatchObject({ _dirty: false, version: 4 })
  })

  it('sends deletes with deleted_at and clears them once accepted', async () => {
    await fake.animals.put({ id: 'a1', version: 2 })
    await addToOutbox('animals', 'delete', 'a1', { id: 'a1' })
    await fake.animals.delete('a1')
    const { fetch, pushedBody } = fakeFetch(
      jsonResponse(200, { accepted: ['a1'], conflicts: [], rejected: [] }),
    )

    await pushToServer(fetch)

    expect(pushedBody().animals[0]).toMatchObject({ id: 'a1', version: 2 })
    expect(pushedBody().animals[0].deleted_at).toEqual(expect.any(String))
    expect(await fake.outbox.count()).toBe(0)
  })

  it('applies each flat conflict to the table of the record it answers', async () => {
    await fake.animals.put({ id: 'a1', version: 1 })
    await fake.supplies.put({ id: 's1', name: 'Local', version: 1 })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', name: 'Mine' })
    await addToOutbox('supplies', 'update', 's1', { id: 's1', name: 'Mine' })
    const { fetch } = fakeFetch(
      jsonResponse(200, {
        accepted: [],
        conflicts: [serverRow('s1', { name: 'Server', version: 5 })],
        rejected: [],
      }),
    )

    const result = await pushToServer(fetch)

    expect(result.conflicts).toBe(1)
    expect(await fake.supplies.get('s1')).toMatchObject({
      name: 'Server',
      version: 5,
      _dirty: false,
    })
    const left = await fake.outbox.toArray()
    expect(left.map((e) => e.record_id)).toEqual(['a1'])
  })

  it('drops a conflict that says the record was deleted', async () => {
    await fake.animals.put({ id: 'a1', version: 1 })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', name: 'Mine' })
    const { fetch } = fakeFetch(
      jsonResponse(200, {
        accepted: [],
        conflicts: [serverRow('a1', { deleted_at: '2026-09-25T10:00:00Z', version: 2 })],
      }),
    )

    await pushToServer(fetch)

    expect(await fake.animals.get('a1')).toBeUndefined()
    expect(await fake.outbox.count()).toBe(0)
  })

  it('undoes rejected changes: back to the server copy, or gone if there is none', async () => {
    await fake.animals.put({ id: 'new', name: 'Offline', version: 1 })
    await addToOutbox('animals', 'create', 'new', { id: 'new', name: 'Offline' })
    await fake.animals.put({ id: 'old', name: 'Edited', version: 2 })
    await addToOutbox('animals', 'update', 'old', { id: 'old', name: 'Edited' })
    const { fetch } = fakeFetch(
      jsonResponse(200, {
        accepted: [],
        conflicts: [],
        rejected: [
          { model: 'animals', id: 'new', detail: 'Tu rol no te permite crear.', record: null },
          {
            model: 'animals',
            id: 'old',
            detail: 'Tu rol no te permite editar.',
            record: serverRow('old', { name: 'Server', version: 2 }),
          },
        ],
      }),
    )

    const result = await pushToServer(fetch)

    expect(result.rejected).toBe(2)
    expect(await fake.animals.get('new')).toBeUndefined()
    expect(await fake.animals.get('old')).toMatchObject({ name: 'Server', _dirty: false })
    expect(await fake.outbox.count()).toBe(0)
  })

  it('keeps entries the server did not answer for', async () => {
    await fake.animals.put({ id: 'a1', version: 1 })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', name: 'Mine' })
    const { fetch } = fakeFetch(jsonResponse(200, { accepted: [], conflicts: [], rejected: [] }))

    await pushToServer(fetch)

    expect(await fake.outbox.count()).toBe(1)
    expect(await fake.animals.get('a1')).toMatchObject({ _dirty: true })
  })
})

describe('syncAll and a read-only account', () => {
  it('keeps the outbox and still pulls when the account is read-only', async () => {
    await fake.animals.put({ id: 'a1', version: 1 })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', name: 'Mine' })
    const readOnly = jsonResponse(403, {
      detail: 'Tu acceso es de solo lectura. Actualiza tu método de pago para continuar.',
      billing_status: 'past_due',
    })
    const { fetch } = fakeFetch(readOnly, [emptyPage({ supplies: [serverRow('s1')] })])

    const result = await syncAll(fetch)

    expect(result).toMatchObject({ success: true, readOnly: true })
    expect(await fake.outbox.count()).toBe(1)
    expect(await fake.supplies.get('s1')).toMatchObject({ name: 'Row s1' })
  })

  it('still fails on any other 403', async () => {
    await fake.animals.put({ id: 'a1', version: 1 })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', name: 'Mine' })
    const { fetch } = fakeFetch(jsonResponse(403, { detail: 'No tienes permiso.' }))

    const result = await syncAll(fetch)

    expect(result).toEqual({ success: false, error: 'push failed: 403' })
  })
})

describe('pullFromServer', () => {
  it('pages each model through its cursor and stores the first server_timestamp', async () => {
    const { fetch, gets } = fakeFetch(null, [
      emptyPage({
        server_timestamp: '2026-09-25T12:00:00.000000+00:00',
        animals: [serverRow('a1')],
        animals_has_more: true,
        animals_cursor: '2026-09-25T10:00:00.000000Z|a1',
        supplies: [serverRow('s1')],
      }),
      {
        server_timestamp: '2026-09-25T12:00:05.000000+00:00',
        animals: [serverRow('a2')],
      },
    ])

    const { pulled } = await pullFromServer(fetch)

    expect(pulled).toMatchObject({ animals: 2, supplies: 1 })
    expect(await fake.animals.get('a2')).toBeDefined()
    const [first, second] = gets()
    expect(first.search).toBe('')
    expect(second.searchParams.get('models')).toBe('animals')
    expect(second.searchParams.get('animals_cursor')).toBe('2026-09-25T10:00:00.000000Z|a1')
    expect(gets()).toHaveLength(2)
    expect(await fake.sync_meta.get('global')).toMatchObject({
      last_sync: '2026-09-25T12:00:00.000000+00:00',
    })
  })

  it('stops when the backend reports more rows but gives no cursor', async () => {
    const { fetch, gets } = fakeFetch(null, [
      emptyPage({ animals: [serverRow('a1')], animals_has_more: true }),
    ])

    await pullFromServer(fetch)

    expect(gets()).toHaveLength(1)
  })

  it('sends last_sync in the Z form every backend parses', async () => {
    await fake.sync_meta.put({ id: 'global', last_sync: '2026-09-25T10:00:00.123456+00:00' })
    const { fetch, gets } = fakeFetch(null)

    await pullFromServer(fetch)

    expect(gets()[0].searchParams.get('last_sync')).toBe('2026-09-25T10:00:00.123Z')
  })

  it('clears the outbox entry of a record the server reports as deleted', async () => {
    await fake.animals.put({ id: 'a1', version: 1 })
    await addToOutbox('animals', 'delete', 'a1', { id: 'a1' })
    const { fetch } = fakeFetch(null, [
      emptyPage({ animals: [serverRow('a1', { deleted_at: '2026-09-25T11:00:00Z' })] }),
    ])

    await pullFromServer(fetch)

    expect(await fake.animals.get('a1')).toBeUndefined()
    expect(await fake.outbox.count()).toBe(0)
  })

  it('does not advance last_sync when a page fails', async () => {
    await fake.sync_meta.put({ id: 'global', last_sync: '2026-09-20T00:00:00Z' })
    const { fetch } = fakeFetch(null, [
      emptyPage({ animals: [serverRow('a1')], animals_has_more: true, animals_cursor: 'c1' }),
    ])

    await expect(pullFromServer(fetch)).rejects.toThrow('pull failed: 500')
    expect(await fake.sync_meta.get('global')).toMatchObject({ last_sync: '2026-09-20T00:00:00Z' })
  })
})

describe('seedLocalDB', () => {
  it('fills every page and skips rows already deleted on the server', async () => {
    const { fetch } = fakeFetch(null, [
      emptyPage({
        animals: [serverRow('a1'), serverRow('gone', { deleted_at: '2026-09-25T11:00:00Z' })],
        animals_has_more: true,
        animals_cursor: 'c1',
      }),
      { server_timestamp: 'later', animals: [serverRow('a2')] },
    ])

    const result = await seedLocalDB(fetch as never)

    expect(result).toEqual({
      success: true,
      counts: { animals: 2, supplies: 0, tools: 0, production_batches: 0, vaccine_records: 0 },
    })
    expect((await fake.animals.toArray()).map((r) => r.id).sort()).toEqual(['a1', 'a2'])
    expect(await fake.sync_meta.get('global')).toMatchObject({
      last_sync: '2026-09-25T12:00:00.654321+00:00',
    })
  })
})

describe('pushToServer races', () => {
  it('queues the delete of a record removed while its creation was in flight', async () => {
    await fake.animals.put({ id: 'n1', version: 1 })
    await addToOutbox('animals', 'create', 'n1', { id: 'n1', name: 'Nueva' })
    const fetch = vi.fn(async () => {
      // The user deletes it while the POST is on the wire.
      await addToOutbox('animals', 'delete', 'n1', { id: 'n1' })
      await fake.animals.delete('n1')
      return jsonResponse(200, { accepted: ['n1'], conflicts: [], rejected: [] })
    })

    await pushToServer(fetch)

    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ operation: 'delete', record_id: 'n1' })
  })

  it('keeps an edit made while the push was in flight, on the new version', async () => {
    await fake.animals.put({ id: 'a1', version: 2 })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', name: 'Una' })
    const fetch = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 2))
      await addToOutbox('animals', 'update', 'a1', { id: 'a1', name: 'Dos' })
      return jsonResponse(200, { accepted: ['a1'], conflicts: [], rejected: [] })
    })

    await pushToServer(fetch)

    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toMatchObject({ name: 'Dos', version: 3 })
  })

  it('rebases a stock adjustment made while the push was in flight', async () => {
    await fake.supplies.put({ id: 's1', quantity: 10, version: 1 })
    await addToOutbox('supplies', 'update', 's1', {
      id: 's1',
      quantity: 15,
      quantity_base: 10,
      adjustment_id: 'adj-1',
    })
    const fetch = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 2))
      // Another +2 while the first +5 is on the wire.
      await addToOutbox('supplies', 'update', 's1', {
        id: 's1',
        quantity: 17,
        quantity_base: 15,
        adjustment_id: 'adj-2',
      })
      return jsonResponse(200, { accepted: ['s1'], conflicts: [], rejected: [] })
    })

    await pushToServer(fetch)

    // The server applied +5 already: only the +2 is still pending.
    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toMatchObject({
      quantity: 17,
      quantity_base: 15,
      adjustment_id: 'adj-2',
      version: 2,
    })
  })
})
