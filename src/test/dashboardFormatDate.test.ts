import { describe, it, expect } from 'vitest'
import { formatDateES } from '@/features/dashboard/formatDateES'

describe('formatDateES', () => {
  it('keeps the calendar day of a date-only value', () => {
    expect(formatDateES('2026-11-20')).toBe('20 Nov')
    expect(formatDateES('2026-01-01')).toBe('1 Ene')
  })

  it('reads the day of a datetime from its date part', () => {
    expect(formatDateES('2026-12-31T23:30:00-05:00')).toBe('31 Dic')
  })

  it('shows a dash for an empty or malformed value', () => {
    expect(formatDateES('')).toBe('-')
  })
})
