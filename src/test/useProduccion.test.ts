import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

// useLiveQuery runs the querier against the mocked tables below, so the hook
// reads the same rows it would read from Dexie.
vi.mock('dexie-react-hooks', async () => {
  const React = await import('react')
  return {
    useLiveQuery: (querier: () => unknown) => {
      const [value, setValue] = React.useState<unknown>(undefined)
      React.useEffect(() => {
        Promise.resolve(querier()).then(setValue)
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])
      return value
    },
  }
})

const facility = vi.hoisted(() => ({ id: null as string | null }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: facility.id,
    facilities: [
      { id: 'f-1', name: 'Finca', type: 'farm', address: '', is_active: true, created_at: '' },
    ],
  }),
}))
const online = vi.hoisted(() => ({ value: true }))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => online.value }))
vi.mock('@/services/auth', () => ({ fetchWithAuth: vi.fn(), fetchAllPages: vi.fn() }))
vi.mock('@/lib/outbox', () => ({ addToOutbox: vi.fn() }))
// The pull that follows a write the server moved stock with: its own tests are
// in `sync.test.ts`; here only whether it is asked for.
vi.mock('@/lib/sync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sync')>()),
  pullFromServer: vi.fn(),
}))

const rows = vi.hoisted(() => ({
  supplies: [] as Record<string, unknown>[],
  batches: [] as Record<string, unknown>[],
  crops: [] as Record<string, unknown>[],
}))
vi.mock('@/lib/db', () => {
  const table = (key: 'supplies' | 'batches' | 'crops') => ({
    filter: (fn: (r: Record<string, unknown>) => boolean) => ({
      toArray: async () => rows[key].filter(fn),
    }),
    get: vi.fn(async (id: unknown) => rows[key].find((r) => r.id === id)),
    put: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    bulkDelete: vi.fn(),
  })
  return {
    db: {
      supplies: table('supplies'),
      production_batches: table('batches'),
      crops: table('crops'),
      // No provisional effects and nothing queued (`lib/localEffects.ts`).
      local_effects: { toArray: async () => [], get: vi.fn(), put: vi.fn(), delete: vi.fn() },
      outbox: {
        toArray: async () => [],
        where: () => ({ equals: () => ({ and: () => ({ first: async () => undefined }) }) }),
      },
    },
  }
})

import { fetchWithAuth } from '@/services/auth'
import { addToOutbox } from '@/lib/outbox'
import { pullFromServer } from '@/lib/sync'
import { db } from '@/lib/db'
import { useProduccion } from '@/hooks/useProduccion'
import type { LoteProd } from '@/features/produccion/types'

function jsonResponse(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

function sentBody(): Record<string, unknown> {
  const init = vi.mocked(fetchWithAuth).mock.calls[0][1] as RequestInit
  return JSON.parse(String(init.body))
}

const LOTE: LoteProd = {
  _uuid: 'b-1',
  id: 'LCH-2026-05-03-001',
  fecha: '2026-05-03',
  producto: 'Leche',
  cantidad: 180,
  unidad: 'L',
  suppliesUsed: [{ name: 'Concentrado', quantity: 12, unit: 'kg', supply_id: 's-a' }],
  responsable: 'u-ana',
  horas: 4,
  costo: 1500,
  sale_price: 3.25,
  notas: '',
}

function supply(id: string, facilityId: string | null, name = 'Concentrado') {
  return {
    id,
    code: id,
    name,
    category: 'alimento',
    quantity: '50.00',
    min_quantity: '0',
    unit: 'kg',
    supplier: '',
    last_purchase: null,
    unit_cost: null,
    facility: facilityId,
    deleted_at: null,
  }
}

beforeEach(() => {
  vi.mocked(fetchWithAuth).mockReset()
  vi.mocked(addToOutbox).mockReset()
  vi.mocked(pullFromServer).mockReset()
  vi.mocked(db.supplies.update).mockReset()
  vi.mocked(db.local_effects.put).mockReset()
  facility.id = null
  online.value = true
  rows.supplies = []
  rows.batches = []
  rows.crops = []
})

describe('update', () => {
  it('leaves responsible out of the PATCH for a non-admin, who would get a 403', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(200, { id: 'b-1' }))
    const { result } = renderHook(() => useProduccion())

    await result.current.update(LOTE, false)
    expect(sentBody()).not.toHaveProperty('responsible')
  })

  it('still sends responsible for an admin', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(200, { id: 'b-1' }))
    const { result } = renderHook(() => useProduccion())

    await result.current.update(LOTE, true)
    expect(sentBody().responsible).toBe('u-ana')
  })

  it('keeps cost and sale_price in the PATCH and never sends batch_code', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(200, { id: 'b-1' }))
    const { result } = renderHook(() => useProduccion())

    await result.current.update(LOTE, false)
    const body = sentBody()
    expect(body.cost).toBe('1500')
    expect(body.sale_price).toBe('3.25')
    expect(body).not.toHaveProperty('batch_code')
  })

  it('offline, the queued copy keeps the code the backend gave the batch', async () => {
    online.value = false
    const { result } = renderHook(() => useProduccion())

    await result.current.update(LOTE, false)
    const payload = vi.mocked(addToOutbox).mock.calls[0][3] as Record<string, unknown>
    expect(payload.batch_code).toBe('LCH-2026-05-03-001')
    expect(payload).not.toHaveProperty('responsible')
  })
})

/** The batch as the server has it and this device shows it: 12 of `s-a`. */
function syncedBatchRow(quantity = 12) {
  return {
    id: 'b-1',
    version: 3,
    deleted_at: null,
    supplies_used: [{ name: 'Concentrado', quantity, unit: 'kg', supply_id: 's-a' }],
  }
}

function requests(): string[] {
  return vi
    .mocked(fetchWithAuth)
    .mock.calls.map(([url, init]) => `${(init as RequestInit | undefined)?.method ?? 'GET'} ${url}`)
}

describe("the stock of a synced batch is the server's to move", () => {
  beforeEach(() => {
    rows.supplies = [supply('s-a', null)]
    rows.batches = [syncedBatchRow()]
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(200, { id: 'b-1', version: 4 }))
  })

  const edited = (quantity: number): LoteProd => ({
    ...LOTE,
    suppliesUsed: [{ name: 'Concentrado', quantity, unit: 'kg', supply_id: 's-a' }],
  })

  it('an edit that changes the consumption sends the batch alone, then pulls the stock', async () => {
    const { result } = renderHook(() => useProduccion())

    await result.current.update(edited(20))

    // One request: no adjust-stock, no decrease-stock, nothing per supply.
    expect(requests()).toEqual(['PATCH /api/v1/production/batches/b-1/'])
    expect(sentBody().supplies_used).toEqual([
      { name: 'Concentrado', quantity: 20, unit: 'kg', supply_id: 's-a' },
    ])
    expect(pullFromServer).toHaveBeenCalledTimes(1)
    expect(db.supplies.update).not.toHaveBeenCalled()
    expect(db.local_effects.put).not.toHaveBeenCalled()
  })

  it('an edit that leaves the consumption alone asks for nothing else', async () => {
    const { result } = renderHook(() => useProduccion())

    await result.current.update({ ...edited(12), notas: 'solo la nota' })

    expect(requests()).toEqual(['PATCH /api/v1/production/batches/b-1/'])
    expect(pullFromServer).not.toHaveBeenCalled()
  })

  it('an edit the server refuses pulls nothing and reaches the caller', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(400, { detail: 'Stock insuficiente.', insufficient_supplies: [] }),
    )
    const { result } = renderHook(() => useProduccion())

    await expect(result.current.update(edited(500))).rejects.toThrow('Stock insuficiente.')
    expect(pullFromServer).not.toHaveBeenCalled()
  })

  it('a pull that fails does not fail the edit, which is saved', async () => {
    vi.mocked(pullFromServer).mockRejectedValue(new Error('pull failed: 503'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { result } = renderHook(() => useProduccion())

    await expect(result.current.update(edited(20))).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('offline, the edit is queued with a provisional effect and no request', async () => {
    online.value = false
    const { result } = renderHook(() => useProduccion())

    await result.current.update(edited(20))

    expect(fetchWithAuth).not.toHaveBeenCalled()
    expect(pullFromServer).not.toHaveBeenCalled()
    expect(vi.mocked(addToOutbox).mock.calls.map((c) => c.slice(0, 3))).toEqual([
      ['production_batches', 'update', 'b-1'],
    ])
    expect(db.local_effects.put).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'production_batches:b-1:update',
        source_op: 'update',
        state: 'pending',
        lines: [{ supply_id: 's-a', delta: -8 }],
      }),
    )
    expect(db.supplies.update).not.toHaveBeenCalled()
  })

  it('a delete sends the batch alone, then pulls the stock the server gave back', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(204, null))
    const { result } = renderHook(() => useProduccion())

    await result.current.remove('b-1')

    expect(requests()).toEqual(['DELETE /api/v1/production/batches/b-1/'])
    expect(pullFromServer).toHaveBeenCalledTimes(1)
  })

  it('offline, the delete is queued with the return as a provisional effect', async () => {
    online.value = false
    const { result } = renderHook(() => useProduccion())

    await result.current.remove('b-1')

    expect(fetchWithAuth).not.toHaveBeenCalled()
    expect(db.local_effects.put).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'production_batches:b-1:delete',
        source_op: 'delete',
        lines: [{ supply_id: 's-a', delta: 12 }],
      }),
    )
  })

  it('a bulk delete pulls the stock once for all of them', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(200, { deleted_count: 1 }))
    const { result } = renderHook(() => useProduccion())

    await result.current.bulkDelete(['b-1'])

    expect(requests()).toEqual(['POST /api/v1/production/batches/bulk-delete/'])
    expect(pullFromServer).toHaveBeenCalledTimes(1)
  })

  it('a batch with no linked supply moves no stock: nothing to pull', async () => {
    rows.batches = [{ ...syncedBatchRow(), supplies_used: [{ name: 'Sal', quantity: 2 }] }]
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(204, null))
    const { result } = renderHook(() => useProduccion())

    await result.current.remove('b-1')

    expect(pullFromServer).not.toHaveBeenCalled()
  })
})

describe('create', () => {
  it('sends the supply ids so the backend discounts stock in the same request', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(201, {
        id: 'b-9',
        batch_code: 'LCH-2026-05-03-002',
        insumos_descuentos: [
          { supply_id: 's-a', supply_name: 'Concentrado', quantity_decreased: 12, remaining: 38 },
        ],
      }),
    )
    const { result } = renderHook(() => useProduccion())

    const out = await result.current.create({ ...LOTE, _uuid: '', id: '' })
    const body = sentBody()
    expect(body.supplies_used).toEqual([
      { name: 'Concentrado', quantity: 12, unit: 'kg', supply_id: 's-a' },
    ])
    expect(body).not.toHaveProperty('batch_code')
    expect(out).toEqual({
      batchCode: 'LCH-2026-05-03-002',
      offline: false,
      discounts: [
        { supply_id: 's-a', supply_name: 'Concentrado', quantity_decreased: 12, remaining: 38 },
      ],
    })
    // The local stock catches up right away instead of on the next pull.
    expect(db.supplies.update).toHaveBeenCalledWith('s-a', { quantity: 38 })
  })

  it('reports an offline create, which /sync/ discounts when it stores it', async () => {
    online.value = false
    const { result } = renderHook(() => useProduccion())

    const out = await result.current.create({ ...LOTE, _uuid: '', id: '' })
    expect(out).toEqual({ batchCode: '', offline: true, discounts: [], shortages: [] })
    expect(fetchWithAuth).not.toHaveBeenCalled()
    const payload = vi.mocked(addToOutbox).mock.calls[0][3] as Record<string, unknown>
    expect(payload).not.toHaveProperty('batch_code')
    expect(db.supplies.update).not.toHaveBeenCalled()
  })
})

describe('supplies and crops offered to a batch', () => {
  it('offers only the supplies of the facility on screen', async () => {
    facility.id = 'f-a'
    rows.supplies = [supply('s-a', 'f-a'), supply('s-b', 'f-b'), supply('s-none', null)]
    const { result } = renderHook(() => useProduccion())

    await waitFor(() => expect(result.current.insumos).toHaveLength(1))
    expect(result.current.insumos[0]._uuid).toBe('s-a')
  })

  it('offers every supply in the consolidated view', async () => {
    rows.supplies = [supply('s-a', 'f-a'), supply('s-b', 'f-b')]
    const { result } = renderHook(() => useProduccion())

    await waitFor(() => expect(result.current.insumos).toHaveLength(2))
  })

  it('reads the crops of the facility on screen from Dexie', async () => {
    facility.id = 'f-a'
    rows.crops = [
      { id: 'c-1', code: 'CAC-01', facility: 'f-a', deleted_at: null },
      { id: 'c-2', code: 'MAI-01', facility: 'f-b', deleted_at: null },
      { id: 'c-3', code: 'OLD', facility: 'f-a', deleted_at: '2026-01-01T00:00:00Z' },
    ]
    const { result } = renderHook(() => useProduccion())

    await waitFor(() => expect(result.current.crops).toHaveLength(1))
    expect(result.current.crops[0].code).toBe('CAC-01')
  })
})
