import { describe, it, expect } from 'vitest'
import { daysUntil, fmtCOP } from '@/features/animales/format'

describe('animales format helpers', () => {
  it('formats pesos with es-CO grouping and a dash for no amount', () => {
    expect(fmtCOP(1250000)).toBe('$1.250.000')
    expect(fmtCOP(0)).toBe('$0')
    expect(fmtCOP(null)).toBe('-')
    expect(fmtCOP(undefined)).toBe('-')
  })

  it('counts whole days from today, ignoring the time of day', () => {
    const now = new Date('2026-11-14T23:30:00')
    expect(daysUntil('2026-11-14', now)).toBe(0)
    expect(daysUntil('2026-11-19', now)).toBe(5)
    expect(daysUntil('2026-11-10', now)).toBe(-4)
    expect(daysUntil('2026-11-19T08:00:00Z', now)).toBe(5)
  })
})
