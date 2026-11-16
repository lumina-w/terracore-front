import { describe, expect, it } from 'vitest'
import { kpiStatusTone } from '@/components/molecules/kpiStatus'

describe('kpiStatusTone', () => {
  it('reads a balance or a change by its sign, 0 white', () => {
    expect(kpiStatusTone({ kind: 'sign', value: -5 })).toBe('danger')
    expect(kpiStatusTone({ kind: 'sign', value: 5 })).toBe('success')
    expect(kpiStatusTone({ kind: 'sign', value: 0 })).toBe('neutral')
    expect(kpiStatusTone({ kind: 'sign', value: null })).toBe('neutral')
  })

  it('turns red, yellow or green from 1 and white at 0', () => {
    expect(kpiStatusTone({ kind: 'alert', count: 0 })).toBe('neutral')
    expect(kpiStatusTone({ kind: 'alert', count: 1 })).toBe('danger')
    expect(kpiStatusTone({ kind: 'warn', count: 2 })).toBe('warning')
    expect(kpiStatusTone({ kind: 'good', count: 3 })).toBe('success')
  })

  it('compares a figure with its reference, and keeps informative cards blue', () => {
    expect(kpiStatusTone({ kind: 'compare', value: 10, reference: 8 })).toBe('success')
    expect(kpiStatusTone({ kind: 'compare', value: 6, reference: 8 })).toBe('danger')
    expect(kpiStatusTone({ kind: 'compare', value: 8, reference: 8 })).toBe('neutral')
    expect(kpiStatusTone({ kind: 'info' })).toBe('info')
    expect(kpiStatusTone({ kind: 'info', count: 0 })).toBe('neutral')
    expect(kpiStatusTone({ kind: 'info', count: null })).toBe('neutral')
    expect(kpiStatusTone({ kind: 'info', count: 5 })).toBe('info')
  })
})
