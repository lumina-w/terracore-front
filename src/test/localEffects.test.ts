import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

// The stock that records made offline move in another module (a batch consumes
// supplies, takes or gives back the difference when it is edited and gives
// everything back when it is deleted; a vaccine record discounts its supply and
// its dose and deleting it gives both back), shown on the device at once and never applied
// twice: the effect is a provisional overlay that the server's figure replaces
// when the record syncs, and that goes with the record when the server rejects
// it or the user cancels it. The server moves the stock: no request from here
// ever adjusts a supply for a batch.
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
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { db } from '@/lib/db'
import { pullFromServer, syncAll } from '@/lib/sync'
import { fetchWithAuth } from '@/services/auth'
import { matchDoseSupply, readLiveSupplies, vaccineDoseDiscount } from '@/lib/localEffects'
import { readSnapshot, supplyStats } from '@/lib/localMetrics'
import { queueStockAdjustment } from '@/features/insumos/insumosService'
import { useProduccion } from '@/hooks/useProduccion'
import { useSaludAnimal } from '@/hooks/useSaludAnimal'
import { createdBatchMessage } from '@/features/produccion/produccionStock'
import type { LoteProd } from '@/features/produccion/types'
import type { VacunaRecord } from '@/features/salud-animal/types'
import { jsonResponse, resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb
type Row = Record<string, unknown>

type ServerBatch = { supplies_used: Row[]; version: number; deleted: boolean }

/**
 * The stock rules of `backend/sync/services.py` and of the REST batch routes:
 * `_consume_batch_supplies`, `_settle_batch_supplies`, `_return_batch_supplies`,
 * `_discount_vaccine_stock` and `_return_vaccine_stock`.
 */
class FakeStockServer {
  readonly supplies = new Map<string, Row>()
  readonly batches = new Map<string, ServerBatch>()
  readonly known = new Set<string>()
  readonly returned = new Set<string>()
  /** What each vaccine record discounted, per supply: its `supply_used` and its dose. */
  readonly vaccines = new Map<string, [string, number][]>()
  /** Every request that is not `/sync/`, as `METHOD path`. */
  readonly requests: string[] = []
  down = false
  private tick = 0

  private now() {
    return new Date(Date.UTC(2026, 9, 3, 12, 0, ++this.tick)).toISOString()
  }

  seed(id: string, quantity: number, name = 'Concentrado', extra: Row = {}) {
    this.supplies.set(id, {
      id,
      name,
      quantity: quantity.toFixed(2),
      version: 1,
      deleted_at: null,
      facility: 'f1',
      ...extra,
      updated_at: this.now(),
    })
  }

  /** `match_dose_supply`: the live `vacuna` supply named like the vaccine. */
  private doseSupply(name: unknown): string | undefined {
    const match = [...this.supplies.values()].find(
      (row) => !row.deleted_at && row.category === 'vacuna' && row.name === name,
    )
    return match ? String(match.id) : undefined
  }

  stock(id: string) {
    return Number(this.supplies.get(id)!.quantity)
  }

  /** Moves the stock of a supply, as another device or a rule of the server does. */
  move(id: string, delta: number) {
    const row = this.supplies.get(id)!
    row.quantity = (Number(row.quantity) + delta).toFixed(2)
    row.updated_at = this.now()
  }

  /** What a set of lines holds of each supply: the ones with `supply_id`, grouped. */
  private held(lines: unknown): Map<string, number> {
    const need = new Map<string, number>()
    for (const l of (lines as Row[] | undefined) ?? []) {
      if (!l.supply_id) continue
      need.set(String(l.supply_id), (need.get(String(l.supply_id)) ?? 0) + Number(l.quantity))
    }
    return need
  }

  /**
   * Moves the stock by the difference per supply between what a batch held and
   * what it will hold. Takes nothing and returns the supplies that fall short
   * when one does.
   */
  private settle(before: Map<string, number>, after: Map<string, number>): string[] {
    const deltas = [...new Set([...before.keys(), ...after.keys()])]
      .map((s) => [s, (after.get(s) ?? 0) - (before.get(s) ?? 0)] as const)
      .filter(([, d]) => d !== 0)
    const short = deltas.filter(([s, d]) => d > 0 && this.stock(s) < d).map(([s]) => s)
    if (short.length === 0) for (const [s, d] of deltas) this.move(s, -d)
    return short
  }

  private copy(id: string): Row {
    const batch = this.batches.get(id)!
    return {
      id,
      supplies_used: structuredClone(batch.supplies_used),
      version: batch.version,
      deleted_at: batch.deleted ? this.now() : null,
      updated_at: this.now(),
    }
  }

  private shortBody(short: string[]) {
    return {
      detail: 'Stock insuficiente para uno o más insumos requeridos en el lote.',
      insufficient_supplies: short.map((s) => ({ supply_id: s })),
    }
  }

  /** An edit of a batch the server has: `null` when applied, or the supplies that fall short. */
  private edit(id: string, r: Row): string[] {
    const batch = this.batches.get(id)!
    if (r.supplies_used !== undefined) {
      const short = this.settle(this.held(batch.supplies_used), this.held(r.supplies_used))
      if (short.length > 0) return short
      batch.supplies_used = structuredClone(r.supplies_used as Row[])
    }
    batch.version += 1
    return []
  }

  private remove(id: string) {
    const batch = this.batches.get(id)!
    this.settle(this.held(batch.supplies_used), new Map())
    batch.deleted = true
    batch.version += 1
  }

  private push(body: Record<string, Row[]>) {
    const accepted: string[] = []
    const conflicts: Row[] = []
    const rejected: Row[] = []
    const warnings: Row[] = []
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
      const batch = this.batches.get(id)
      const reject = (short: string[], record: Row | null) =>
        rejected.push({
          model: 'production_batches',
          id,
          detail: this.shortBody(short).detail,
          errors: { insufficient_supplies: this.shortBody(short).insufficient_supplies },
          record,
        })
      if (!batch) {
        // Created and deleted offline: there is nothing to create.
        if (!r.deleted_at) {
          const short = this.settle(new Map(), this.held(r.supplies_used))
          if (short.length > 0) {
            reject(short, null)
            continue
          }
          this.batches.set(id, {
            supplies_used: structuredClone((r.supplies_used as Row[]) ?? []),
            version: 1,
            deleted: false,
          })
        }
        accepted.push(id)
        continue
      }
      const stale = Number(r.version ?? 1) < batch.version
      if (r.deleted_at) {
        if (batch.deleted) accepted.push(id)
        else if (stale) conflicts.push(this.copy(id))
        else {
          this.remove(id)
          accepted.push(id)
        }
        continue
      }
      if (batch.deleted || stale) {
        conflicts.push(this.copy(id))
        continue
      }
      const short = this.edit(id, r)
      if (short.length > 0) reject(short, this.copy(id))
      else accepted.push(id)
    }
    for (const r of body.vaccine_records ?? []) {
      const id = String(r.id)
      if (r.deleted_at) {
        const discounted = this.vaccines.get(id)
        if (discounted && !this.returned.has(id)) {
          for (const [supply, qty] of discounted) this.move(supply, qty)
          this.returned.add(id)
        }
        accepted.push(id)
        continue
      }
      // A creation sent again, or an edit: neither moves any stock.
      if (this.known.has(id)) {
        accepted.push(id)
        continue
      }
      const discounted: [string, number][] = []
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
        discounted.push([supply, qty])
      }
      // `discount_vaccine_dose`: never the same supply twice, never a refusal.
      const dose = Number(r.dose ?? 0)
      const doseSupply = r.skip_dose_discount === true ? undefined : this.doseSupply(r.vaccine_name)
      if (dose > 0 && doseSupply && doseSupply !== supply) {
        if (this.stock(doseSupply) >= dose) {
          this.move(doseSupply, -dose)
          discounted.push([doseSupply, dose])
        } else {
          warnings.push({
            model: 'vaccine_records',
            id,
            code: 'dose_not_discounted',
            detail: `La vacunación se registró, pero la dosis no se descontó de '${r.vaccine_name}'. Ajusta el stock en Insumos.`,
          })
        }
      }
      this.vaccines.set(id, discounted)
      this.known.add(id)
      accepted.push(id)
    }
    return { accepted, conflicts, rejected, warnings }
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
    if (parsed.pathname !== '/api/v1/sync/') return this.rest(parsed.pathname, init)
    if (init?.method === 'POST') return jsonResponse(200, this.push(JSON.parse(String(init.body))))
    if (this.down) throw new TypeError('offline')
    return jsonResponse(200, this.pull(parsed.searchParams.get('last_sync')))
  }

  /** The REST routes of a batch: the same stock rules, in the same request. */
  private rest(path: string, init?: RequestInit): Response {
    const method = init?.method ?? 'GET'
    this.requests.push(`${method} ${path}`)
    const body = init?.body ? (JSON.parse(String(init.body)) as Row) : {}
    if (method === 'POST' && path === '/api/v1/production/batches/bulk-delete/') {
      for (const id of body.ids as string[]) this.remove(id)
      return jsonResponse(200, { deleted_count: (body.ids as string[]).length })
    }
    const id = path.match(/^\/api\/v1\/production\/batches\/([^/]+)\/$/)?.[1]
    if (!id || !this.batches.has(id) || this.batches.get(id)!.deleted) return jsonResponse(404, {})
    if (method === 'DELETE') {
      this.remove(id)
      return jsonResponse(204, null)
    }
    if (method !== 'PATCH') return jsonResponse(405, {})
    const short = this.edit(id, body)
    if (short.length > 0) return jsonResponse(400, this.shortBody(short))
    return jsonResponse(200, { ...body, ...this.copy(id) })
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
  // What the hooks send online (a REST write, and the pull that follows it).
  vi.mocked(fetchWithAuth).mockReset().mockImplementation(server.fetch)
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
    await result.current.update(edited)
    expect(await shown()).toBe(30)
    expect((await fake.outbox.toArray()).map((e) => [e.model, e.operation])).toEqual([
      ['production_batches', 'create'],
    ])

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(30)
    expect(await shown()).toBe(30)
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

/** `LOTE` with other quantities of `s1`, or other lines altogether. */
function loteWith(...lines: (number | LoteProd['suppliesUsed'][number])[]): LoteProd {
  return {
    ...LOTE,
    suppliesUsed: lines.map((l) =>
      typeof l === 'number' ? { name: 'Concentrado', quantity: l, unit: 'kg', supply_id: 's1' } : l,
    ),
  }
}

/** `LOTE` (12 of `s1`) created and synced: the server has it and holds 38 of the 50. */
async function syncedBatch(lote: LoteProd = LOTE) {
  const hook = renderHook(() => useProduccion())
  await hook.result.current.create(lote)
  await syncKeepingServerStock()
  expect(await fake.local_effects.count()).toBe(0)
  return {
    result: hook.result,
    /** The connection is back: the hook sends its writes to the server. */
    goOnline() {
      online.value = true
      hook.rerender()
    },
  }
}

describe('a synced batch edited offline', () => {
  it('takes at once what a supply goes up by, and the server applies it once', async () => {
    const { result } = await syncedBatch()
    expect(server.stock('s1')).toBe(38)

    await result.current.update(loteWith(20))

    expect(await shown()).toBe(30)
    // An overlay: the row keeps the server's figure and only the batch travels.
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: '38.00' })
    expect((await fake.outbox.toArray()).map((e) => [e.model, e.operation])).toEqual([
      ['production_batches', 'update'],
    ])
    expect(server.stock('s1')).toBe(38)

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(30)
    expect(await shown()).toBe(30)
    expect(await fake.local_effects.count()).toBe(0)

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(30)
    expect(await shown()).toBe(30)
  })

  it('gives back at once what a supply goes down by', async () => {
    const { result } = await syncedBatch()

    await result.current.update(loteWith(5))
    expect(await shown()).toBe(45)

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(45)
    expect(await shown()).toBe(45)
  })

  it('takes a supply that enters the batch and gives back one that leaves it', async () => {
    server.seed('s2', 20, 'Sal')
    await sync()
    const { result } = await syncedBatch()
    const sal = { name: 'Sal', quantity: 3, unit: 'kg', supply_id: 's2' }

    await result.current.update(loteWith(12, sal))
    expect([await shown('s1'), await shown('s2')]).toEqual([38, 17])

    await result.current.update(loteWith(sal))
    expect([await shown('s1'), await shown('s2')]).toEqual([50, 17])

    await syncKeepingServerStock()
    expect([server.stock('s1'), server.stock('s2')]).toEqual([50, 17])
    expect([await shown('s1'), await shown('s2')]).toEqual([50, 17])
  })

  it('adds up the edits made before the sync: the server compares with what it has', async () => {
    const { result } = await syncedBatch()

    await result.current.update(loteWith(20))
    await result.current.update(loteWith(15))

    // 12 on the server, 15 on the device: three more, not 8 and then 5 back twice.
    expect(await shown()).toBe(35)
    expect(await fake.outbox.count()).toBe(1)

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(35)
    expect(await shown()).toBe(35)
  })

  it('leaves no effect when the edit changes nothing in the supplies', async () => {
    const { result } = await syncedBatch()

    await result.current.update({ ...LOTE, notas: 'solo la nota' })

    expect(await shown()).toBe(38)
    expect(await fake.local_effects.count()).toBe(0)
  })

  it('moves nothing for a line with no link to the inventory', async () => {
    const { result } = await syncedBatch(
      loteWith({ name: 'Concentrado', quantity: 12, unit: 'kg' } as LoteProd['suppliesUsed'][0]),
    )
    expect(server.stock('s1')).toBe(50)

    await result.current.update(
      loteWith({ name: 'Concentrado', quantity: 30, unit: 'kg' } as LoteProd['suppliesUsed'][0]),
    )

    expect(await shown()).toBe(50)
    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(50)
  })

  it('keeps an accepted edit on screen when the pull fails, with a new edit on top of it', async () => {
    const { result } = await syncedBatch()
    await result.current.update(loteWith(20))

    online.value = true
    server.down = true
    expect((await syncAll(server.fetch)).success).toBe(false)
    online.value = false
    // The server took the eight; this device still holds the old stock.
    expect(server.stock('s1')).toBe(30)
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: '38.00' })
    expect(await shown()).toBe(30)

    // Edited again before any pull: what was accepted keeps counting.
    await result.current.update(loteWith(25))
    expect(await shown()).toBe(25)

    // A pull alone brings the stock with the accepted eight in it: only those
    // stop counting, the five of the edit still queued stay on top.
    server.down = false
    await pullFromServer(server.fetch)
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: '30.00' })
    expect(await shown()).toBe(25)

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(25)
    expect(await shown()).toBe(25)
    expect(await fake.local_effects.count()).toBe(0)
  })

  it('reverts when the server rejects the edit for lack of stock', async () => {
    const { result } = await syncedBatch()
    // Another device used the supply meanwhile; this one does not know yet.
    server.move('s1', -35)

    await result.current.update(loteWith(20))
    expect(await shown()).toBe(30)

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(3)
    expect(await shown()).toBe(3)
    expect(await fake.sync_rejections.count()).toBe(1)
    expect(await fake.outbox.count()).toBe(0)
    expect(await fake.local_effects.count()).toBe(0)
    // The batch is back to what the server has.
    expect(await fake.production_batches.get('b-1')).toMatchObject({
      supplies_used: [{ quantity: 12, supply_id: 's1' }],
    })
  })

  it('drops the overlay when the server wins a version conflict', async () => {
    const { result } = await syncedBatch()
    // Another device edited the batch first: 12 became 14.
    const theirs = server.batches.get('b-1')!
    theirs.supplies_used = [{ name: 'Concentrado', quantity: 14, unit: 'kg', supply_id: 's1' }]
    theirs.version = 2
    server.move('s1', -2)

    await result.current.update(loteWith(20))
    expect(await shown()).toBe(30)

    await syncKeepingServerStock()
    // The eight of this edit were not taken: the stock is the server's.
    expect(server.stock('s1')).toBe(36)
    expect(await shown()).toBe(36)
    expect(await fake.local_effects.count()).toBe(0)
    expect(await fake.production_batches.get('b-1')).toMatchObject({ version: 2 })
  })

  it('an edit made while the push is in flight reaches the server on the next sync, once', async () => {
    const { result } = await syncedBatch()
    await result.current.update(loteWith(20))

    // The push carries the 20; the user sets 25 before its answer arrives.
    let inFlight = true
    const fetchWithEditInFlight: typeof server.fetch = async (url, init) => {
      const res = await server.fetch(url, init)
      if (init?.method === 'POST' && inFlight) {
        inFlight = false
        // The outbox tells a change made in flight by the time of its entry:
        // a real answer takes longer than the millisecond this test would.
        await new Promise((resolve) => setTimeout(resolve, 5))
        await result.current.update(loteWith(25))
      }
      return res
    }
    expect((await syncAll(fetchWithEditInFlight)).success).toBe(true)
    // The server took what was sent, and the newer edit stays queued for it.
    expect(server.stock('s1')).toBe(30)
    expect((await fake.outbox.toArray()).map((e) => e.payload)).toMatchObject([
      { supplies_used: [{ name: 'Concentrado', quantity: 25, unit: 'kg', supply_id: 's1' }] },
    ])

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(25)
    expect(await shown()).toBe(25)
    expect(await fake.outbox.count()).toBe(0)
    expect(await fake.local_effects.count()).toBe(0)
  })

  it('never asks for a stock adjustment, queued or sent', async () => {
    const { result } = await syncedBatch()

    await result.current.update(loteWith(20))
    await syncKeepingServerStock()

    expect(await fake.outbox.count()).toBe(0)
    expect(server.requests).toEqual([])
    expect(fetchWithAuth).not.toHaveBeenCalled()
  })
})

describe('a synced batch deleted offline', () => {
  it('gives back at once everything it held, and the server returns it once', async () => {
    const { result } = await syncedBatch()

    await result.current.remove('b-1')

    expect(await shown()).toBe(50)
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: '38.00' })
    expect(server.stock('s1')).toBe(38)

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(50)
    expect(await shown()).toBe(50)
    expect(await fake.local_effects.count()).toBe(0)

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(50)
    expect(await shown()).toBe(50)
  })

  it('after an edit made offline too, gives back what the server had taken', async () => {
    const { result } = await syncedBatch()
    await result.current.update(loteWith(20))
    expect(await shown()).toBe(30)

    await result.current.remove('b-1')
    // The server never saw the 20: it holds 12 and gives back 12.
    expect(await shown()).toBe(50)
    expect((await fake.outbox.toArray()).map((e) => e.operation)).toEqual(['delete'])

    online.value = true
    server.down = true
    expect((await syncAll(server.fetch)).success).toBe(false)
    online.value = false
    // Accepted, not pulled yet: the whole return stays on screen.
    expect(server.stock('s1')).toBe(50)
    expect(await shown()).toBe(50)

    server.down = false
    await syncKeepingServerStock()
    expect(await shown()).toBe(50)
    expect(await fake.local_effects.count()).toBe(0)
  })

  it('gives back the stock of every batch of a bulk delete', async () => {
    const { result } = await syncedBatch()
    await result.current.create({ ...loteWith(5), _uuid: 'b-2' })
    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(33)

    await result.current.bulkDelete(['b-1', 'b-2'])
    expect(await shown()).toBe(50)

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(50)
    expect(await shown()).toBe(50)
    expect(await fake.local_effects.count()).toBe(0)
  })

  it('reverts when the server refuses the delete', async () => {
    const { result } = await syncedBatch()
    // Edited on another device: the delete of this one is stale.
    server.batches.get('b-1')!.version = 2

    await result.current.remove('b-1')
    expect(await shown()).toBe(50)

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(38)
    expect(await shown()).toBe(38)
    expect(await fake.production_batches.get('b-1')).toBeTruthy()
  })
})

describe('online, the server moves the stock with the batch', () => {
  it('an edit sends the batch alone and shows the server stock right after', async () => {
    const { result, goOnline } = await syncedBatch()
    goOnline()

    await result.current.update(loteWith(20))

    expect(server.requests).toEqual(['PATCH /api/v1/production/batches/b-1/'])
    expect(server.stock('s1')).toBe(30)
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: '30.00' })
    expect(await shown()).toBe(30)
    expect(await fake.outbox.count()).toBe(0)
    expect(await fake.local_effects.count()).toBe(0)
  })

  it('a refused edit changes nothing here either', async () => {
    const { result, goOnline } = await syncedBatch()
    goOnline()

    await expect(result.current.update(loteWith(500))).rejects.toThrow(/Stock insuficiente/)

    expect(server.stock('s1')).toBe(38)
    expect(await shown()).toBe(38)
    expect(await fake.production_batches.get('b-1')).toMatchObject({
      supplies_used: [{ quantity: 12, supply_id: 's1' }],
    })
    expect(await fake.outbox.count()).toBe(0)
  })

  it('a delete brings back the stock the server returned', async () => {
    const { result, goOnline } = await syncedBatch()
    goOnline()

    await result.current.remove('b-1')

    expect(server.requests).toEqual(['DELETE /api/v1/production/batches/b-1/'])
    expect(server.stock('s1')).toBe(50)
    expect(await shown()).toBe(50)
    expect(await fake.local_effects.count()).toBe(0)
  })

  it('a bulk delete brings it back too', async () => {
    const { result, goOnline } = await syncedBatch()
    goOnline()

    await result.current.bulkDelete(['b-1'])

    expect(server.requests).toEqual(['POST /api/v1/production/batches/bulk-delete/'])
    expect(await shown()).toBe(50)
  })

  it('the edit of a batch still queued from before is settled by the server answer', async () => {
    const { result, goOnline } = await syncedBatch()
    await result.current.update(loteWith(20))
    expect(await shown()).toBe(30)

    // Back online before the sync ran, and edited again: the PATCH carries the
    // final lines and the server compares them with the 12 it has.
    goOnline()
    await result.current.update(loteWith(15))

    expect(server.stock('s1')).toBe(35)
    expect(await shown()).toBe(35)
    expect(await fake.outbox.count()).toBe(0)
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

// The applied dose is the server's to discount too: the `Vacuna` supply named
// like the vaccine, in the same write that creates the record. This device
// mirrors it as part of the record's effect and never asks for an adjustment.
describe('the dose of a vaccine record', () => {
  const DOSE = {
    _uuid: 'v-2',
    animalId: 'a1',
    vacuna: 'Aftosa',
    dosis: 2,
    unidad: 'ml',
  } as unknown as VacunaRecord

  /** A `Vacuna` supply named like the vaccine, on the server and on this device. */
  async function seedVaccine(quantity = 10, id = 'vac', extra: Row = {}) {
    server.seed(id, quantity, 'Aftosa', { category: 'vacuna', unit: 'ml', ...extra })
    await pullFromServer(server.fetch)
  }

  function stockRequests() {
    return server.requests.filter((r) => /stock/.test(r))
  }

  it('is discounted at once from the Vacuna supply named like the vaccine, and once', async () => {
    await seedVaccine()
    const { result } = renderHook(() => useSaludAnimal())

    const outcome = await result.current.create(DOSE)

    expect(outcome.doseShortage).toBeNull()
    expect(await shown('vac')).toBe(8)
    // An overlay, not an adjustment: the row and the outbox hold no stock change.
    expect(Number((await fake.supplies.get('vac'))?.quantity)).toBe(10)
    expect(fake.outbox.rows().map((e) => e.model)).toEqual(['vaccine_records'])

    await syncKeepingServerStock()
    expect(server.stock('vac')).toBe(8)
    expect(await shown('vac')).toBe(8)
    expect(await fake.local_effects.count()).toBe(0)
    expect(stockRequests()).toEqual([])
  })

  it('travels with the explicit supply of the record, each to its own supply', async () => {
    await seedVaccine()
    const { result } = renderHook(() => useSaludAnimal())

    await result.current.create({ ...DOSE, supply_used: 's1', quantity_used: 4 })
    expect(await shown('s1')).toBe(46)
    expect(await shown('vac')).toBe(8)

    await syncKeepingServerStock()
    expect(server.stock('s1')).toBe(46)
    expect(server.stock('vac')).toBe(8)
    expect(await shown('s1')).toBe(46)
    expect(await shown('vac')).toBe(8)
  })

  it('never takes the same supply twice', async () => {
    await seedVaccine()
    const { result } = renderHook(() => useSaludAnimal())

    await result.current.create({ ...DOSE, supply_used: 'vac', quantity_used: 3 })
    expect(await shown('vac')).toBe(7)

    await syncKeepingServerStock()
    expect(server.stock('vac')).toBe(7)
    expect(await shown('vac')).toBe(7)
  })

  it('keeps three decimals with no float drift', async () => {
    await seedVaccine(1)
    const { result } = renderHook(() => useSaludAnimal())

    await result.current.create({ ...DOSE, dosis: 0.125 })

    expect(await shown('vac')).toBe(0.875)
  })

  it('saves the record and discounts nothing when the stock shown does not cover it', async () => {
    await seedVaccine(1)
    const { result } = renderHook(() => useSaludAnimal())

    const outcome = await result.current.create(DOSE)

    expect(outcome.doseShortage).toEqual({
      supply_id: 'vac',
      supply_name: 'Aftosa',
      available: 1,
      requested: 2,
      unit: 'ml',
    })
    expect(await shown('vac')).toBe(1)
    expect(await fake.local_effects.count()).toBe(0)
    expect(fake.outbox.rows().map((e) => e.operation)).toEqual(['create'])

    await syncKeepingServerStock()
    expect(server.stock('vac')).toBe(1)
    expect(await fake.outbox.count()).toBe(0)
  })

  it('says so in the tray when the server had less stock than this device showed', async () => {
    await seedVaccine()
    // Another device used the vaccine meanwhile: this one still shows 10.
    server.move('vac', -9)
    const { result } = renderHook(() => useSaludAnimal())

    const outcome = await result.current.create(DOSE)
    expect(outcome.doseShortage).toBeNull()
    expect(await shown('vac')).toBe(8)

    await syncKeepingServerStock()

    // The record synced; only its dose was left out, and the user is told.
    expect(await fake.outbox.count()).toBe(0)
    expect(server.stock('vac')).toBe(1)
    expect(await shown('vac')).toBe(1)
    const [notice] = fake.sync_rejections.rows()
    expect(notice).toMatchObject({
      model: 'vaccine_records',
      record_id: 'v-2',
      operation: 'create',
      label: 'Aftosa',
    })
    expect(notice.message).toMatch(/la dosis no se descontó de 'Aftosa'/)
  })

  it('goes back when the record is deleted before it syncs', async () => {
    await seedVaccine()
    const { result } = renderHook(() => useSaludAnimal())
    await result.current.create(DOSE)
    expect(await shown('vac')).toBe(8)

    await result.current.remove('v-2')

    expect(await shown('vac')).toBe(10)
    expect(await fake.outbox.count()).toBe(0)
  })

  it('is recomputed when the record is edited while its creation still waits', async () => {
    await seedVaccine()
    const { result } = renderHook(() => useSaludAnimal())
    await result.current.create(DOSE)

    await result.current.update({ ...DOSE, dosis: 3 })
    expect(await shown('vac')).toBe(7)
    expect(fake.outbox.rows().map((e) => e.operation)).toEqual(['create'])

    await syncKeepingServerStock()
    expect(server.stock('vac')).toBe(7)
    expect(await shown('vac')).toBe(7)
    expect(stockRequests()).toEqual([])
  })

  it('moves nothing when a record the server already has is edited', async () => {
    await seedVaccine()
    const { result } = renderHook(() => useSaludAnimal())
    await result.current.create(DOSE)
    await syncKeepingServerStock()

    await result.current.update({ ...DOSE, dosis: 5, vacuna: 'Otra' })
    expect(await shown('vac')).toBe(8)
    expect(await fake.local_effects.count()).toBe(0)

    await syncKeepingServerStock()
    expect(server.stock('vac')).toBe(8)
  })

  it('is given back at once when a synced record is deleted offline, and once', async () => {
    await seedVaccine()
    const { result } = renderHook(() => useSaludAnimal())
    await result.current.create({ ...DOSE, supply_used: 's1', quantity_used: 4 })
    await syncKeepingServerStock()
    // The server's copy of the record says what it discounted and from where.
    await fake.vaccine_records.put({
      id: 'v-2',
      vaccine_name: 'Aftosa',
      dose: '2.000',
      supply_used: 's1',
      quantity_used: '4.000',
      dose_supply: 'vac',
      dose_quantity_used: '2.000',
      version: 1,
      deleted_at: null,
    })

    await result.current.remove('v-2')
    expect(await shown('vac')).toBe(10)
    expect(await shown('s1')).toBe(50)

    await syncKeepingServerStock()
    expect(server.stock('vac')).toBe(10)
    expect(server.stock('s1')).toBe(50)
    expect(await shown('vac')).toBe(10)
    expect(await fake.local_effects.count()).toBe(0)
    expect(stockRequests()).toEqual([])
  })

  it('gives nothing back for a record from before the server discounted the dose', async () => {
    await seedVaccine(8)
    await fake.vaccine_records.put({
      id: 'v-old',
      vaccine_name: 'Aftosa',
      dose: '2.000',
      version: 1,
      deleted_at: null,
    })
    const { result } = renderHook(() => useSaludAnimal())

    await result.current.remove('v-old')

    expect(await shown('vac')).toBe(8)
    expect(await fake.local_effects.count()).toBe(0)
  })

  it('is left alone for a row of an imported history', async () => {
    await seedVaccine()

    const effect = await vaccineDoseDiscount({
      vaccine_name: 'Aftosa',
      dose: '2',
      animal: 'a1',
      skip_dose_discount: true,
    })

    expect(effect).toEqual({ lines: [], short: null })
  })
})

describe('the supply a dose comes out of', () => {
  async function put(id: string, extra: Row = {}) {
    await fake.supplies.put({
      id,
      name: 'Aftosa',
      category: 'vacuna',
      quantity: '10.000',
      facility: 'f1',
      code: 'IN-500',
      deleted_at: null,
      ...extra,
    })
  }

  beforeEach(async () => {
    await fake.animals.put({ id: 'a1', facility: 'f1', deleted_at: null })
  })

  it('is a live Vacuna supply with exactly the name of the vaccine', async () => {
    await put('other-name', { name: 'Brucelosis' })
    await put('other-case', { name: 'aftosa' })
    await put('medicine', { category: 'medicamento' })
    await put('deleted', { deleted_at: '2026-01-01T00:00:00Z' })
    expect(await matchDoseSupply('Aftosa', 'a1')).toBeUndefined()

    await put('match')
    expect((await matchDoseSupply('Aftosa', 'a1'))?.id).toBe('match')
  })

  it('prefers the facility of the animal, whatever the code', async () => {
    await put('elsewhere', { facility: 'f2', code: 'IN-001' })
    await put('here', { facility: 'f1', code: 'IN-999' })

    expect((await matchDoseSupply('Aftosa', 'a1'))?.id).toBe('here')
  })

  it('takes nothing from another facility when the animal has one', async () => {
    await put('elsewhere', { facility: 'f2' })

    expect(await matchDoseSupply('Aftosa', 'a1')).toBeUndefined()
  })

  it('falls back to the lowest code, then the lowest id', async () => {
    await fake.animals.put({ id: 'a1', facility: null, deleted_at: null })
    await put('b', { facility: 'f2', code: 'IN-200' })
    await put('c', { facility: 'f3', code: 'IN-100' })
    await put('a', { facility: 'f2', code: 'IN-200' })

    expect((await matchDoseSupply('Aftosa', 'a1'))?.id).toBe('c')
    await fake.supplies.delete('c')
    expect((await matchDoseSupply('Aftosa', 'a1'))?.id).toBe('a')
  })

  it('does not look at the stock: the one that matches may still fall short', async () => {
    await put('here', { quantity: '0.000' })
    await put('elsewhere', { facility: 'f2', quantity: '50.000' })

    const effect = await vaccineDoseDiscount({ vaccine_name: 'Aftosa', dose: '2', animal: 'a1' })

    expect(effect.lines).toEqual([])
    expect(effect.short).toMatchObject({ supply_id: 'here', available: 0, requested: 2 })
  })
})
