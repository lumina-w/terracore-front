import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// A record that leaves the user's scope (a facility they lost access to) is
// not in any later incremental pull: it just stops coming. A pull that asks
// for everything and reads every page is what says it, and that pull drops
// what the user can no longer see, unless this device still has a change of it.
vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())
vi.mock('@/services/auth', () => ({ getStoredToken: () => null }))

import { db } from '@/lib/db'
import { addToOutbox } from '@/lib/outbox'
import { pullFromServer, requestFullPull, syncAll } from '@/lib/sync'
import { jsonResponse, resetFakeDb, type FakeDb } from './fakeDexie'

const fake = db as unknown as FakeDb

function row(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    name: `Row ${id}`,
    version: 1,
    updated_at: '2026-09-25T10:00:00.000000+00:00',
    deleted_at: null,
    ...extra,
  }
}

function page(extra: Record<string, unknown> = {}) {
  return {
    server_timestamp: '2026-09-29T12:00:00.000000+00:00',
    animals: [],
    supplies: [],
    tools: [],
    production_batches: [],
    vaccine_records: [],
    ...extra,
  }
}

/** Answers every GET with the next page and every POST with an empty push answer. */
function server(pages: unknown[]) {
  const gets: URL[] = []
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') return jsonResponse(200, { accepted: [], conflicts: [] })
    gets.push(new URL(url, 'http://x'))
    const next = pages.shift()
    return next ? jsonResponse(200, next) : jsonResponse(500, {})
  })
  return { fetch, gets }
}

/** Rows of the device: two in the scope, three out of it for different reasons. */
async function seedDevice() {
  await fake.animals.put({ ...row('kept'), _dirty: false, _synced_at: '2020-01-01T00:00:00Z' })
  await fake.animals.put({ ...row('gone'), _dirty: false, _synced_at: '2020-01-01T00:00:00Z' })
  await fake.supplies.put({ ...row('s-gone'), _dirty: false, _synced_at: '2020-01-01T00:00:00Z' })
  // Out of scope too, but this device still has changes of them.
  await fake.animals.put({ ...row('dirty'), _dirty: true, _synced_at: null })
  await fake.animals.put({ ...row('queued'), _dirty: false, _synced_at: '2020-01-01T00:00:00Z' })
  await fake.outbox.add({
    model: 'animals',
    record_id: 'queued',
    operation: 'update',
    payload: { id: 'queued', name: 'Mine', version: 1 },
    created_at: '2026-09-28T00:00:00Z',
    attempts: 0,
    last_error: null,
  })
  // Written by an online edit after the pull started: the next pull says.
  await fake.animals.put({ ...row('fresh'), _dirty: false, _synced_at: '2999-01-01T00:00:00Z' })
}

beforeEach(() => {
  resetFakeDb(fake)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
})

describe('a full pull', () => {
  it('drops the rows it did not bring, but never one with a change of this device', async () => {
    await seedDevice()
    const { fetch } = server([page({ animals: [row('kept')] })])

    const result = await pullFromServer(fetch, { full: true })

    expect(result.removed).toBe(2)
    const animals = (await fake.animals.toArray()).map((r) => r.id).sort()
    expect(animals).toEqual(['dirty', 'fresh', 'kept', 'queued'])
    expect(await fake.supplies.get('s-gone')).toBeUndefined()
    expect(await fake.outbox.count()).toBe(1)
  })

  it('asks for everything, from no last_sync, and records when it ran', async () => {
    await fake.sync_meta.put({ id: 'global', last_sync: '2026-09-29T11:00:00Z' })
    const { fetch, gets } = server([page()])

    await pullFromServer(fetch, { full: true })

    expect(gets[0].searchParams.has('last_sync')).toBe(false)
    expect(await fake.sync_meta.get('full_pull')).toMatchObject({ last_sync: expect.any(String) })
    expect(await fake.sync_meta.get('global')).toMatchObject({
      last_sync: '2026-09-29T12:00:00.000000+00:00',
    })
  })

  it('drops nothing when a model could not be read to its last page', async () => {
    await seedDevice()
    // More animals were left on the server, but the backend gave no cursor.
    const { fetch } = server([page({ animals: [row('kept')], animals_has_more: true })])

    const result = await pullFromServer(fetch, { full: true })

    expect(result.removed).toBe(0)
    expect(await fake.animals.get('gone')).toBeDefined()
    expect(await fake.sync_meta.get('full_pull')).toBeUndefined()
  })

  it('reads the ids of every page, deleted rows included', async () => {
    await fake.animals.put({ ...row('a1'), _dirty: false, _synced_at: '2020-01-01T00:00:00Z' })
    await fake.animals.put({ ...row('a2'), _dirty: false, _synced_at: '2020-01-01T00:00:00Z' })
    const { fetch } = server([
      page({ animals: [row('a1')], animals_has_more: true, animals_cursor: 'c1' }),
      { server_timestamp: 'later', animals: [row('a2')] },
    ])

    const result = await pullFromServer(fetch, { full: true })

    expect(result.removed).toBe(0)
    expect((await fake.animals.toArray()).map((r) => r.id).sort()).toEqual(['a1', 'a2'])
  })
})

describe('an incremental pull', () => {
  it('never drops a row it did not bring: it only brings what changed', async () => {
    await seedDevice()
    await fake.sync_meta.put({ id: 'global', last_sync: '2026-09-29T11:00:00Z' })
    const { fetch, gets } = server([page()])

    const result = await pullFromServer(fetch)

    expect(result.removed).toBe(0)
    expect(gets[0].searchParams.get('last_sync')).toBe('2026-09-29T11:00:00.000Z')
    expect(await fake.animals.get('gone')).toBeDefined()
  })

  it('keeps the local row of a pending change even when the row lost its dirty mark', async () => {
    // Left like this by an online edit stored before its entry was settled.
    await fake.supplies.put({ id: 's1', quantity: 15, version: 1, _dirty: false })
    await fake.outbox.add({
      model: 'supplies',
      record_id: 's1',
      operation: 'update',
      payload: { id: 's1', quantity: 15, quantity_base: 10, adjustment_id: 'adj-1', version: 1 },
      created_at: '2026-09-28T00:00:00Z',
      attempts: 0,
      last_error: null,
    })
    await fake.sync_meta.put({ id: 'global', last_sync: '2026-09-29T11:00:00Z' })
    const { fetch } = server([page({ supplies: [row('s1', { quantity: '10.00', version: 1 })] })])

    await pullFromServer(fetch)

    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: 15 })
    expect(await fake.outbox.count()).toBe(1)
  })
})

describe('syncAll and the full pull', () => {
  it('pulls everything once it is asked for, and then goes back to changes only', async () => {
    await seedDevice()
    await fake.sync_meta.put({ id: 'global', last_sync: '2026-09-29T11:00:00Z' })
    await fake.sync_meta.put({ id: 'full_pull', last_sync: '2026-09-29T11:00:00Z' })
    await requestFullPull()
    const { fetch, gets } = server([page({ animals: [row('kept')] }), page()])

    const first = await syncAll(fetch)
    const second = await syncAll(fetch)

    expect(first).toMatchObject({ success: true, removed: 2 })
    expect(second).toMatchObject({ success: true, removed: 0 })
    expect(gets[0].searchParams.has('last_sync')).toBe(false)
    expect(gets[1].searchParams.has('last_sync')).toBe(true)
  })

  it('starts counting on a device that never recorded one, and pulls everything a day later', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-09-29T12:00:00Z'))
    await seedDevice()
    await fake.sync_meta.put({ id: 'global', last_sync: '2026-09-29T11:00:00Z' })
    const { fetch, gets } = server([page(), page(), page({ animals: [row('kept')] })])

    await syncAll(fetch)
    vi.setSystemTime(new Date('2026-09-30T11:59:00Z'))
    await syncAll(fetch)
    vi.setSystemTime(new Date('2026-09-30T12:00:00Z'))
    const third = await syncAll(fetch)

    expect(gets.map((u) => u.searchParams.has('last_sync'))).toEqual([true, true, false])
    expect(third).toMatchObject({ success: true, removed: 2 })
  })

  it('a push refused without the server copy leads to a full pull in the same sync', async () => {
    await fake.animals.put({ ...row('a1'), _dirty: false, _synced_at: '2020-01-01T00:00:00Z' })
    await fake.animals.put({ ...row('other'), _dirty: false, _synced_at: '2020-01-01T00:00:00Z' })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', name: 'Mine' })
    await fake.sync_meta.put({ id: 'global', last_sync: '2026-09-29T11:00:00Z' })
    await fake.sync_meta.put({ id: 'full_pull', last_sync: '2026-09-29T11:00:00Z' })
    const gets: URL[] = []
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return jsonResponse(200, {
          accepted: [],
          conflicts: [],
          rejected: [
            {
              model: 'animals',
              id: 'a1',
              detail: 'No tienes acceso a la sede de este registro.',
              record: null,
            },
          ],
        })
      }
      gets.push(new URL(url, 'http://x'))
      return jsonResponse(200, page())
    })

    const result = await syncAll(fetch)

    expect(gets[0].searchParams.has('last_sync')).toBe(false)
    expect(result).toMatchObject({ success: true, rejected: 1, removed: 1 })
    expect(await fake.animals.count()).toBe(0)
  })
})
