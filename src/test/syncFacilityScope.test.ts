import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// An access granted or revoked changes no row, so the incremental pull could not
// tell: the rows of a facility lost stayed readable offline until the daily full
// pull, and the older rows of a facility gained never came. The pull answer now
// states the scope it was cut by (`facility_scope`), the device remembers the one
// of its last sync, and when they differ it pulls everything again and drops what
// the user can no longer see, without ever losing a pending change.
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('@/services/auth', () => ({ getStoredToken: () => null }))
const resetWarmCache = vi.hoisted(() => vi.fn())
vi.mock('@/lib/warmCache', () => ({ resetWarmCache }))

import { db } from '@/lib/db'
import { addToOutbox } from '@/lib/outbox'
import { seedLocalDB } from '@/lib/seed'
import { pullFromServer, syncAll } from '@/lib/sync'
import { jsonResponse, resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

const SYNCED = { _dirty: false, _synced_at: '2020-01-01T00:00:00Z' }
const LAST_SYNC = '2026-09-29T11:00:00Z'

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

/** A page as the backend sends it. Without `facility_scope` it is an older backend's. */
function page(extra: Record<string, unknown> = {}) {
  return { server_timestamp: '2026-09-29T12:00:00.000000+00:00', animals: [], ...extra }
}

type PushAnswer = { status?: number; body: unknown }

/** Answers each GET with the next page, and every POST with `push`. */
function server(pages: unknown[], push: PushAnswer = { body: { accepted: [], conflicts: [] } }) {
  const gets: URL[] = []
  const posts: Record<string, unknown>[] = []
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)))
      return jsonResponse(push.status ?? 200, push.body)
    }
    gets.push(new URL(url, 'http://x'))
    const next = pages.shift()
    return next ? jsonResponse(200, next) : jsonResponse(500, {})
  })
  return { fetch, gets, posts }
}

const isFull = (url: URL) => !url.searchParams.has('last_sync')

async function ids(table: keyof FakeDb) {
  const rows = await (fake[table] as FakeDb['animals']).toArray()
  return rows.map((r) => String(r.id)).sort()
}

async function storedScope() {
  return fake.sync_meta.get('facility_scope')
}

/**
 * A device of a user who could see facilities A and B, synced an hour ago: rows
 * of both, one with no facility, and what hangs from them.
 */
async function seedDevice(scope: string[] | null = ['fac-a', 'fac-b']) {
  await fake.sync_meta.put({ id: 'global', last_sync: LAST_SYNC })
  await fake.sync_meta.put({ id: 'full_pull', last_sync: LAST_SYNC })
  await fake.sync_meta.put({ id: 'facility_scope', last_sync: null, scope })
  await fake.facilities.put({ ...row('fac-a'), ...SYNCED })
  await fake.facilities.put({ ...row('fac-b'), ...SYNCED })
  await fake.animals.put({ ...row('an-a', { facility: 'fac-a' }), ...SYNCED })
  await fake.animals.put({ ...row('an-b', { facility: 'fac-b' }), ...SYNCED })
  await fake.supplies.put({ ...row('sup-b', { facility: 'fac-b', quantity: 5 }), ...SYNCED })
  await fake.crops.put({ ...row('crop-none', { facility: null }), ...SYNCED })
  // No facility column of its own: the server cuts it through its animal.
  await fake.vaccine_records.put({ ...row('vac-b', { animal: 'an-b' }), ...SYNCED })
  await fake.purchases.put({
    ...row('buy-b', { facility: 'fac-b', items: [{ id: 'line-1', description: 'Sal' }] }),
    ...SYNCED,
  })
}

/** What a full pull brings to a user who can only see facility A. */
function onlyFacilityA(extra: Record<string, unknown> = {}) {
  return page({
    facility_scope: ['fac-a'],
    // The facilities table is not cut by scope on the server.
    facilities: [row('fac-a'), row('fac-b')],
    animals: [row('an-a', { facility: 'fac-a' })],
    ...extra,
  })
}

async function saveRead(key: string) {
  await fake.api_cache.put({ key, body: '{}', cached_at: '2026-09-29T10:00:00Z' })
}

beforeEach(() => {
  resetFakeDb(fake)
  resetWarmCache.mockReset()
  // An hour after the device last synced: its daily full pull is not due.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-09-29T12:00:00Z'))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
})

describe('a revoked facility', () => {
  it('is noticed by the incremental pull, which then pulls everything and evicts its rows', async () => {
    await seedDevice()
    const { fetch, gets } = server([page({ facility_scope: ['fac-a'] }), onlyFacilityA()])

    const result = await pullFromServer(fetch)

    expect(gets.map(isFull)).toEqual([false, true])
    expect(result).toMatchObject({ removed: 5, scopeChanged: true })
    expect(await ids('animals')).toEqual(['an-a'])
    // Gone with the facility: its supply, the record with no facility (a
    // restricted user does not get those), the vaccine record of its animal and
    // the purchase with its lines.
    expect(await ids('supplies')).toEqual([])
    expect(await ids('crops')).toEqual([])
    expect(await ids('vaccine_records')).toEqual([])
    expect(await ids('purchases')).toEqual([])
    // The server lists every facility to any role, a new sign-in included.
    expect(await ids('facilities')).toEqual(['fac-a', 'fac-b'])
    expect(await storedScope()).toMatchObject({ scope: ['fac-a'] })
  })

  it('takes the saved reads of the REST screens with it, but not the session ones', async () => {
    await seedDevice()
    for (const key of [
      '/api/v1/auth/users/me/',
      '/api/v1/billing/status/',
      '/api/v1/inventory/movements/?page_size=500',
      '/api/v1/dashboard/?facility=fac-b',
      '/api/v1/finance/summary/',
      '/api/v1/notifications/',
    ]) {
      await saveRead(key)
    }
    const { fetch } = server([page({ facility_scope: ['fac-a'] }), onlyFacilityA()])

    await pullFromServer(fetch)

    const kept = (await fake.api_cache.toArray()).map((r) => r.key).sort()
    expect(kept).toEqual(['/api/v1/auth/users/me/', '/api/v1/billing/status/'])
    // The warm-up that follows the sync saves the lists again under the new scope.
    expect(resetWarmCache).toHaveBeenCalledTimes(1)
  })

  it('goes back to pulling only what changed once it has caught up', async () => {
    await seedDevice()
    const { fetch, gets } = server([
      page({ facility_scope: ['fac-a'] }),
      onlyFacilityA(),
      page({ facility_scope: ['fac-a'] }),
    ])

    await syncAll(fetch)
    const second = await syncAll(fetch)

    expect(gets.map(isFull)).toEqual([false, true, false])
    expect(second).toMatchObject({ success: true, removed: 0 })
    expect(second).not.toHaveProperty('scopeChanged', true)
  })

  it('leaves a restricted user with no facility at all with nothing but the facilities', async () => {
    await seedDevice()
    const { fetch } = server([
      page({ facility_scope: [] }),
      page({ facility_scope: [], facilities: [row('fac-a'), row('fac-b')] }),
    ])

    await pullFromServer(fetch)

    for (const table of ['animals', 'supplies', 'crops', 'vaccine_records', 'purchases'] as const) {
      expect(await ids(table)).toEqual([])
    }
    // An empty list is a scope of its own, not "no restriction" and not "unknown".
    expect(await storedScope()).toMatchObject({ scope: [] })
  })
})

describe('a facility gained, or a restriction lifted', () => {
  it('brings the older rows of a granted facility, which no incremental pull would', async () => {
    await fake.sync_meta.put({ id: 'global', last_sync: LAST_SYNC })
    await fake.sync_meta.put({ id: 'facility_scope', last_sync: null, scope: ['fac-a'] })
    await fake.animals.put({ ...row('an-a', { facility: 'fac-a' }), ...SYNCED })
    const { fetch, gets } = server([
      page({ facility_scope: ['fac-a', 'fac-b'] }),
      page({
        facility_scope: ['fac-a', 'fac-b'],
        animals: [row('an-a', { facility: 'fac-a' }), row('an-b', { facility: 'fac-b' })],
      }),
    ])

    const result = await pullFromServer(fetch)

    expect(gets.map(isFull)).toEqual([false, true])
    expect(result.removed).toBe(0)
    expect(await ids('animals')).toEqual(['an-a', 'an-b'])
    expect(await storedScope()).toMatchObject({ scope: ['fac-a', 'fac-b'] })
  })

  it('a user promoted to admin goes from a list to no restriction and gets everything', async () => {
    await fake.sync_meta.put({ id: 'global', last_sync: LAST_SYNC })
    await fake.sync_meta.put({ id: 'facility_scope', last_sync: null, scope: ['fac-a'] })
    await fake.animals.put({ ...row('an-a', { facility: 'fac-a' }), ...SYNCED })
    const { fetch, gets } = server([
      page({ facility_scope: null }),
      page({
        facility_scope: null,
        animals: [row('an-a', { facility: 'fac-a' }), row('an-0', { facility: null })],
      }),
    ])

    await pullFromServer(fetch)

    expect(gets.map(isFull)).toEqual([false, true])
    expect(await ids('animals')).toEqual(['an-0', 'an-a'])
    const stored = await storedScope()
    expect(stored).toBeDefined()
    expect(stored?.scope).toBeNull()
  })

  it('an admin who becomes a restricted user loses the rows with no facility', async () => {
    await seedDevice(null)
    const { fetch } = server([page({ facility_scope: ['fac-a'] }), onlyFacilityA()])

    await pullFromServer(fetch)

    expect(await ids('crops')).toEqual([])
    expect(await ids('animals')).toEqual(['an-a'])
  })

  it('reads the ids in any order: the same facilities are the same scope', async () => {
    await seedDevice(['fac-a', 'fac-b'])
    const { fetch, gets } = server([page({ facility_scope: ['fac-b', 'fac-a'] })])

    const result = await pullFromServer(fetch)

    expect(gets).toHaveLength(1)
    expect(result).toEqual({ pulled: expect.any(Object), removed: 0 })
    expect(await ids('animals')).toEqual(['an-a', 'an-b'])
  })
})

describe('pending changes of this device', () => {
  it('an edit that points at the facility lost is pushed first and lands in the tray', async () => {
    await seedDevice()
    await addToOutbox('animals', 'update', 'an-b', { id: 'an-b', name: 'Mine', version: 1 })
    await fake.animals.update('an-b', { name: 'Mine', _dirty: true, _synced_at: null })
    const { fetch, gets, posts } = server([onlyFacilityA()], {
      body: {
        accepted: [],
        conflicts: [],
        rejected: [
          {
            model: 'animals',
            id: 'an-b',
            detail: 'No tienes acceso a la sede de este registro.',
            record: null,
          },
        ],
      },
    })

    const result = await syncAll(fetch)

    // Sent before anything was dropped, and refused by the server, not by the device.
    expect(posts).toHaveLength(1)
    expect(posts[0].animals).toEqual([expect.objectContaining({ id: 'an-b', name: 'Mine' })])
    expect(result).toMatchObject({ success: true, rejected: 1, scopeChanged: true })
    expect(await fake.sync_rejections.get('animals:an-b')).toMatchObject({
      operation: 'update',
      label: 'Mine',
      message: 'No tienes acceso a la sede de este registro.',
    })
    // That refusal already asked for a full pull: one request settles both.
    expect(gets.map(isFull)).toEqual([true])
    expect(await ids('animals')).toEqual(['an-a'])
    expect(await fake.outbox.count()).toBe(0)
    expect(await storedScope()).toMatchObject({ scope: ['fac-a'] })
  })

  it('a change in a facility the user keeps is pushed and stays', async () => {
    await seedDevice()
    await addToOutbox('animals', 'update', 'an-a', { id: 'an-a', name: 'Mine', version: 1 })
    await fake.animals.update('an-a', { name: 'Mine', _dirty: true, _synced_at: null })
    const { fetch, posts } = server(
      [
        page({ facility_scope: ['fac-a'] }),
        onlyFacilityA({ animals: [row('an-a', { facility: 'fac-a', name: 'Mine', version: 2 })] }),
      ],
      { body: { accepted: ['an-a'], conflicts: [] } },
    )

    const result = await syncAll(fetch)

    expect(posts).toHaveLength(1)
    expect(result).toMatchObject({ success: true, pushed: 1, rejected: 0 })
    expect(await fake.animals.get('an-a')).toMatchObject({ name: 'Mine', _dirty: false })
    expect(await fake.sync_rejections.count()).toBe(0)
  })

  it('are never dropped by the eviction when the push could not settle them', async () => {
    await seedDevice()
    // One edit and one creation in the facility lost, still queued.
    await addToOutbox('animals', 'update', 'an-b', { id: 'an-b', name: 'Mine', version: 1 })
    await fake.animals.update('an-b', { name: 'Mine', _dirty: true, _synced_at: null })
    await addToOutbox('supplies', 'create', 'sup-new', { id: 'sup-new', facility: 'fac-b' })
    await fake.supplies.put({
      ...row('sup-new', { facility: 'fac-b' }),
      _dirty: true,
      _synced_at: null,
    })
    // A read-only account: the push is refused as a whole, nothing is answered.
    const { fetch, gets } = server([page({ facility_scope: ['fac-a'] }), onlyFacilityA()], {
      status: 403,
      body: { detail: 'Tu cuenta está en modo lectura.', billing_status: 'past_due' },
    })

    const result = await syncAll(fetch)

    expect(result).toMatchObject({ success: true, readOnly: true, scopeChanged: true })
    expect(gets.map(isFull)).toEqual([false, true])
    // Clean rows of the facility lost are gone; the two with a change are kept.
    expect(await ids('animals')).toEqual(['an-a', 'an-b'])
    expect(await ids('supplies')).toEqual(['sup-new'])
    expect(await ids('purchases')).toEqual([])
    expect(await fake.animals.get('an-b')).toMatchObject({ name: 'Mine', _dirty: true })
    const queued = (await fake.outbox.toArray()).map((e) => `${e.operation}:${e.record_id}`)
    expect(queued.sort()).toEqual(['create:sup-new', 'update:an-b'])
    expect(await fake.sync_rejections.count()).toBe(0)
  })
})

describe('compatibility', () => {
  it('an older backend, with no facility_scope, changes nothing', async () => {
    await seedDevice()
    await saveRead('/api/v1/inventory/movements/?page_size=500')
    const { fetch, gets } = server([page()])

    const result = await pullFromServer(fetch)

    expect(gets.map(isFull)).toEqual([false])
    expect(result).toEqual({ pulled: expect.any(Object), removed: 0 })
    expect(await ids('animals')).toEqual(['an-a', 'an-b'])
    expect(await ids('crops')).toEqual(['crop-none'])
    expect(await fake.api_cache.count()).toBe(1)
    expect(resetWarmCache).not.toHaveBeenCalled()
    // The scope it knew from a newer backend is kept for when the field is back.
    expect(await storedScope()).toMatchObject({ scope: ['fac-a', 'fac-b'] })
  })

  it('an older backend never makes a device record a scope or wipe anything', async () => {
    await fake.sync_meta.put({ id: 'global', last_sync: LAST_SYNC })
    await fake.animals.put({ ...row('an-b', { facility: 'fac-b' }), ...SYNCED })
    const { fetch, gets } = server([page(), page()])

    await syncAll(fetch)
    await syncAll(fetch)

    expect(gets.map(isFull)).toEqual([false, false])
    expect(await storedScope()).toBeUndefined()
    expect(await ids('animals')).toEqual(['an-b'])
  })

  it.each([
    ['a string', 'fac-a'],
    ['a list that is not of ids', [1, 2]],
    ['an object', { ids: ['fac-a'] }],
  ])('a facility_scope that is %s is read as not stated', async (_label, value) => {
    await seedDevice()
    const { fetch, gets } = server([page({ facility_scope: value })])

    const result = await pullFromServer(fetch)

    expect(gets).toHaveLength(1)
    expect(result.removed).toBe(0)
    expect(await ids('animals')).toEqual(['an-a', 'an-b'])
    expect(await storedScope()).toMatchObject({ scope: ['fac-a', 'fac-b'] })
  })

  it('a device that synced before the scope existed pulls everything once to learn it', async () => {
    await fake.sync_meta.put({ id: 'global', last_sync: LAST_SYNC })
    await fake.animals.put({ ...row('an-a', { facility: 'fac-a' }), ...SYNCED })
    await fake.animals.put({ ...row('an-b', { facility: 'fac-b' }), ...SYNCED })
    const { fetch, gets } = server([
      page({ facility_scope: ['fac-a'] }),
      onlyFacilityA(),
      page({ facility_scope: ['fac-a'] }),
    ])

    await syncAll(fetch)
    await syncAll(fetch)

    expect(gets.map(isFull)).toEqual([false, true, false])
    expect(await ids('animals')).toEqual(['an-a'])
    expect(await storedScope()).toMatchObject({ scope: ['fac-a'] })
  })
})

describe('a device that is just starting', () => {
  it('records the scope it was seeded with, so its first sync pulls only what changed', async () => {
    const { fetch, gets } = server([onlyFacilityA(), page({ facility_scope: ['fac-a'] })])

    const seeded = await seedLocalDB(fetch as never)
    await saveRead('/api/v1/notifications/')
    const result = await syncAll(fetch)

    expect(seeded).toMatchObject({ success: true })
    expect(await storedScope()).toMatchObject({ scope: ['fac-a'] })
    expect(gets.map(isFull)).toEqual([true, false])
    expect(result).toMatchObject({ success: true, removed: 0 })
    expect(await fake.api_cache.count()).toBe(1)
  })

  it('with no seed, its first pull is already full: it records the scope and drops no saved read', async () => {
    await saveRead('/api/v1/notifications/')
    const { fetch, gets } = server([onlyFacilityA()])

    const result = await pullFromServer(fetch)

    expect(gets.map(isFull)).toEqual([true])
    expect(result.scopeChanged).toBe(false)
    expect(await storedScope()).toMatchObject({ scope: ['fac-a'] })
    expect(await fake.api_cache.count()).toBe(1)
    expect(resetWarmCache).not.toHaveBeenCalled()
  })

  it('seeded from an older backend records no scope', async () => {
    const { fetch } = server([page({ animals: [row('an-a')] })])

    await seedLocalDB(fetch as never)

    expect(await storedScope()).toBeUndefined()
    expect(await ids('animals')).toEqual(['an-a'])
  })
})

describe('a catch-up that could not finish', () => {
  it('is tried again on the next sync when the full pull fails', async () => {
    await seedDevice()
    await saveRead('/api/v1/notifications/')
    // The second request of the first sync, the full pull, gets a 500.
    const { fetch, gets } = server([
      page({ facility_scope: ['fac-a'] }),
      null,
      page({ facility_scope: ['fac-a'] }),
      onlyFacilityA(),
    ])

    const first = await syncAll(fetch)

    expect(first).toMatchObject({ success: false })
    expect(await ids('animals')).toEqual(['an-a', 'an-b'])
    // Not taken for done: the scope it trusted is forgotten, and nothing was dropped yet.
    expect(await storedScope()).toBeUndefined()
    expect(await fake.api_cache.count()).toBe(1)

    const second = await syncAll(fetch)

    expect(second).toMatchObject({ success: true, scopeChanged: true })
    expect(gets.map(isFull)).toEqual([false, true, false, true])
    expect(await ids('animals')).toEqual(['an-a'])
    expect(await storedScope()).toMatchObject({ scope: ['fac-a'] })
    expect(await fake.api_cache.count()).toBe(0)
  })

  it('records nothing when the full pull could not read every page', async () => {
    await seedDevice()
    const { fetch } = server([
      page({ facility_scope: ['fac-a'] }),
      // More animals are left, but no cursor to read them with.
      onlyFacilityA({ animals_has_more: true }),
    ])

    const result = await pullFromServer(fetch)

    expect(result.removed).toBe(0)
    expect(await ids('animals')).toEqual(['an-a', 'an-b'])
    expect(await storedScope()).toBeUndefined()
  })

  it('records nothing when the scope moved again between the pages of the full pull', async () => {
    await seedDevice()
    const { fetch, gets } = server([
      page({ facility_scope: ['fac-a'] }),
      onlyFacilityA({ animals_has_more: true, animals_cursor: 'c1' }),
      page({ facility_scope: ['fac-a', 'fac-b'], animals: [row('an-b', { facility: 'fac-b' })] }),
    ])

    await pullFromServer(fetch)

    expect(gets).toHaveLength(3)
    expect(await storedScope()).toBeUndefined()
  })

  it('a later page that states no scope does not unsettle the walk', async () => {
    await seedDevice(['fac-a'])
    const { fetch, gets } = server([
      page({ facility_scope: ['fac-a'], animals_has_more: true, animals_cursor: 'c1' }),
      page({ animals: [row('an-a', { facility: 'fac-a' })] }),
    ])

    await pullFromServer(fetch)

    expect(gets).toHaveLength(2)
    expect(await storedScope()).toMatchObject({ scope: ['fac-a'] })
  })
})
