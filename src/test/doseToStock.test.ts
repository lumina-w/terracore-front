import { describe, expect, it } from 'vitest'
import { doseToStock } from '@/lib/doseToStock'

const box = { unidad: 'caja', contenidoPorUnidad: 200, contenidoUnidad: 'ml' }

describe('doseToStock (same rule as the backend)', () => {
  it('keeps the dose when the stock is in its unit, ml and cc alike', () => {
    expect(doseToStock({ unidad: 'ml' }, 2.5, 'cc')).toBe(2.5)
  })

  it('converts with the presentation equivalence', () => {
    expect(doseToStock(box, 5, 'ml')).toBe(0.025)
    expect(doseToStock(box, 2.5, 'ml')).toBe(0.013)
  })

  it('never goes below 0.001', () => {
    expect(doseToStock(box, 0.01, 'ml')).toBe(0.001)
  })

  it('cannot convert without an equivalence for that unit', () => {
    expect(doseToStock(box, 5, 'g')).toBeNull()
    expect(doseToStock({ unidad: 'caja' }, 5, 'ml')).toBeNull()
    expect(doseToStock(box, 0, 'ml')).toBeNull()
  })
})
