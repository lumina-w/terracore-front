import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { db } from '@/lib/db'
import { fetchWithAuth, saveTokens } from '@/services/auth'
import { OfflineError, isStale, markFresh, readCachedList } from '@/lib/apiCache'
import { filterCropsLocally } from '@/features/cultivos/cultivosService'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'
import type { Crop } from '@/features/cultivos/types'

const fake = db as unknown as FakeDb

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

let online = true
const flush = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => {
  resetFakeDb(fake)
  online = true
  markFresh()
  saveTokens('access-1', 'refresh-1')
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      if (!online) throw new TypeError('Failed to fetch')
      const url = String(input)
      if (url.includes('/dashboard/')) return json(200, { kpis: [1, 2] })
      if (url.includes('/sync/')) return json(200, { ok: true })
      return json(200, { results: [], next: null })
    }),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  sessionStorage.clear()
})

describe('fetchWithAuth offline', () => {
  it('answers a GET from the last saved copy when the server is unreachable', async () => {
    const live = await fetchWithAuth('/api/v1/dashboard/?facility=f1')
    expect(await live.json()).toEqual({ kpis: [1, 2] })
    await flush()

    online = false
    const saved = await fetchWithAuth('/api/v1/dashboard/?facility=f1')
    expect(saved.ok).toBe(true)
    expect(await saved.json()).toEqual({ kpis: [1, 2] })
    expect(isStale()).toBe(true)
  })

  it('keeps one copy per query string', async () => {
    await fetchWithAuth('/api/v1/dashboard/?facility=f1')
    await flush()
    online = false
    await expect(fetchWithAuth('/api/v1/dashboard/?facility=f2')).rejects.toBeInstanceOf(
      OfflineError,
    )
  })

  it('says there is nothing saved, in Spanish, instead of a raw network error', async () => {
    online = false
    await expect(fetchWithAuth('/api/v1/billing/status/')).rejects.toThrow(/Sin conexión/)
  })

  it('rejects a write with the offline message, still a TypeError for the outbox code', async () => {
    online = false
    const err = await fetchWithAuth('/api/v1/crops/', { method: 'POST', body: '{}' }).catch(
      (e) => e,
    )
    expect(err).toBeInstanceOf(OfflineError)
    expect(err).toBeInstanceOf(TypeError)
    expect(err.message).toContain('necesita internet')
  })

  it('never saves or serves the sync endpoint', async () => {
    await fetchWithAuth('/api/v1/sync/')
    await flush()
    expect(await db.api_cache.count()).toBe(0)
    online = false
    await expect(fetchWithAuth('/api/v1/sync/')).rejects.toBeInstanceOf(OfflineError)
  })

  it('keeps the session when the refresh cannot reach the server', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/auth/refresh/')) throw new TypeError('Failed to fetch')
      return json(401, { detail: 'expired' })
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchWithAuth('/api/v1/crops/')).rejects.toBeInstanceOf(TypeError)
    expect(localStorage.getItem('tc_refresh')).toBe('cookie')
  })

  it('serves the saved copy when a proxy answers 503 for a server that is down', async () => {
    await fetchWithAuth('/api/v1/dashboard/')
    await flush()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(503, { detail: 'down' })),
    )
    const res = await fetchWithAuth('/api/v1/dashboard/')
    expect(await res.json()).toEqual({ kpis: [1, 2] })
  })
})

describe('Cultivos filters', () => {
  const crops: Crop[] = [
    {
      id: '1',
      code: 'PLA-1',
      type: 'frutales',
      name: 'Plátano',
      location: 'Lote 1',
      variety: 'Hartón',
      area_hectares: '2',
      planting_date: '2026-01-01',
      status: 'activo',
      close_reason: null,
      closed_at: null,
      loss_cause: '',
      close_note: '',
      partial_losses: [],
      facility: null,
      note: '',
    },
    {
      id: '2',
      code: 'CAC-1',
      type: 'bebidas',
      name: 'Cacao',
      location: 'Lote 1',
      variety: 'CCN-51',
      area_hectares: '1',
      planting_date: '2026-02-01',
      status: 'cosechado',
      close_reason: null,
      closed_at: null,
      loss_cause: '',
      close_note: '',
      partial_losses: [],
      facility: null,
      note: 'lote norte',
    },
  ]

  it('filters the saved list locally like the server would', () => {
    expect(filterCropsLocally(crops, { type: 'bebidas' }).map((c) => c.id)).toEqual(['2'])
    expect(filterCropsLocally(crops, { status: 'activo' }).map((c) => c.id)).toEqual(['1'])
    expect(filterCropsLocally(crops, { search: 'NORTE' }).map((c) => c.id)).toEqual(['2'])
    expect(filterCropsLocally(crops, { type: 'all', status: 'all' })).toHaveLength(2)
  })

  it('walks every saved page of a list', async () => {
    await db.api_cache.put({
      key: '/api/v1/x/',
      body: JSON.stringify({ results: [1], next: 'https://h.test/api/v1/x/?page=2' }),
      cached_at: 'now',
    })
    await db.api_cache.put({
      key: '/api/v1/x/?page=2',
      body: JSON.stringify({ results: [2], next: null }),
      cached_at: 'now',
    })
    expect(await readCachedList<number>('/api/v1/x/')).toEqual([1, 2])
    expect(await readCachedList<number>('/api/v1/never/')).toBeNull()
  })
})
