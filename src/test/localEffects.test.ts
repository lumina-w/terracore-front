import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

// The stock that records made offline move in another module (a batch consumes
// supplies, a vaccine record discounts one and deleting it gives it back), shown
// on the device at once and never applied twice: the effect is a provisional
// overlay that the server's figure replaces when the record syncs, and that goes
// with the record when the server rejects it or the user cancels it.
const online = vi.hoisted(() => ({ value: false }))

vi.mock('dexie-react-hooks', () => ({ useLiveQuery: () => [] }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: null }),
}))
vi.mock('@/hooks/useWriteFacility', () => ({
  useWriteFacility: () => (c?: string | null) => c ?? 'f1',
  useStampImportFacility: () => (rows: unknown) => rows,
}))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => online.value }))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  getStoredToken: () => null,
}))
vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())

import { db } from '@/lib/db'
import { syncAll } from '@/lib/sync'
import { readLiveSupplies } from '@/lib/localEffects'
import { readSnapshot, supplyStats } from '@/lib/localMetrics'
import { queueStockAdjustment } from '@/features/insumos/insumosService'
import { useProduccion } from '@/hooks/useProduccion'
import { useSaludAnimal } from '@/hooks/useSaludAnimal'
import { createdBatchMessage } from '@/features/produccion/produccionStock'
import type { LoteProd } from '@/features/produccion/types'
import type { VacunaRecord } from '@/features/salud-animal/types'
import { jsonResponse, resetFakeDb, type FakeDb } from './fakeDexie'

const fake = db as unknown as FakeDb
type Row = Record<string, unknown>

/** The rules of `_consume_batch_supplies`, `_discount_vaccine_stock` and `_return_vaccine_stock`. */
class FakeStockServer {
  readonly supplies = new Map<string, Row>()
  readonly known = new Set<string>()
  readonly returned = new Set<string>()
  readonly vaccines = new Map<string, { supply: string; qty: number }>()
  down = false
  private tick = 0

  private now() {
    return new Date(Date.UTC(2026, 9, 3, 12, 0, ++this.tick)).toISOString()
  }

  seed(id: string, quantity: number) {
    this.supplies.set(id, {
      id,
      name: 'Concentrado',
      quantity: quantity.toFixed(2),
      version: 1,
      deleted_at: null,
      facility: 'f1',
      updated_at: this.now(),
    })
  }

  stock(id: string) {
    return Number(this.supplies.get(id)!.quantity)
  }

  private move(id: string, delta: number) {
    const row = this.supplies.get(id)!
    row.quantity = (Number(row.quantity) + delta).toFixed(2)
    row.updated_at = this.now()
  }

  private push(body: Record<string, Row[]>) {
    const accepted: string[] = []
    const rejected: Row[] = []
    for (const r of body.supplies ?? []) {
      const row = this.supplies.get(String(r.id))!
      if (r.quantity !== undefined && r.quantity_base !== undefined) {
        this.move(String(r.id), Number(r.quantity) - Number(r.quantity_base))
      }
      row.version = Number(row.version) + 1
      accepted.push(String(r.id))
    }
    for (const r of body.production_batches ?? []) {
      const id = String(r.id)
      if (this.known.has(id)) {
        accepted.push(id)
        continue
      }
      const need = new Map<string, number>()
      for (const l of (r.supplies_used as Row[]) ?? []) {
        if (!l.supply_id) continue
        need.set(String(l.supply_id), (need.get(String(l.supply_id)) ?? 0) + Number(l.quantity))
      }
      const short = [...need].filter(([s, q]) => this.stock(s) < q)
      if (short.length > 0) {
        rejected.push({
          model: 'production_batches',
          id,
          detail: 'Stock insuficiente para uno o más insumos requeridos en el lote.',
          errors: { insufficient_supplies: short.map(([s]) => ({ supply_id: s })) },
        })
        continue
      }
      for (const [s, q] of need) this.move(s, -q)
      this.known.add(id)
      accepted.push(id)
    }
    for (const r of body.vaccine_records ?? []) {
      const id = String(r.id)
      if (r.deleted_at) {
        const v = this.vaccines.get(id)
        if (v && !this.returned.has(id)) {
          this.move(v.supply, v.qty)
          this.returned.add(id)
        }
        accepted.push(id)
        continue
      }
      if (this.known.has(id)) {
        accepted.push(id)
        continue
      }
      const supply = String(r.supply_used ?? '')
      const qty = Number(r.quantity_used ?? 0)
      if (supply && qty) {
        if (this.stock(supply) < qty) {
          rejected.push({
            model: 'vaccine_records',
            id,
            detail: 'Hay errores.',
            errors: { quantity_used: ['Stock insuficiente.'] },
          })
          continue
        }
        this.move(supply, -qty)
        this.vaccines.set(id, { supply, qty })
      }
      this.known.add(id)
      accepted.push(id)
    }
    return { accepted, conflicts: [], rejected }
  }

  private pull(lastSync: string | null) {
    const since = lastSync ? Date.parse(lastSync) : -Infinity
    return {
      server_timestamp: this.now(),
      supplies: [...this.supplies.values()]
        .filter((r) => Date.parse(String(r.updated_at)) > since)
        .map((r) => structuredClone(r)),
    }
  }

  readonly fetch = async (url: string, init?: RequestInit): Promise<Response> => {
    const parsed = new URL(url, 'http://x')
    if (parsed.pathname !== '/api/v1/sync/') return jsonResponse(404, {})
    if (init?.method === 'POST') return jsonResponse(200, this.push(JSON.parse(String(init.body))))
    if (this.down) throw new TypeError('offline')
    return jsonResponse(200, this.pull(parsed.searchParams.get('last_sync')))
  }
}

let server: FakeStockServer

const LOTE: LoteProd = {
  _uuid: 'b-1',
  id: '',
  fecha: '2026-10-03',
  producto: 'Leche',
  cantidad: 100,
  unidad: 'L',
  suppliesUsed: [{ name: 'Concentrado', quantity: 12, unit: 'kg', supply_id: 's1' }],
  responsable: 'u-1',
  horas: 1,
  costo: 0,
  sale_price: 2,
  notas: '',
}

const VACUNA = {
  _uuid: 'v-1',
  supply_used: 's1',
  quantity_used: 4,
} as unknown as VacunaRecord

async function shown(id = 's1'): Promise<number> {
  const row = (await readLiveSupplies()).find((r) => r.id === id)
  return Number(row?.quantity)
}

async function sync() {
  const res = await syncAll(server.fetch)
  expect(res.success).toBe(true)
}

async function syncKeepingServerStock() {
  online.value = true
  await sync()
  online.value = false
}

beforeEach(async () => {
  resetFakeDb(fake)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  online.value = false
  server = new FakeStockServer()
  server.seed('s1', 50)
  await syncAll(server.fetch)
})

describe('a batch made offline', () => {
  it('discounts its supplies on this device at once, as an overlay on the row', async () => {
    const { result } = renderHook(() => useProduccion())
    const created = await result.current.create(LOTE)

    expect(created.offline).toBe(true)
    expect(await shown()).toBe(38)
    // The row still holds the server's figure and is not touched; nothing about
    // the stock travels in the outbox but the batch itself.
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: '50.00' })
    expect((await fake.outbox.toArray()).map((e) => e.model)).toEqual(['production_batches'])
    // The Panel and the stats read the same figure.
    const snap = await readSnapshot()
    expect(supplyStats(snap.supplies, null).data).toEqual([38])
    expect(createdBatchMessage(LOTE, created)).toMatch(/ya se descontó en este dispositivo/)
  })

  it('is never applied twice: the server figure replaces the overlay when it syncs', async () => {
    const { result } = renderHook(() => useProduccion())
    await result.current.create(LOTE)

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(38)
    expect(await shown()).toBe(38)
    expect(await fake.local_effects.count()).toBe(0)

    await syncKeepingServerStock()
    expect(await shown()).toBe(38)
    expect(server.stock('s1')).toBe(38)
  })

  it('keeps showing the discount when the pull fails after the push, and settles on the next one', async () => {
    const { result } = renderHook(() => useProduccion())
    await result.current.create(LOTE)

    online.value = true
    server.down = true
    const failed = await syncAll(server.fetch)
    // The push went through (POST answers), the pull did not.
    expect(failed.success).toBe(false)
    expect(server.stock('s1')).toBe(38)
    expect(await fake.outbox.count()).toBe(0)
    expect(await shown()).toBe(38)

    server.down = false
    await sync()
    expect(await shown()).toBe(38)
    expect(await fake.local_effects.count()).toBe(0)
  })

  it('reverts the discount when the server rejects the batch for lack of stock', async () => {
    server.supplies.get('s1')!.quantity = '5.00'
    await fake.supplies.put({ ...(await fake.supplies.get('s1')), quantity: '5.00' })
    const { result } = renderHook(() => useProduccion())
    const created = await result.current.create(LOTE)
    expect(created.shortages).toEqual([{ name: 'Concentrado', available: 5, requested: 12 }])
    expect(createdBatchMessage(LOTE, created)).toMatch(/no alcanza Concentrado/)
    expect(await shown()).toBe(0)

    await syncKeepingServerStock()
    expect(await shown()).toBe(5)
    expect(server.stock('s1')).toBe(5)
    expect(await fake.sync_rejections.count()).toBe(1)
    expect(await fake.production_batches.count()).toBe(0)
    expect(await fake.local_effects.count()).toBe(0)
  })

  it('goes back when the batch is deleted before it syncs', async () => {
    const { result } = renderHook(() => useProduccion())
    await result.current.create(LOTE)
    expect(await shown()).toBe(38)

    await result.current.remove('b-1')
    expect(await shown()).toBe(50)
    expect(await fake.outbox.count()).toBe(0)
  })

  it('recomputes when the pending batch is edited, and asks for no manual adjustment', async () => {
    const { result } = renderHook(() => useProduccion())
    await result.current.create(LOTE)

    const edited = {
      ...LOTE,
      suppliesUsed: [{ name: 'Concentrado', quantity: 20, unit: 'kg', supply_id: 's1' }],
    }
    const { stockHandled } = await result.current.update(edited)
    expect(stockHandled).toBe(true)
    expect(await shown()).toBe(30)
    expect((await fake.outbox.toArray()).map((e) => [e.model, e.operation])).toEqual([
      ['production_batches', 'create'],
    ])

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(30)
    expect(await shown()).toBe(30)
  })

  it('does not take a batch that already synced as pending: its edit is settled by hand', async () => {
    const { result } = renderHook(() => useProduccion())
    await result.current.create(LOTE)
    await syncKeepingServerStock()

    const { stockHandled } = await result.current.update({ ...LOTE, cantidad: 90 })
    expect(stockHandled).toBe(false)
  })

  it('a manual adjustment on top of the pending discount reaches the server once', async () => {
    const { result } = renderHook(() => useProduccion())
    await result.current.create(LOTE)

    await queueStockAdjustment('s1', 'salida', 3)
    expect(await shown()).toBe(35)
    // The adjustment is written on the row, not on the effect.
    const [adjust] = (await fake.outbox.toArray()).filter((e) => e.model === 'supplies')
    expect(adjust.payload).toMatchObject({ quantity: 47, quantity_base: 50 })

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(35)
    expect(await shown()).toBe(35)
  })

  it('keeps up to three decimals in the discount and the adjustment, with no float drift', async () => {
    const { result } = renderHook(() => useProduccion())
    await result.current.create({
      ...LOTE,
      suppliesUsed: [
        { name: 'Concentrado', quantity: 1.25, unit: 'kg', supply_id: 's1' },
        { name: 'Concentrado', quantity: 0.125, unit: 'kg', supply_id: 's1' },
      ],
    })
    expect(await shown()).toBe(48.625)

    await queueStockAdjustment('s1', 'salida', 0.5)
    expect(await shown()).toBe(48.125)
    await queueStockAdjustment('s1', 'entrada', 0.1)
    await queueStockAdjustment('s1', 'entrada', 0.2)
    // 0.1 + 0.2 would be 0.30000000000000004 as a float.
    expect(await shown()).toBe(48.425)
  })

  it('a line with no supply, or a supply this device does not know, discounts nothing', async () => {
    const { result } = renderHook(() => useProduccion())
    await result.current.create({
      ...LOTE,
      suppliesUsed: [
        { name: 'Sal', quantity: 3, unit: 'kg' },
        { name: 'Otro', quantity: 3, unit: 'kg', supply_id: 'zzz' },
      ],
    })
    expect(await shown()).toBe(50)
  })
})

describe('a vaccine record made offline', () => {
  it('discounts its supply at once and the server figure replaces it', async () => {
    const { result } = renderHook(() => useSaludAnimal())
    await result.current.create(VACUNA)
    expect(await shown()).toBe(46)

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(46)
    expect(await shown()).toBe(46)
    expect(await fake.local_effects.count()).toBe(0)
  })

  it('gives the stock back when a synced record is deleted offline, once', async () => {
    const { result } = renderHook(() => useSaludAnimal())
    await result.current.create(VACUNA)
    await syncKeepingServerStock()
    await fake.vaccine_records.put({
      id: 'v-1',
      supply_used: 's1',
      quantity_used: '4.00',
      version: 1,
      deleted_at: null,
    })

    await result.current.remove('v-1')
    expect(await shown()).toBe(50)

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(50)
    expect(await shown()).toBe(50)
    expect(await fake.local_effects.count()).toBe(0)
  })

  it('creating and deleting it offline leaves the stock as it was', async () => {
    const { result } = renderHook(() => useSaludAnimal())
    await result.current.create(VACUNA)
    expect(await shown()).toBe(46)

    await result.current.remove('v-1')
    expect(await shown()).toBe(50)
    expect(await fake.outbox.count()).toBe(0)
  })

  it('reverts when the server rejects it for lack of stock', async () => {
    server.supplies.get('s1')!.quantity = '2.00'
    await fake.supplies.put({ ...(await fake.supplies.get('s1')), quantity: '2.00' })
    const { result } = renderHook(() => useSaludAnimal())
    await result.current.create(VACUNA)

    await syncKeepingServerStock()
    expect(await shown()).toBe(2)
    expect(await fake.sync_rejections.count()).toBe(1)
  })
})
