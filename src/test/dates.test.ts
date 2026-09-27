import { describe, it, expect, vi, afterEach } from 'vitest'
import { todayInBogota } from '@/lib/dates'
import { todayISO } from '@/features/finance/format'

// Colombia is UTC-5 all year. From 19:00 to 24:00 there the UTC day is already
// tomorrow, and the backend rejects tomorrow as a future date.
describe('todayInBogota', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('stays on the Colombian day between 19:00 and 24:00, when UTC is already tomorrow', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-25T21:30:00-05:00'))

    expect(new Date().toISOString().slice(0, 10)).toBe('2026-09-26')
    expect(todayInBogota()).toBe('2026-09-25')
    expect(todayISO()).toBe('2026-09-25')
  })

  it('turns over at midnight in Colombia, not at midnight UTC', () => {
    expect(todayInBogota(new Date('2026-09-25T19:00:00-05:00'))).toBe('2026-09-25')
    expect(todayInBogota(new Date('2026-09-25T23:59:59-05:00'))).toBe('2026-09-25')
    expect(todayInBogota(new Date('2026-09-26T00:00:00-05:00'))).toBe('2026-09-26')
  })

  it('agrees with UTC during the Colombian day', () => {
    expect(todayInBogota(new Date('2026-01-01T10:00:00-05:00'))).toBe('2026-01-01')
  })

  it('crosses a year boundary on the Colombian calendar', () => {
    expect(todayInBogota(new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-31')
  })
})
