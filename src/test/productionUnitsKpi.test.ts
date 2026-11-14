import { fmtQty } from '@/lib/quantity'
import { describe, it, expect } from 'vitest'
import {
  productionKpiBreakdown,
  productionKpiFigure,
  productionMonthTotal,
} from '@/features/dashboard/productionUnitsKpi'

const TODAY = '2026-11-14'

describe('productionKpiFigure', () => {
  it('shows the unit when the whole month is in one', () => {
    const f = productionKpiFigure(
      [
        { date: '2026-11-02', quantity: '100.5', unit: 'L' },
        { date: '2026-11-10', quantity: 49.5, unit: 'l' },
      ],
      TODAY,
    )
    expect(f.mixedUnits).toBeNull()
    expect(f.value).toMatch(/^150 L$/)
  })

  it('reports the mix instead of passing a sum of units off as one amount', () => {
    const f = productionKpiFigure(
      [
        { date: '2026-11-02', quantity: 100, unit: 'L' },
        { date: '2026-11-03', quantity: 50, unit: 'kg' },
      ],
      TODAY,
    )
    expect(f.mixedUnits).toEqual(['kg', 'L'])
    expect(f.value).not.toMatch(/[a-z]/i)
  })

  it('only counts the batches of the month up to today', () => {
    const f = productionKpiFigure(
      [
        { date: '2026-10-31', quantity: 999, unit: 'kg' },
        { date: '2026-11-20', quantity: 999, unit: 'uds' },
        { date: '2026-11-01', quantity: 7, unit: 'L' },
      ],
      TODAY,
    )
    expect(f).toEqual({ value: '7 L', mixedUnits: null })
  })

  it('answers a bare 0 for a month with no production', () => {
    expect(productionKpiFigure([], TODAY)).toEqual({ value: '0', mixedUnits: null })
  })
})

describe('productionKpiBreakdown', () => {
  it('lists the month by type and unit, with the batch unit and formatted figures', () => {
    const rows = productionKpiBreakdown(
      [
        { date: '2026-11-02', product_type: 'leche', quantity: '1200.5', unit: 'L' },
        { date: '2026-11-03', product_type: 'huevos', quantity: 30, unit: 'unidades' },
        { date: '2026-10-30', product_type: 'leche', quantity: 99, unit: 'L' },
        { date: '2026-11-20', product_type: 'leche', quantity: 99, unit: 'L' },
      ],
      '2026-11-14',
    )
    expect(rows).toEqual([
      { label: 'Leche', value: `${fmtQty(1200.5)} L` },
      { label: 'Huevos', value: '30 unidades' },
    ])
  })
})

describe('productionMonthTotal', () => {
  const batches = [
    { date: '2026-11-03', quantity: 40 },
    { date: '2026-10-10', quantity: 30 },
    { date: '2026-10-25', quantity: 500 },
    { date: '2026-11-20', quantity: 99 },
  ]

  it('compares the month so far with the same days of the month before', () => {
    expect(productionMonthTotal(batches, '2026-11-14', 0)).toBe(40)
    // Up to October 14th: the batch of the 25th is not part of the comparison.
    expect(productionMonthTotal(batches, '2026-11-14', 1)).toBe(30)
  })

  it('ends on the last day of a shorter month before', () => {
    const feb = [{ date: '2026-02-28', quantity: 7 }]
    expect(productionMonthTotal(feb, '2026-03-31', 1)).toBe(7)
  })
})
