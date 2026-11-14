import { describe, it, expect } from 'vitest'
import { productionPeriodFromParam } from '@/components/shared/periods'

describe('productionPeriodFromParam', () => {
  it('opens the calendar month so far for the monthly card', () => {
    expect(productionPeriodFromParam('month', '2026-11-13')).toEqual({
      period: 'custom',
      from: '2026-11-01',
      to: '2026-11-13',
    })
  })
  it('opens the six calendar months of the dashboard chart', () => {
    expect(productionPeriodFromParam('6m', '2026-03-10')).toEqual({
      period: 'custom',
      from: '2025-10-01',
      to: '2026-03-10',
    })
  })
  it('opens 3 or 12 calendar months for the other chart periods', () => {
    expect(productionPeriodFromParam('3m', '2026-02-10')?.from).toBe('2025-12-01')
    expect(productionPeriodFromParam('12m', '2026-11-13')?.from).toBe('2025-12-01')
  })
  it('keeps a preset and ignores an unknown value', () => {
    expect(productionPeriodFromParam('90d', '2026-11-13')).toEqual({ period: '90d' })
    expect(productionPeriodFromParam('nope', '2026-11-13')).toBeNull()
    expect(productionPeriodFromParam(null, '2026-11-13')).toBeNull()
  })
})
