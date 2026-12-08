import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('@/services/auth', () => ({ getStoredToken: () => null }))

import { db } from '@/lib/db'
import { addToOutbox } from '@/lib/outbox'
import { pullFromServer, pushToServer, syncAll } from '@/lib/sync'
import { seedLocalDB } from '@/lib/seed'
import { jsonResponse, resetFakeDb, type FakeDb } from '@/test/fakeDexie'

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
      counts: {
        facilities: 0,
        locations: 0,
        crops: 0,
        suppliers: 0,
        animals: 2,
        supplies: 0,
        tools: 0,
        tool_maintenances: 0,
        production_batches: 0,
        batch_movements: 0,
        vaccine_records: 0,
        purchases: 0,
        workers: 0,
        sales: 0,
        expenses: 0,
        work_logs: 0,
        payments: 0,
        losses: 0,
      },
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

/** Runs `edit` while the POST is on the wire, then answers it with `body`. */
function inFlight(edit: () => Promise<void>, body: Record<string, unknown>) {
  return vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method !== 'POST') return jsonResponse(500, {})
    await new Promise((r) => setTimeout(r, 2))
    await edit()
    return jsonResponse(200, body)
  })
}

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

/** An offline stock adjustment as `useInsumos.adjust` makes it. */
async function adjustOffline(id: string, by: number, adjustmentId: string) {
  const supply = (await fake.supplies.get(id))!
  const current = Number(supply.quantity)
  await fake.supplies.update(id, { quantity: current + by, _dirty: true })
  await addToOutbox('supplies', 'update', id, {
    ...supply,
    quantity: current + by,
    quantity_base: current,
    adjustment_id: adjustmentId,
    id,
  })
}

describe('pushToServer conflicts and edits made in flight', () => {
  it('lets the server copy win when nothing was edited in flight', async () => {
    await fake.supplies.put({ id: 's1', name: 'Mine', quantity: 10, version: 1 })
    await adjustOffline('s1', 5, 'adj-1')
    const { fetch } = fakeFetch(
      jsonResponse(200, {
        accepted: [],
        conflicts: [serverRow('s1', { name: 'Server', quantity: '25.00', version: 3 })],
        rejected: [],
      }),
    )

    await pushToServer(fetch)

    expect(await fake.outbox.count()).toBe(0)
    expect(await fake.supplies.get('s1')).toMatchObject({
      name: 'Server',
      quantity: '25.00',
      version: 3,
      _dirty: false,
    })
  })

  it('keeps the edit made in flight, on the server copy and its version, and sends it next', async () => {
    await fake.animals.put({ id: 'a1', name: 'Local', breed: 'Criollo', weight: 300, version: 2 })
    await editOffline('animals', 'a1', { name: 'Sent', weight: 300 })
    const fetch = inFlight(
      () => editOffline('animals', 'a1', { name: 'Sent', breed: 'Holstein' }),
      {
        accepted: [],
        conflicts: [serverRow('a1', { name: 'Server', breed: 'Criollo', weight: 320, version: 5 })],
        rejected: [],
      },
    )

    const result = await pushToServer(fetch)

    expect(result.conflicts).toBe(1)
    // Only what changed in flight is still pending: `name` was sent and lost.
    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ operation: 'update', record_id: 'a1' })
    expect(entry.payload).toEqual({ id: 'a1', breed: 'Holstein', version: 5 })
    // On screen: the server copy with the new edit on top.
    expect(await fake.animals.get('a1')).toMatchObject({
      name: 'Server',
      weight: 320,
      breed: 'Holstein',
      version: 5,
      _dirty: true,
    })

    const next = fakeFetch(jsonResponse(200, { accepted: ['a1'], conflicts: [], rejected: [] }))
    await pushToServer(next.fetch)

    expect(next.pushedBody().animals).toEqual([{ id: 'a1', breed: 'Holstein', version: 5 }])
    expect(await fake.outbox.count()).toBe(0)
    expect(await fake.animals.get('a1')).toMatchObject({ version: 6, _dirty: false })
  })

  it('keeps the edit made in flight through the pull of the same sync', async () => {
    await fake.animals.put({ id: 'a1', name: 'Local', breed: 'Criollo', version: 2 })
    await editOffline('animals', 'a1', { name: 'Sent' })
    const server = serverRow('a1', { name: 'Server', breed: 'Criollo', version: 5 })
    const post = inFlight(() => editOffline('animals', 'a1', { breed: 'Holstein' }), {
      accepted: [],
      conflicts: [server],
      rejected: [],
    })
    const { fetch: pull } = fakeFetch(null, [emptyPage({ animals: [server] })])
    const fetch = vi.fn((url: string, init?: RequestInit) =>
      init?.method === 'POST' ? post(url, init) : pull(url, init),
    )

    const result = await syncAll(fetch)

    expect(result).toMatchObject({ success: true, conflicts: 1 })
    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toEqual({ id: 'a1', breed: 'Holstein', version: 5 })
    expect(await fake.animals.get('a1')).toMatchObject({
      name: 'Server',
      breed: 'Holstein',
      version: 5,
      _dirty: true,
    })
  })

  it('rebases a stock adjustment made in flight on the stock the conflict brought', async () => {
    await fake.supplies.put({ id: 's1', name: 'Urea', quantity: 10, version: 1 })
    await adjustOffline('s1', 5, 'adj-1')
    // Another device moved the stock to 20 and the record to version 3. The
    // server still applies the relative +5 (25) and answers with a conflict.
    const fetch = inFlight(() => adjustOffline('s1', 2, 'adj-2'), {
      accepted: [],
      conflicts: [serverRow('s1', { name: 'Urea', quantity: '25.00', version: 3 })],
      rejected: [],
    })

    await pushToServer(fetch)

    // Only the +2 made in flight is pending, now on top of the server's 25.
    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toMatchObject({
      quantity: 27,
      quantity_base: 25,
      adjustment_id: 'adj-2',
      version: 3,
    })
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: 27, version: 3, _dirty: true })

    // A later offline adjustment stacks on the same base, on the same version.
    await adjustOffline('s1', 1, 'adj-3')
    const [later] = await fake.outbox.toArray()
    expect(later.payload).toMatchObject({
      quantity: 28,
      quantity_base: 25,
      adjustment_id: 'adj-3',
      version: 3,
    })
  })

  it('rebases a stock adjustment made in flight after an edit that carried no stock', async () => {
    await fake.supplies.put({ id: 's1', name: 'Urea', quantity: 10, version: 1 })
    await editOffline('supplies', 's1', { nota: 'Revisar' })
    const fetch = inFlight(() => adjustOffline('s1', -4, 'adj-1'), {
      accepted: [],
      conflicts: [serverRow('s1', { name: 'Urea', quantity: '30.00', version: 2 })],
      rejected: [],
    })

    await pushToServer(fetch)

    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toEqual({
      id: 's1',
      quantity: 26,
      quantity_base: 30,
      adjustment_id: 'adj-1',
      version: 2,
    })
  })

  it('keeps a delete made in flight, on the server version, and the record stays gone', async () => {
    await fake.animals.put({ id: 'a1', name: 'Local', version: 2 })
    await editOffline('animals', 'a1', { name: 'Sent' })
    const server = serverRow('a1', { name: 'Server', version: 4 })
    const post = inFlight(
      async () => {
        await addToOutbox('animals', 'delete', 'a1', {
          id: 'a1',
          deleted_at: '2026-09-25T11:00:00Z',
        })
        await fake.animals.delete('a1')
      },
      { accepted: [], conflicts: [server], rejected: [] },
    )
    const { fetch: pull } = fakeFetch(null, [emptyPage({ animals: [server] })])
    const fetch = vi.fn((url: string, init?: RequestInit) =>
      init?.method === 'POST' ? post(url, init) : pull(url, init),
    )

    await syncAll(fetch)

    expect(await fake.animals.get('a1')).toBeUndefined()
    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ operation: 'delete', record_id: 'a1' })
    expect(entry.payload).toMatchObject({ deleted_at: '2026-09-25T11:00:00Z', version: 4 })

    const next = fakeFetch(jsonResponse(200, { accepted: ['a1'], conflicts: [], rejected: [] }))
    await pushToServer(next.fetch)
    expect(next.pushedBody().animals[0]).toMatchObject({
      id: 'a1',
      deleted_at: '2026-09-25T11:00:00Z',
      version: 4,
    })
    expect(await fake.outbox.count()).toBe(0)
  })

  it('drops the edit made in flight when the server already deleted the record', async () => {
    await fake.animals.put({ id: 'a1', name: 'Local', version: 2 })
    await editOffline('animals', 'a1', { name: 'Sent' })
    const fetch = inFlight(() => editOffline('animals', 'a1', { breed: 'Holstein' }), {
      accepted: [],
      conflicts: [serverRow('a1', { deleted_at: '2026-09-25T10:30:00Z', version: 3 })],
      rejected: [],
    })

    await pushToServer(fetch)

    expect(await fake.animals.get('a1')).toBeUndefined()
    expect(await fake.outbox.count()).toBe(0)
  })

  it('turns a queued creation the server already has into an update of the edit made in flight', async () => {
    await fake.animals.put({ id: 'n1', name: 'Nueva', version: 1 })
    await addToOutbox('animals', 'create', 'n1', { id: 'n1', name: 'Nueva' })
    const fetch = inFlight(() => editOffline('animals', 'n1', { breed: 'Holstein' }), {
      accepted: [],
      conflicts: [serverRow('n1', { name: 'Server', version: 2 })],
      rejected: [],
    })

    await pushToServer(fetch)

    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ operation: 'update', record_id: 'n1' })
    expect(entry.payload).toEqual({ id: 'n1', breed: 'Holstein', version: 2 })
  })

  it('still deletes a queued creation the server already has when it is deleted in flight', async () => {
    await fake.animals.put({ id: 'n1', name: 'Nueva', version: 1 })
    await addToOutbox('animals', 'create', 'n1', { id: 'n1', name: 'Nueva' })
    const fetch = inFlight(
      async () => {
        await addToOutbox('animals', 'delete', 'n1', { id: 'n1' })
        await fake.animals.delete('n1')
      },
      { accepted: [], conflicts: [serverRow('n1', { version: 2 })], rejected: [] },
    )

    await pushToServer(fetch)

    expect(await fake.animals.get('n1')).toBeUndefined()
    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ operation: 'delete', record_id: 'n1' })
    expect(entry.payload).toMatchObject({ version: 2 })
  })

  it('restores the record when a delete loses its conflict', async () => {
    await fake.animals.put({ id: 'a1', version: 2 })
    await addToOutbox('animals', 'delete', 'a1', { id: 'a1' })
    await fake.animals.delete('a1')
    const { fetch } = fakeFetch(
      jsonResponse(200, {
        accepted: [],
        conflicts: [serverRow('a1', { name: 'Server', version: 3 })],
        rejected: [],
      }),
    )

    await pushToServer(fetch)

    expect(await fake.animals.get('a1')).toMatchObject({ name: 'Server', _dirty: false })
    expect(await fake.outbox.count()).toBe(0)
  })

  it('keeps an accepted push edited in flight through the pull of the same sync', async () => {
    await fake.animals.put({ id: 'a1', name: 'Local', version: 2 })
    await editOffline('animals', 'a1', { name: 'Una' })
    const post = inFlight(() => editOffline('animals', 'a1', { name: 'Dos' }), {
      accepted: ['a1'],
      conflicts: [],
      rejected: [],
    })
    const { fetch: pull } = fakeFetch(null, [
      emptyPage({ animals: [serverRow('a1', { name: 'Una', version: 3 })] }),
    ])
    const fetch = vi.fn((url: string, init?: RequestInit) =>
      init?.method === 'POST' ? post(url, init) : pull(url, init),
    )

    await syncAll(fetch)

    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toMatchObject({ name: 'Dos', version: 3 })
    expect(await fake.animals.get('a1')).toMatchObject({ name: 'Dos', version: 3, _dirty: true })
  })
})

describe('pullFromServer and pending changes', () => {
  it('keeps a pending change made on the version the server has, drops one it moved past', async () => {
    await fake.animals.put({ id: 'same', name: 'Local', version: 2 })
    await editOffline('animals', 'same', { name: 'Mine' })
    await fake.animals.put({ id: 'moved', name: 'Local', version: 2 })
    await editOffline('animals', 'moved', { name: 'Mine' })
    const { fetch } = fakeFetch(null, [
      emptyPage({
        animals: [
          serverRow('same', { name: 'Server', version: 2 }),
          serverRow('moved', { name: 'Server', version: 3 }),
        ],
      }),
    ])

    await pullFromServer(fetch)

    expect(await fake.animals.get('same')).toMatchObject({ name: 'Mine', _dirty: true })
    expect(await fake.animals.get('moved')).toMatchObject({ name: 'Server', _dirty: false })
    const left = await fake.outbox.toArray()
    expect(left.map((e) => e.record_id)).toEqual(['same'])
  })
})

/** A refusal of the push as `POST /sync/` answers it in `rejected`. */
function refusal(
  model: 'animals' | 'supplies',
  id: string,
  errors: Record<string, string[]> | undefined,
  record: Record<string, unknown> | null,
) {
  return {
    model,
    id,
    detail: errors ? 'Hay errores en los campos enviados.' : 'Tu rol no te permite editar.',
    ...(errors ? { errors } : {}),
    record,
  }
}

describe('pushToServer rejections and edits made in flight', () => {
  it('keeps the edit made in flight, without the refused values, and sends it next', async () => {
    await fake.animals.put({ id: 'a1', name: 'Local', breed: 'Criollo', weight: 300, version: 2 })
    await editOffline('animals', 'a1', { name: 'Sent', weight: -5 })
    // The form is saved again in flight: the refused weight comes back with it.
    const fetch = inFlight(
      () => editOffline('animals', 'a1', { name: 'Sent', weight: -5, breed: 'Holstein' }),
      {
        accepted: [],
        conflicts: [],
        rejected: [
          refusal(
            'animals',
            'a1',
            { weight: ['El peso no puede ser negativo.'] },
            serverRow('a1', { name: 'Server', breed: 'Criollo', weight: 320, version: 3 }),
          ),
        ],
      },
    )

    const result = await pushToServer(fetch)

    expect(result.rejected).toBe(1)
    // Only the breed was never sent: the refused name and weight are undone.
    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ operation: 'update', record_id: 'a1' })
    expect(entry.payload).toEqual({ id: 'a1', breed: 'Holstein', version: 3 })
    expect(await fake.animals.get('a1')).toMatchObject({
      name: 'Server',
      weight: 320,
      breed: 'Holstein',
      version: 3,
      _dirty: true,
    })

    const next = fakeFetch(jsonResponse(200, { accepted: ['a1'], conflicts: [], rejected: [] }))
    await pushToServer(next.fetch)

    expect(next.pushedBody().animals).toEqual([{ id: 'a1', breed: 'Holstein', version: 3 }])
    expect(await fake.outbox.count()).toBe(0)
    expect(await fake.animals.get('a1')).toMatchObject({ version: 4, _dirty: false })
  })

  it('drops a kept change refused again with nothing new queued in flight', async () => {
    await fake.animals.put({ id: 'a1', name: 'Local', version: 2 })
    await editOffline('animals', 'a1', { name: '' })
    const server = serverRow('a1', { name: 'Server', version: 2 })
    const first = inFlight(() => editOffline('animals', 'a1', { breed: 'Rara' }), {
      accepted: [],
      conflicts: [],
      rejected: [refusal('animals', 'a1', { name: ['Este campo no puede estar vacío.'] }, server)],
    })

    await pushToServer(first)

    expect((await fake.outbox.toArray())[0].payload).toEqual({
      id: 'a1',
      breed: 'Rara',
      version: 2,
    })

    const second = fakeFetch(
      jsonResponse(200, {
        accepted: [],
        conflicts: [],
        rejected: [refusal('animals', 'a1', { breed: ['No es una raza válida.'] }, server)],
      }),
    )
    await pushToServer(second.fetch)

    expect(second.pushedBody().animals).toEqual([{ id: 'a1', breed: 'Rara', version: 2 }])
    expect(await fake.outbox.count()).toBe(0)
    const row = await fake.animals.get('a1')
    expect(row).toMatchObject({ name: 'Server', _dirty: false })
    expect(row).not.toHaveProperty('breed')
  })

  it('keeps the edit made in flight only when the refusal was about the values sent', async () => {
    await fake.animals.put({ id: 'values', name: 'Local', version: 2 })
    await editOffline('animals', 'values', { name: '' })
    await fake.animals.put({ id: 'role', name: 'Local', version: 2 })
    await editOffline('animals', 'role', { name: 'Sent' })
    const fetch = inFlight(
      async () => {
        await editOffline('animals', 'values', { breed: 'Holstein' })
        await editOffline('animals', 'role', { breed: 'Holstein' })
      },
      {
        accepted: [],
        conflicts: [],
        rejected: [
          refusal(
            'animals',
            'values',
            { name: ['Este campo no puede estar vacío.'] },
            serverRow('values', { name: 'Server', version: 2 }),
          ),
          // A role that cannot write gets the same answer for any edit.
          refusal('animals', 'role', undefined, serverRow('role', { name: 'Server', version: 2 })),
        ],
      },
    )

    await pushToServer(fetch)

    const left = await fake.outbox.toArray()
    expect(left.map((e) => e.record_id)).toEqual(['values'])
    expect(left[0].payload).toEqual({ id: 'values', breed: 'Holstein', version: 2 })
    expect(await fake.animals.get('values')).toMatchObject({ breed: 'Holstein', _dirty: true })
    const role = await fake.animals.get('role')
    expect(role).toMatchObject({ name: 'Server', _dirty: false })
    expect(role).not.toHaveProperty('breed')
  })

  it('keeps only the stock adjustment made in flight when the one sent is refused', async () => {
    await fake.supplies.put({ id: 's1', name: 'Urea', quantity: 10, version: 1 })
    await adjustOffline('s1', -4, 'adj-1')
    // Another device took the stock down to 2: the -4 does not fit and the
    // server applies none of it.
    const fetch = inFlight(() => adjustOffline('s1', -1, 'adj-2'), {
      accepted: [],
      conflicts: [],
      rejected: [
        refusal(
          'supplies',
          's1',
          { quantity: ['Stock insuficiente. Disponible: 2.0.'] },
          serverRow('s1', { name: 'Urea', quantity: '2.00', version: 1 }),
        ),
      ],
    })

    await pushToServer(fetch)

    // Only the -1 made in flight is pending, on top of the server's 2.
    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toEqual({
      id: 's1',
      quantity: 1,
      quantity_base: 2,
      adjustment_id: 'adj-2',
      version: 1,
    })
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: 1, version: 1, _dirty: true })
  })

  it('keeps a delete made in flight when the edit sent is refused on a field', async () => {
    await fake.animals.put({ id: 'a1', name: 'Local', version: 2 })
    await editOffline('animals', 'a1', { name: '' })
    const fetch = inFlight(
      async () => {
        await addToOutbox('animals', 'delete', 'a1', {
          id: 'a1',
          deleted_at: '2026-09-25T11:00:00Z',
        })
        await fake.animals.delete('a1')
      },
      {
        accepted: [],
        conflicts: [],
        rejected: [
          refusal(
            'animals',
            'a1',
            { name: ['Este campo no puede estar vacío.'] },
            serverRow('a1', { name: 'Server', version: 3 }),
          ),
        ],
      },
    )

    await pushToServer(fetch)

    expect(await fake.animals.get('a1')).toBeUndefined()
    const [entry] = await fake.outbox.toArray()
    expect(entry).toMatchObject({ operation: 'delete', record_id: 'a1' })
    expect(entry.payload).toMatchObject({ deleted_at: '2026-09-25T11:00:00Z', version: 3 })
  })

  it('retries a refused creation only when the edit made in flight changed every refused field', async () => {
    await fake.animals.put({ id: 'fixed', name: 'Nueva', code: 'A-1', version: 1 })
    await addToOutbox('animals', 'create', 'fixed', { id: 'fixed', name: 'Nueva', code: 'A-1' })
    await fake.animals.put({ id: 'same', name: 'Otra', code: 'A-1', version: 1 })
    await addToOutbox('animals', 'create', 'same', { id: 'same', name: 'Otra', code: 'A-1' })
    const duplicate = { code: ['Ya existe un animal con este código en esta finca.'] }
    const fetch = inFlight(
      async () => {
        await editOffline('animals', 'fixed', { code: 'A-2' })
        await editOffline('animals', 'same', { name: 'Otra más' })
      },
      {
        accepted: [],
        conflicts: [],
        rejected: [
          refusal('animals', 'fixed', duplicate, null),
          refusal('animals', 'same', duplicate, null),
        ],
      },
    )

    await pushToServer(fetch)

    // `same` would send the refused code again: it is dropped like before.
    const left = await fake.outbox.toArray()
    expect(left).toHaveLength(1)
    expect(left[0]).toMatchObject({ operation: 'create', record_id: 'fixed' })
    expect(left[0].payload).toMatchObject({ id: 'fixed', name: 'Nueva', code: 'A-2' })
    expect(await fake.animals.get('fixed')).toMatchObject({ code: 'A-2', _dirty: true })
    expect(await fake.animals.get('same')).toBeUndefined()
  })
})

describe('pullFromServer and a stock adjustment the server moved past', () => {
  const readOnly = () =>
    jsonResponse(403, {
      detail: 'Tu acceso es de solo lectura. Actualiza tu método de pago para continuar.',
      billing_status: 'past_due',
    })

  it('keeps it through the pull of a read-only account, rebased on the server stock', async () => {
    await fake.supplies.put({ id: 's1', name: 'Urea', nota: 'Local', quantity: 10, version: 1 })
    await adjustOffline('s1', 5, 'adj-1')
    await editOffline('supplies', 's1', { nota: 'Revisar' })
    // Queued by an older app: an absolute quantity, which the server drops too.
    await fake.supplies.put({ id: 's2', name: 'Cal', quantity: 4, version: 1 })
    await addToOutbox('supplies', 'update', 's2', { id: 's2', quantity: 7 })
    // Another device moved both to version 2, and the stock of s1 to 20.
    const page = emptyPage({
      supplies: [
        serverRow('s1', { name: 'Urea', nota: 'Otra', quantity: '20.00', version: 2 }),
        serverRow('s2', { name: 'Cal', quantity: '4.00', version: 2 }),
      ],
    })
    const { fetch } = fakeFetch(readOnly(), [page])

    const result = await syncAll(fetch)

    expect(result).toMatchObject({ success: true, readOnly: true })
    // The push would still add the +5 on its 20 and drop the rest of the edit.
    const left = await fake.outbox.toArray()
    expect(left.map((e) => e.record_id)).toEqual(['s1'])
    expect(left[0].payload).toEqual({
      id: 's1',
      quantity: 25,
      quantity_base: 20,
      adjustment_id: 'adj-1',
      version: 2,
    })
    expect(await fake.supplies.get('s1')).toMatchObject({
      nota: 'Otra',
      quantity: 25,
      version: 2,
      _dirty: true,
    })
    expect(await fake.supplies.get('s2')).toMatchObject({ quantity: '4.00', _dirty: false })

    // Still read-only a minute later: nothing moves.
    await syncAll(fakeFetch(readOnly(), [page]).fetch)
    expect((await fake.outbox.toArray())[0].payload).toMatchObject({
      quantity: 25,
      quantity_base: 20,
      version: 2,
    })

    // Active again: the adjustment goes out on the version the server has.
    const next = fakeFetch(jsonResponse(200, { accepted: ['s1'], conflicts: [], rejected: [] }))
    await pushToServer(next.fetch)

    expect(next.pushedBody().supplies).toEqual([
      { id: 's1', quantity: 25, quantity_base: 20, adjustment_id: 'adj-1', version: 2 },
    ])
    expect(await fake.outbox.count()).toBe(0)
  })

  it('stacks a later offline adjustment on the rebased base and version', async () => {
    await fake.supplies.put({ id: 's1', name: 'Urea', quantity: 10, version: 1 })
    await adjustOffline('s1', 5, 'adj-1')
    const { fetch } = fakeFetch(readOnly(), [
      emptyPage({ supplies: [serverRow('s1', { name: 'Urea', quantity: '20.00', version: 2 })] }),
    ])
    await syncAll(fetch)

    // `adjustOffline` copies the whole row, version included, as useInsumos.adjust does.
    await adjustOffline('s1', 1, 'adj-2')

    const [entry] = await fake.outbox.toArray()
    expect(entry.payload).toMatchObject({
      quantity: 26,
      quantity_base: 20,
      adjustment_id: 'adj-2',
      version: 2,
    })
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: 26, _dirty: true })
  })
})
