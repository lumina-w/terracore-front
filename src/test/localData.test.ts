import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { db } from '@/lib/db'
import { claimLocalData, clearLocalData, ownerFromToken, pendingCount } from '@/lib/localData'
import { logoutUser } from '@/services/auth'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

function token(claims: Record<string, unknown>): string {
  const segment = btoa(JSON.stringify(claims))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return `header.${segment}.signature`
}

async function fill() {
  await fake.animals.put({ id: 'a1' })
  await fake.supplies.put({ id: 's1' })
  await fake.tools.put({ id: 't1' })
  await fake.production_batches.put({ id: 'p1' })
  await fake.vaccine_records.put({ id: 'v1' })
  await fake.outbox.add({ model: 'animals', record_id: 'a1', operation: 'update', payload: {} })
  await fake.sync_meta.put({ id: 'global', last_sync: '2026-09-25T10:00:00Z' })
  await fake.sync_rejections.put({ id: 'animals:a1', model: 'animals', record_id: 'a1' })
  await fake.crops.put({ id: 'c1' })
  await fake.facilities.put({ id: 'f1' })
  await fake.suppliers.put({ id: 'sp1' })
  await fake.purchases.put({ id: 'pu1' })
  await fake.losses.put({ id: 'l1' })
  await fake.pending_actions.add({ method: 'POST', url: '/api/v1/auth/users/', label: 'Invitar' })
  await fake.api_cache.put({ key: '/api/v1/auth/users/', body: '{}', cached_at: 'then' })
}

async function total() {
  const tables = [
    fake.animals,
    fake.supplies,
    fake.tools,
    fake.production_batches,
    fake.vaccine_records,
    fake.outbox,
    fake.sync_meta,
    fake.sync_rejections,
    fake.crops,
    fake.facilities,
    fake.suppliers,
    fake.purchases,
    fake.losses,
    fake.pending_actions,
    fake.api_cache,
  ]
  const counts = await Promise.all(tables.map((t) => t.count()))
  return counts.reduce((a, b) => a + b, 0)
}

beforeEach(() => resetFakeDb(fake))

describe('clearLocalData', () => {
  it('empties the data tables, the outbox, the refusals and the last_sync marker', async () => {
    await fill()

    await clearLocalData()

    expect(await total()).toBe(0)
    expect(await fake.sync_meta.get('global')).toBeUndefined()
  })
})

describe('ownerFromToken', () => {
  it('reads tenant and user from the access token', () => {
    expect(ownerFromToken(token({ tenant_id: 't-1', user_id: 'u-1' }))).toBe('t-1:u-1')
  })

  it('answers null when there is nothing to read', () => {
    expect(ownerFromToken(null)).toBeNull()
    expect(ownerFromToken('not-a-jwt')).toBeNull()
    expect(ownerFromToken('a.%%%.c')).toBeNull()
    expect(ownerFromToken(token({ tenant_id: 't-1' }))).toBeNull()
  })
})

describe('claimLocalData', () => {
  it('keeps everything for the same user', async () => {
    await fill()
    await fake.sync_meta.put({ id: 'owner', last_sync: null, owner: 't:u1' })

    await claimLocalData('t:u1')

    expect(await fake.animals.get('a1')).toBeDefined()
    expect(await fake.outbox.count()).toBe(1)
  })

  it('wipes what another user left, outbox included', async () => {
    await fill()
    await fake.sync_meta.put({ id: 'owner', last_sync: null, owner: 't:u1' })

    await claimLocalData('t:u2')

    expect(await fake.animals.get('a1')).toBeUndefined()
    expect(await fake.outbox.count()).toBe(0)
    expect(await fake.sync_meta.get('global')).toBeUndefined()
    expect(await fake.sync_meta.get('owner')).toMatchObject({ owner: 't:u2' })
  })

  it('keeps an untagged database that still has edits to sync', async () => {
    await fill()

    await claimLocalData('t:u1')

    expect(await fake.outbox.count()).toBe(1)
    expect(await fake.sync_meta.get('owner')).toMatchObject({ owner: 't:u1' })
  })

  it('wipes an untagged database with nothing pending', async () => {
    await fill()
    await fake.outbox.clear()
    await fake.pending_actions.clear()

    await claimLocalData('t:u1')

    expect(await fake.animals.get('a1')).toBeUndefined()
    expect(await fake.sync_meta.get('global')).toBeUndefined()
  })

  it('does nothing without an owner', async () => {
    await fill()
    await claimLocalData(null)
    expect(await fake.animals.get('a1')).toBeDefined()
  })
})

describe('every module and the queue of deferred actions go with the rest', () => {
  it('clearLocalData wipes the tables of crops, facilities, finance and the pending actions', async () => {
    await fill()
    await clearLocalData()
    expect(await total()).toBe(0)
  })

  it('a different user logging in never inherits the pending actions of the last one', async () => {
    await fill()
    await fake.sync_meta.put({ id: 'owner', last_sync: null, owner: 't1:u1' })

    await claimLocalData('t1:u2')

    expect(await fake.pending_actions.count()).toBe(0)
    expect(await fake.crops.count()).toBe(0)
  })

  it('the same user logging back in keeps what is still waiting to sync', async () => {
    await fill()
    await fake.sync_meta.put({ id: 'owner', last_sync: null, owner: 't1:u1' })

    await claimLocalData('t1:u1')

    expect(await fake.pending_actions.count()).toBe(1)
    expect(await fake.crops.count()).toBe(1)
  })

  it('pendingCount adds the outbox entries and the deferred actions', async () => {
    expect(await pendingCount()).toBe(0)
    await fake.outbox.add({ model: 'crops', record_id: 'c1', operation: 'create', payload: {} })
    await fake.pending_actions.add({ method: 'PATCH', url: '/api/v1/billing/status/' })
    await fake.pending_actions.add({ method: 'POST', url: '/api/v1/billing/cancel/' })
    expect(await pendingCount()).toBe(3)
  })

  it('an unowned database with only deferred actions is not wiped on the first run', async () => {
    await fake.pending_actions.add({ method: 'POST', url: '/api/v1/auth/users/' })
    await fake.animals.put({ id: 'a1' })

    await claimLocalData('t1:u1')

    expect(await fake.pending_actions.count()).toBe(1)
    expect(await fake.animals.count()).toBe(1)
  })
})

describe('the API answers an older service worker kept in Cache Storage', () => {
  /** jsdom has no Cache API: each test puts its own in place. */
  function stubCaches(deleteCache: (name: string) => Promise<boolean>) {
    const del = vi.fn(deleteCache)
    vi.stubGlobal('caches', { delete: del })
    return del
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('go with the rest when the local data is wiped', async () => {
    const del = stubCaches(async () => true)
    await fill()

    await clearLocalData()

    expect(del).toHaveBeenCalledTimes(1)
    expect(del).toHaveBeenCalledWith('api-cache')
    expect(await total()).toBe(0)
  })

  it('go when a different account takes over the device', async () => {
    const del = stubCaches(async () => true)
    await fill()
    await fake.sync_meta.put({ id: 'owner', last_sync: null, owner: 't:u1' })

    await claimLocalData('t:u2')

    expect(del).toHaveBeenCalledWith('api-cache')
    expect(await fake.api_cache.count()).toBe(0)
  })

  it('go on sign-out, which does not wait for Cache Storage to answer', async () => {
    const del = stubCaches(() => new Promise<boolean>(() => {}))
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    )
    localStorage.setItem('tc_access', 'access')
    localStorage.setItem('tc_refresh', 'refresh')
    await fill()

    await logoutUser()

    expect(del).toHaveBeenCalledWith('api-cache')
    expect(localStorage.getItem('tc_access')).toBeNull()
    expect(await total()).toBe(0)
  })

  it('never make the wipe fail when Cache Storage refuses', async () => {
    const del = stubCaches(async () => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    })
    await fill()

    await expect(clearLocalData()).resolves.toBeUndefined()

    expect(del).toHaveBeenCalledTimes(1)
    expect(await total()).toBe(0)
  })

  it('leave the wipe as it was where there is no Cache API', async () => {
    expect('caches' in window).toBe(false)
    await fill()

    await expect(clearLocalData()).resolves.toBeUndefined()

    expect(await total()).toBe(0)
  })
})
