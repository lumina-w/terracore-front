import { describe, expect, it } from 'vitest'
import {
  batchesInPeriod,
  consumedCategories,
  consumedSupplies,
  periodStart,
} from '@/components/dashboard/supplyConsumption'

const supplies = [
  { id: 's1', name: 'Concentrado', category: 'alimento' },
  { id: 's2', name: 'Ivermectina', category: 'medicamento' },
]

describe('periodStart', () => {
  it('counts today as the last day of the period', () => {
    expect(periodStart('2026-11-14', 7)).toBe('2026-11-08')
    expect(periodStart('2026-03-01', 1)).toBe('2026-03-01')
  })
})

describe('batchesInPeriod', () => {
  it('keeps only batches between the period start and today', () => {
    const batches = [{ date: '2026-11-07' }, { date: '2026-11-08' }, { date: '2026-11-15' }]
    expect(batchesInPeriod(batches, '2026-11-14', 7)).toEqual([{ date: '2026-11-08' }])
  })
})

describe('consumedSupplies', () => {
  it('sums what the batches used, not the stock on hand', () => {
    const bars = consumedSupplies(
      [
        {
          date: '2026-11-10',
          supplies_used: [{ name: 'Concentrado', quantity: '2.5', unit: 'kg', supply_id: 's1' }],
        },
        {
          date: '2026-11-11',
          supplies_used: [{ name: 'Concentrado', quantity: 1.5, unit: 'kg', supply_id: 's1' }],
        },
      ],
      supplies,
    )
    expect(bars).toEqual([{ label: 'Concentrado', quantity: 4, unit: 'kg', category: 'alimento' }])
  })

  it('resolves the category by name for lines without a supply link', () => {
    const bars = consumedSupplies(
      [{ date: '2026-11-10', supplies_used: [{ name: 'ivermectina ', quantity: 3, unit: 'ml' }] }],
      supplies,
    )
    expect(bars[0]).toMatchObject({ label: 'Ivermectina', category: 'medicamento' })
  })

  it('files unknown supplies under otro and keeps different units apart', () => {
    const bars = consumedSupplies(
      [
        {
          date: '2026-11-10',
          supplies_used: [
            { name: 'Sal', quantity: 2, unit: 'kg' },
            { name: 'Sal', quantity: 1, unit: 'saco' },
            { name: 'Sal', quantity: 0, unit: 'kg' },
          ],
        },
      ],
      supplies,
    )
    expect(bars).toHaveLength(2)
    expect(bars.every((b) => b.category === 'otro')).toBe(true)
  })
})

describe('consumedCategories', () => {
  it('orders categories by how many supplies they hold', () => {
    const bars = [
      { label: 'A', quantity: 1, unit: 'kg', category: 'medicamento' },
      { label: 'B', quantity: 1, unit: 'kg', category: 'alimento' },
      { label: 'C', quantity: 1, unit: 'kg', category: 'alimento' },
    ]
    expect(consumedCategories(bars)).toEqual([
      { category: 'alimento', count: 2 },
      { category: 'medicamento', count: 1 },
    ])
  })
})
