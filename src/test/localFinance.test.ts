import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  getStoredToken: () => localStorage.getItem('tc_access'),
}))

import { db } from '@/lib/db'
import { fetchWithAuth } from '@/services/auth'
import { OfflineError, STALE_HEADER } from '@/lib/apiCache'
import { writeStatusCache } from '@/lib/statusCache'
import { loadLoteCosts, loadStatements, loadSummary } from '@/features/finance/localFinance'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

const page = (body: unknown, stale = false) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json', ...(stale ? { [STALE_HEADER]: 'then' } : {}) },
  })

function signIn(plan: string | null) {
  const claims = btoa(JSON.stringify({ user_id: 'u-1', tenant_id: 't-1' }))
  localStorage.setItem('tc_access', `h.${claims}.s`)
  if (plan) writeStatusCache({ plan })
}

const thisMonth = () => new Date().toISOString().slice(0, 7)

beforeEach(() => {
  resetFakeDb(fake)
  localStorage.clear()
  vi.mocked(fetchWithAuth).mockReset()
})
afterEach(() => localStorage.clear())

describe('loadSummary', () => {
  it('takes the server figure when it answered', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      page({ plan_level: 'profesional', ingresos_mes: 99 }),
    )

    const r = await loadSummary(null)

    expect(r.source).toBe('server')
    expect(r.summary.ingresos_mes).toBe(99)
  })

  it('computes it from Dexie when the answer is the saved copy', async () => {
    signIn('profesional')
    // Revenue is the registered sales: 4 x 5.
    await fake.sales.put({
      id: 'sa',
      date: `${thisMonth()}-02`,
      quantity: '4',
      unit_price: '5',
      total: '20.00',
      product: 'leche',
      facility: null,
    })
    vi.mocked(fetchWithAuth).mockResolvedValue(
      page({ plan_level: 'profesional', ingresos_mes: 1 }, true),
    )

    const r = await loadSummary(null)

    expect(r.source).toBe('local')
    expect(r.summary.ingresos_mes).toBe(20)
    expect(r.summary.plan_level).toBe('profesional')
  })

  it('computes it when nothing was ever saved for the screen (the request fails offline)', async () => {
    signIn('semilla')
    vi.mocked(fetchWithAuth).mockRejectedValue(new OfflineError())

    const r = await loadSummary(null)

    expect(r.source).toBe('local')
    expect(r.summary.plan_level).toBe('semilla')
    expect(r.summary.herramientas_aplica).toBe(false)
  })

  it('shows the saved figure, labelled, when the plan is not known to compute with', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(page({ ingresos_mes: 7 }, true))

    const r = await loadSummary(null)

    expect(r.source).toBe('saved')
    expect(r.summary.ingresos_mes).toBe(7)
  })

  it('does not hide a real error behind the local figure', async () => {
    signIn('semilla')
    vi.mocked(fetchWithAuth).mockResolvedValue(new Response('{"detail":"x"}', { status: 500 }))
    await expect(loadSummary(null)).rejects.toThrow()
  })

  it('passes the facility on to the request', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(page({ plan_level: 'semilla' }))
    await loadSummary('f-1')
    expect(vi.mocked(fetchWithAuth).mock.calls[0][0]).toBe('/api/v1/finance/summary/?facility=f-1')
  })
})

describe('loadLoteCosts', () => {
  it('derives the profitability from the batches when offline', async () => {
    await fake.production_batches.put({
      id: 'b-1',
      batch_code: 'L-1',
      date: '2026-09-01',
      product_type: 'leche',
      quantity: '10',
      sale_price: '3',
      facility: 'f-1',
      supplies_used: [],
    })
    await fake.production_batches.put({
      id: 'b-2',
      batch_code: 'L-2',
      date: '2026-09-01',
      product_type: 'leche',
      quantity: '1',
      sale_price: '3',
      facility: 'f-2',
      supplies_used: [],
    })
    vi.mocked(fetchWithAuth).mockRejectedValue(new OfflineError())

    const r = await loadLoteCosts('f-1')

    expect(r.source).toBe('local')
    expect(r.rows.map((x) => x.batch_code)).toEqual(['L-1'])
  })

  it('walks every page of the server answer', async () => {
    vi.mocked(fetchWithAuth)
      .mockResolvedValueOnce(
        page({ results: [{ id: 'a' }], next: 'https://h.test/api/v1/finance/batch-costs/?page=2' }),
      )
      .mockResolvedValueOnce(page({ results: [{ id: 'b' }], next: null }))

    const r = await loadLoteCosts(null)

    expect(r.rows.map((x) => x.id)).toEqual(['a', 'b'])
    expect(vi.mocked(fetchWithAuth).mock.calls[1][0]).toBe('/api/v1/finance/batch-costs/?page=2')
  })
})

describe('loadStatements', () => {
  it('shows this month computed here on top of the saved history when offline', async () => {
    signIn('profesional')
    const closed = {
      id: 'srv-old',
      period_start: '2026-01-01',
      period_end: '2026-01-31',
      period_type: 'mensual',
      plan_level: 'profesional',
      revenue_total: '5.00',
      is_closed: true,
    }
    await fake.api_cache.put({
      key: '/api/v1/finance/statements/',
      body: JSON.stringify({ results: [closed], next: null }),
      cached_at: 'then',
    })
    vi.mocked(fetchWithAuth).mockResolvedValue(page({ results: [closed], next: null }, true))

    const r = await loadStatements(null)

    expect(r.source).toBe('local')
    expect(r.rows).toHaveLength(2)
    expect(r.rows[0].id).toMatch(/^local-/)
    expect(r.rows[1].id).toBe('srv-old')
  })

  it('has this month even when the history was never saved', async () => {
    signIn('semilla')
    vi.mocked(fetchWithAuth).mockRejectedValue(new OfflineError())

    const r = await loadStatements(null)

    expect(r.source).toBe('local')
    expect(r.rows).toHaveLength(1)
  })
})
