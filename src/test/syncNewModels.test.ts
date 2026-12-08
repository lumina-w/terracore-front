import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('@/services/auth', () => ({ getStoredToken: () => localStorage.getItem('tc_access') }))

import { db } from '@/lib/db'
import { addToOutbox } from '@/lib/outbox'
import { writeStatusCache } from '@/lib/statusCache'
import { SYNC_MODELS, pullFromServer, pushToServer, syncAll } from '@/lib/sync'
import { jsonResponse, resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

const row = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  version: 1,
  updated_at: '2026-09-25T10:00:00.000000+00:00',
  deleted_at: null,
  ...extra,
})

function emptyPage(extra: Record<string, unknown> = {}) {
  return {
    server_timestamp: '2026-09-25T12:00:00.654321+00:00',
    ...Object.fromEntries(SYNC_MODELS.map((m) => [m, []])),
    ...extra,
  }
}

function fetcher(push: unknown, pages: unknown[] = [emptyPage()]) {
  const calls: { url: string; init?: RequestInit }[] = []
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    if (init?.method === 'POST') return jsonResponse(200, push)
    return jsonResponse(200, pages.shift() ?? emptyPage())
  })
  return {
    fetch,
    calls,
    body: () => JSON.parse(String(calls.find((c) => c.init?.method === 'POST')?.init?.body)),
  }
}

beforeEach(() => {
  resetFakeDb(fake)
  localStorage.clear()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('the models that joined /sync/', () => {
  it('lists every model in push order: what others point at goes first', () => {
    expect([...SYNC_MODELS]).toEqual([
      'facilities',
      'locations',
      'crops',
      'suppliers',
      'animals',
      'supplies',
      'tools',
      'tool_maintenances',
      'production_batches',
      'batch_movements',
      'vaccine_records',
      'purchases',
      'workers',
      'sales',
      'expenses',
      'work_logs',
      'payments',
      'losses',
    ])
    expect(SYNC_MODELS.indexOf('workers')).toBeLessThan(SYNC_MODELS.indexOf('work_logs'))
    expect(SYNC_MODELS.indexOf('production_batches')).toBeLessThan(
      SYNC_MODELS.indexOf('batch_movements'),
    )
    expect(SYNC_MODELS.indexOf('sales')).toBeLessThan(SYNC_MODELS.indexOf('payments'))
    expect(SYNC_MODELS.indexOf('expenses')).toBeLessThan(SYNC_MODELS.indexOf('payments'))
    expect(SYNC_MODELS.indexOf('facilities')).toBeLessThan(SYNC_MODELS.indexOf('animals'))
    expect(SYNC_MODELS.indexOf('suppliers')).toBeLessThan(SYNC_MODELS.indexOf('purchases'))
    expect(SYNC_MODELS.indexOf('supplies')).toBeLessThan(SYNC_MODELS.indexOf('losses'))
    expect(SYNC_MODELS.indexOf('tools')).toBeLessThan(SYNC_MODELS.indexOf('tool_maintenances'))
  })

  it('a pull fills the five new tables, a purchase with its lines, and applies deletions', async () => {
    await fake.crops.put({ id: 'c-gone', code: 'X' })
    const { fetch } = fetcher(null, [
      emptyPage({
        facilities: [row('f-1', { name: 'Norte', is_active: true })],
        crops: [
          row('c-1', { code: 'PLA-001' }),
          row('c-gone', { deleted_at: '2026-09-25T11:00:00Z' }),
        ],
        suppliers: [row('s-1', { name: 'Agro' })],
        purchases: [
          row('p-1', {
            supplier: 's-1',
            items: [{ id: 'i-1', quantity: '2.00', unit_cost: '5.00' }],
          }),
        ],
        losses: [row('l-1', { cause: 'robo' })],
      }),
    ])

    const { pulled } = await pullFromServer(fetch)

    expect(pulled).toMatchObject({ facilities: 1, crops: 2, suppliers: 1, purchases: 1, losses: 1 })
    expect((await fake.facilities.toArray()).map((r) => r.id)).toEqual(['f-1'])
    expect((await fake.crops.toArray()).map((r) => r.id)).toEqual(['c-1'])
    const purchase = await fake.purchases.get('p-1')
    expect(purchase?.items).toHaveLength(1)
    expect(purchase?._dirty).toBe(false)
    expect(await fake.losses.count()).toBe(1)
  })

  it('a full pull drops what the user can no longer see in the new tables too', async () => {
    await fake.crops.put({
      id: 'c-old',
      code: 'OLD',
      _dirty: false,
      _synced_at: '2020-01-01T00:00:00Z',
    })
    const { fetch } = fetcher(null, [emptyPage({ crops: [row('c-1', { code: 'A' })] })])

    await pullFromServer(fetch, { full: true })

    expect((await fake.crops.toArray()).map((r) => r.id)).toEqual(['c-1'])
  })

  it('a push carries a facility and what lives in it, a purchase with its lines', async () => {
    await fake.facilities.put({ id: 'f-1', name: 'Nueva', version: 1 })
    await addToOutbox('facilities', 'create', 'f-1', { id: 'f-1', name: 'Nueva' })
    await fake.crops.put({ id: 'c-1', code: 'CAC-001', version: 1 })
    await addToOutbox('crops', 'create', 'c-1', { id: 'c-1', code: 'CAC-001', facility: 'f-1' })
    await fake.purchases.put({ id: 'p-1', version: 1 })
    await addToOutbox('purchases', 'create', 'p-1', {
      id: 'p-1',
      supplier: 's-1',
      items: [{ id: 'i-1', quantity: '1', unit_cost: '2' }],
    })
    const { fetch, body } = fetcher({
      accepted: ['f-1', 'c-1', 'p-1'],
      conflicts: [],
      rejected: [],
    })

    const result = await pushToServer(fetch)

    expect(Object.keys(body()).sort()).toEqual(['crops', 'facilities', 'purchases'])
    expect(body().purchases[0].items).toHaveLength(1)
    expect(result.pushed).toBe(3)
    expect(await fake.outbox.count()).toBe(0)
    expect((await fake.facilities.get('f-1'))?._dirty).toBe(false)
  })
})

describe('refusals of the new models', () => {
  it('a facility over the plan cap lands in the tray with the upgrade hint, not the raw code', async () => {
    localStorage.setItem(
      'tc_access',
      `h.${btoa(JSON.stringify({ user_id: 'u', tenant_id: 't' }))}.s`,
    )
    writeStatusCache({ plan: 'semilla' })
    await fake.facilities.put({ id: 'f-2', name: 'Segunda sede', version: 1 })
    await addToOutbox('facilities', 'create', 'f-2', { id: 'f-2', name: 'Segunda sede' })
    const { fetch } = fetcher({
      accepted: [],
      conflicts: [],
      rejected: [
        {
          model: 'facilities',
          id: 'f-2',
          code: 'plan_limit_reached',
          detail: 'Alcanzaste el límite de 1 sede en tu plan SEMILLA.',
          errors: {
            code: 'plan_limit_reached',
            resource: 'facilities',
            limit: 1,
            next_plan: 'profesional',
          },
          record: null,
        },
      ],
    })

    await pushToServer(fetch)

    const [rejection] = await fake.sync_rejections.toArray()
    expect(rejection).toMatchObject({
      id: 'facilities:f-2',
      model: 'facilities',
      operation: 'create',
      label: 'Segunda sede',
    })
    expect(rejection.message).toBe(
      'Alcanzaste el límite de 1 sede en tu plan SEMILLA. Mejorar a Profesional para tener más sedes.',
    )
    // the refused creation is undone on this device
    expect(await fake.facilities.get('f-2')).toBeUndefined()
    expect(await fake.outbox.count()).toBe(0)
  })

  it('a refused purchase is named by its invoice and a refused crop by its variety and code', async () => {
    await fake.purchases.put({ id: 'p-1', invoice_number: 'F-77', version: 1 })
    await addToOutbox('purchases', 'create', 'p-1', { id: 'p-1', invoice_number: 'F-77' })
    await fake.crops.put({ id: 'c-1', code: 'CAC-001', variety: 'CCN-51', version: 1 })
    await addToOutbox('crops', 'create', 'c-1', { id: 'c-1', code: 'CAC-001', variety: 'CCN-51' })
    const { fetch } = fetcher({
      accepted: [],
      conflicts: [],
      rejected: [
        {
          model: 'purchases',
          id: 'p-1',
          detail: 'Este módulo no está disponible en tu plan.',
          record: null,
        },
        {
          model: 'crops',
          id: 'c-1',
          detail: 'Hay errores.',
          errors: { code: ['Ya existe un cultivo.'] },
          record: null,
        },
      ],
    })

    await pushToServer(fetch)

    const byId = Object.fromEntries(
      (await fake.sync_rejections.toArray()).map((r) => [r.record_id, r]),
    )
    expect(byId['p-1']).toMatchObject({
      label: 'F-77',
      message: 'Este módulo no está disponible en tu plan.',
    })
    expect(byId['c-1']).toMatchObject({
      label: 'CCN-51 (CAC-001)',
      message: 'Ya existe un cultivo.',
    })
  })

  it('a crop code the server changed (reconciled) replaces the local row with its copy', async () => {
    await fake.crops.put({ id: 'c-1', code: 'CUL-001', version: 1, _dirty: true })
    await addToOutbox('crops', 'create', 'c-1', { id: 'c-1', code: 'CUL-001' })
    const { fetch } = fetcher({
      accepted: ['c-1'],
      conflicts: [],
      rejected: [],
      reconciled: [
        {
          model: 'crops',
          id: 'c-1',
          changes: { code: { sent: 'CUL-001', final: 'CUL-002' } },
          record: row('c-1', { code: 'CUL-002' }),
        },
      ],
    })

    await pushToServer(fetch)

    expect((await fake.crops.get('c-1'))?.code).toBe('CUL-002')
    expect((await fake.crops.get('c-1'))?._dirty).toBe(false)
    expect(await fake.outbox.count()).toBe(0)
  })
})

describe('syncAll with the queue of deferred actions', () => {
  it('pushes the records, then replays the actions, then pulls: in that order', async () => {
    const order: string[] = []
    await fake.crops.put({ id: 'c-1', code: 'A', version: 1 })
    await addToOutbox('crops', 'create', 'c-1', { id: 'c-1', code: 'A' })
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      order.push(init?.method === 'POST' ? 'push' : 'pull')
      return init?.method === 'POST'
        ? jsonResponse(200, { accepted: ['c-1'], conflicts: [], rejected: [] })
        : jsonResponse(200, emptyPage())
    })
    await fake.pending_actions.add({
      method: 'POST',
      url: '/api/v1/auth/users/',
      body: '{}',
      label: 'Invitar',
      module: 'Usuarios',
      dedupe_key: null,
      created_at: new Date().toISOString(),
      attempts: 0,
      next_attempt_at: null,
      last_error: null,
      state: 'pending',
      temp_id: null,
    })
    const sendAction = vi.fn(async () => {
      order.push('action')
      return jsonResponse(201, {})
    })

    const result = await syncAll(fetch, { sendAction })

    expect(order).toEqual(['push', 'action', 'pull'])
    expect(result).toMatchObject({ success: true, actions: { sent: 1, rejected: 0, remaining: 0 } })
    expect(await fake.pending_actions.count()).toBe(0)
  })

  it('leaves the queue alone when the caller passes no sender (the import that syncs right after)', async () => {
    await fake.pending_actions.add({
      method: 'POST',
      url: '/api/v1/auth/users/',
      body: '{}',
      label: 'Invitar',
      module: 'Usuarios',
      dedupe_key: null,
      created_at: new Date().toISOString(),
      attempts: 0,
      next_attempt_at: null,
      last_error: null,
      state: 'pending',
      temp_id: null,
    })
    const { fetch } = fetcher(null)

    const result = await syncAll(fetch)

    expect(result).toMatchObject({ success: true })
    expect((result as { actions?: unknown }).actions).toBeUndefined()
    expect(await fake.pending_actions.count()).toBe(1)
  })

  it('still pulls when an action could not reach the server', async () => {
    await fake.pending_actions.add({
      method: 'POST',
      url: '/api/v1/auth/users/',
      body: '{}',
      label: 'Invitar',
      module: 'Usuarios',
      dedupe_key: null,
      created_at: new Date().toISOString(),
      attempts: 0,
      next_attempt_at: null,
      last_error: null,
      state: 'pending',
      temp_id: null,
    })
    const { fetch, calls } = fetcher(null)
    const sendAction = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })

    const result = await syncAll(fetch, { sendAction })

    expect(result).toMatchObject({ success: true, actions: { sent: 0, remaining: 1 } })
    expect(calls.some((c) => c.init?.method !== 'POST')).toBe(true)
  })
})
