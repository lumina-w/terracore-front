import { describe, it, expect } from 'vitest'
import { lowStockRows } from '@/features/dashboard/lowStockRows'
import { fmtQty } from '@/lib/quantity'

describe('lowStockRows', () => {
  it('formats the decimal strings of the API instead of printing "10.000"', () => {
    const rows = lowStockRows([
      { id: 'a', name: 'Sal', quantity: '12.500', min_quantity: '10.000', unit: 'kg' },
      { id: 'b', name: 'Crítico', quantity: '1.000', min_quantity: '10.000', unit: 'kg' },
      { id: 'c', name: 'Normal', quantity: '99.000', min_quantity: '10.000', unit: 'kg' },
    ])
    expect(rows).toEqual([
      { id: 'a', nombre: 'Sal', minimo: fmtQty(10), actual: fmtQty(12.5), unidad: 'kg' },
    ])
    expect(rows[0].minimo).not.toBe('10.000')
  })
})
