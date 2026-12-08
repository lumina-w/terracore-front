import { describe, it, expect, vi, beforeEach } from 'vitest'

// Quantities now serialize with 3 decimals ('1.250'): every mapper and parser
// reads them as numbers, with no drift and no trailing zeros on screen.
vi.mock('@/services/auth', () => ({ fetchWithAuth: vi.fn(), fetchAllPages: vi.fn() }))
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { fetchAllPages } from '@/services/auth'
import { db } from '@/lib/db'
import {
  fromBackend as supplyFromBackend,
  getStockMovements,
} from '@/features/insumos/insumosService'
import { fromBackend as batchFromBackend } from '@/features/produccion/produccionService'
import {
  fromBackend as vaccineFromBackend,
  toBackend as vaccineToBackend,
} from '@/features/salud-animal/saludService'
import { purchaseFromBackend, lossFromBackend } from '@/features/finance/financeService'
import { fmtQty, quantityFromClean } from '@/lib/quantity'
import { readMovementLedger } from '@/lib/localMovements'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'
import type { BackendSupply } from '@/features/insumos/types'
import type { BackendBatch } from '@/features/produccion/types'

const fake = db as unknown as FakeDb

beforeEach(() => resetFakeDb(fake))

describe('3-decimal strings from the API', () => {
  it('a supply with quantity "1.250" and min "0.125"', () => {
    const s = supplyFromBackend({
      id: 's',
      code: 'INS-001',
      name: 'Sal',
      category: 'alimento',
      quantity: '1.250',
      min_quantity: '0.125',
      unit: 'kg',
      unit_cost: '20.50',
      supplier: 'x',
      last_purchase: '2026-01-01',
    } as unknown as BackendSupply)
    expect(s.cantidad).toBe(1.25)
    expect(s.minimo).toBe(0.125)
    expect(fmtQty(s.cantidad)).toBe('1,25')
  })

  it('stock movements carry quantities and the read-only unit cost', async () => {
    vi.mocked(fetchAllPages).mockResolvedValue([
      {
        id: 'm1',
        tipo: 'entrada',
        cantidad: '0.500',
        cantidad_anterior: '1.250',
        cantidad_nueva: '1.750',
        nota: '',
        unit_cost: '20.00',
        user_name: null,
        created_at: '2026-09-01T10:00:00Z',
      },
      {
        id: 'm2',
        tipo: 'salida',
        cantidad: '0.125',
        cantidad_anterior: '1.750',
        cantidad_nueva: '1.625',
        nota: '',
        unit_cost: null,
        user_name: null,
        created_at: '2026-09-02T10:00:00Z',
      },
    ])
    const [entrada, salida] = await getStockMovements('s')
    expect(entrada).toMatchObject({
      cantidad: 0.5,
      cantidadAnterior: 1.25,
      cantidadNueva: 1.75,
      unitCost: 20,
    })
    expect(salida).toMatchObject({ cantidad: 0.125, unitCost: null })
  })

  it('a batch with supplies_used quantities as text or number', () => {
    const b = batchFromBackend({
      id: 'b',
      batch_code: 'L-1',
      date: '2026-09-01',
      product_type: 'leche',
      quantity: '10.500',
      unit: 'L',
      supplies_used: [
        { name: 'Sal', quantity: '1.250', unit: 'kg' },
        { name: 'Maíz', quantity: 0.125, unit: 'kg' },
      ],
    } as unknown as BackendBatch)
    expect(b.cantidad).toBe(10.5)
    expect(b.suppliesUsed.map((s) => s.quantity)).toEqual([1.25, 0.125])
  })

  it('a vaccine dose of "0.125" ml travels back as "0.125"', () => {
    const v = vaccineFromBackend({
      id: 'v',
      code: 'VAC-1',
      animal: 'a',
      vaccine_name: 'Aftosa',
      applied_at: '2026-01-01',
      expires_at: '2026-07-01',
      responsible: 'u',
      result: 'exitoso',
      dose: '0.125',
      unit: 'ml',
    })
    expect(v.dosis).toBe(0.125)
    expect(vaccineToBackend(v).dose).toBe('0.125')
    expect(vaccineToBackend({ ...v, dosis: 1.2500001 }).dose).toBe('1.25')
  })

  it('purchase items and loss quantity with 3 decimals', () => {
    const p = purchaseFromBackend({
      id: 'p',
      supplier: 's',
      facility: null,
      date: '2026-09-01',
      invoice_number: 'F-1',
      status: 'pagada',
      notes: '',
      items: [{ id: 'i', supply: null, description: 'Sal', quantity: '2.500', unit_cost: '10.00' }],
    })
    expect(p.items[0].quantity).toBe(2.5)
    const l = lossFromBackend({
      id: 'l',
      cause: 'otro',
      facility: null,
      description: '',
      estimated_value: '5.00',
      occurred_at: '2026-09-01',
      animal: null,
      batch: null,
      supply: null,
      quantity: '0.125',
      recorded_by: null,
      recorded_by_name: null,
      created_at: '2026-09-01T00:00:00Z',
    })
    expect(l.quantity).toBe(0.125)
  })

  it('reads the clean value of an input with 3 decimals, and rejects a fourth', () => {
    expect(quantityFromClean('1.250')).toBe(1.25)
    expect(quantityFromClean('0.1259')).toBeNull()
  })
})

describe('the movements known offline', () => {
  it('reads the saved list and the adjustments still in the outbox', async () => {
    await fake.api_cache.put({
      key: '/api/v1/inventory/movements/?page_size=500',
      body: JSON.stringify({
        results: [
          {
            supply: 's1',
            tipo: 'entrada',
            cantidad: '2.500',
            unit_cost: '20.00',
            created_at: '2026-09-04T15:00:00Z',
          },
          {
            supply: 's1',
            tipo: 'salida',
            cantidad: '1.000',
            unit_cost: null,
            created_at: '2026-09-05T15:00:00Z',
          },
        ],
        next: null,
      }),
      cached_at: 'then',
    })
    await fake.outbox.add({
      model: 'supplies',
      operation: 'update',
      record_id: 's1',
      created_at: '2026-09-06T15:00:00Z',
      payload: { quantity: 3.25, quantity_base: 4, unit_cost: 20 },
    })
    await fake.outbox.add({
      model: 'supplies',
      operation: 'create',
      record_id: 's2',
      created_at: '2026-09-07T15:00:00Z',
      payload: { quantity: 0.5, unit_cost: 10 },
    })
    const ledger = await readMovementLedger()
    expect(ledger).toEqual([
      { supply: 's1', tipo: 'entrada', cantidad: 2.5, unit_cost: 20, day: '2026-09-04' },
      { supply: 's1', tipo: 'salida', cantidad: 1, unit_cost: null, day: '2026-09-05' },
      // the adjustment moved the stock by -0.75: a consumption, without a cost of its own
      { supply: 's1', tipo: 'salida', cantidad: 0.75, unit_cost: null, day: '2026-09-06' },
      { supply: 's2', tipo: 'entrada', cantidad: 0.5, unit_cost: 10, day: '2026-09-07' },
    ])
  })
})
