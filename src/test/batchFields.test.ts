import { describe, expect, it } from 'vitest'
import { batchBranch, batchProductionCost, batchVariation } from '@/features/produccion/batchFields'

describe('batchBranch', () => {
  it('names the branch, and reads a crop link as agricultural', () => {
    expect(batchBranch({ rama: 'pecuaria', crop: null })).toBe('Pecuaria')
    expect(batchBranch({ rama: 'agricola', crop: null })).toBe('Agrícola')
    expect(batchBranch({ rama: undefined, crop: 'c-1' })).toBe('Agrícola')
  })
})

describe('batchProductionCost', () => {
  it('adds the supplies at their frozen cost and the extra cost, per unit too', () => {
    // 120 eggs, 12 kg of feed charged at 3.000 when consumed, 9.000 extra.
    const cost = batchProductionCost(
      {
        cantidad: 120,
        costo: 9000,
        suppliesUsed: [
          { name: 'Alimento', quantity: 12, unit: 'kg', supply_id: 's-1', unit_cost: 3000 },
        ],
      },
      // The supply costs 3.500 now: the batch keeps the 3.000 it was charged.
      () => 3500,
    )
    expect(cost).toEqual({ supplies: 36000, extra: 9000, total: 45000, perUnit: 375 })
  })
})

describe('batchVariation', () => {
  const lote = {
    cantidad: 100,
    sale_price: 50,
    costo: 1000,
    suppliesUsed: [
      { name: 'Concentrado', quantity: 10, unit: 'kg', supply_id: 's-1' },
      { name: 'Histórico', quantity: 5, unit: 'kg' },
    ],
  }

  it('is the sale minus the production cost and the linked supplies at their unit cost', () => {
    expect(batchVariation(lote, (id) => (id === 's-1' ? 200 : null))).toBe(2000)
    expect(batchVariation({ ...lote, sale_price: 0 }, () => 200)).toBe(-3000)
  })

  it('is unknown while the sale price is', () => {
    expect(batchVariation({ ...lote, sale_price: null })).toBeNull()
  })
})
