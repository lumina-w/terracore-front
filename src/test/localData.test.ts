import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())

import { db } from '@/lib/db'
import { claimLocalData, clearLocalData, ownerFromToken } from '@/lib/localData'
import { resetFakeDb, type FakeDb } from './fakeDexie'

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
