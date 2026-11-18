import { describe, it, expect } from 'vitest'
import { fmtVariation, resultVariation } from '@/features/dashboard/financeKpi'

describe('Panel finance variation', () => {
  it('compares the month result with the last one', () => {
    expect(fmtVariation(resultVariation(120, 100))).toBe('+20%')
    expect(fmtVariation(resultVariation(80, 100))).toBe('-20%')
    expect(fmtVariation(resultVariation(100, 100))).toBe('0%')
  })

  it('reads a smaller loss as a gain', () => {
    expect(fmtVariation(resultVariation(-50, -100))).toBe('+50%')
  })

  it('shows zero variation without a last result', () => {
    expect(fmtVariation(resultVariation(100, 0))).toBe('0%')
    expect(fmtVariation(resultVariation(null, 100))).toBe('0%')
  })
})
