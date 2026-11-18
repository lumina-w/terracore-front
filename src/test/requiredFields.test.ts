import { describe, it, expect } from 'vitest'
import { isBlank, isMissing, requiredMessage, REQUIRED_MSG } from '@/lib/requiredFields'

describe('required fields of the modals', () => {
  it('treats 0 as a value and only empty things as blank', () => {
    expect(isBlank('')).toBe(true)
    expect(isBlank('  ')).toBe(true)
    expect(isBlank(null)).toBe(true)
    expect(isBlank(undefined)).toBe(true)
    expect(isBlank(0)).toBe(false)
    expect(isBlank('0')).toBe(false)
    expect(isBlank([])).toBe(true)
    expect(isBlank(['leche'])).toBe(false)
  })

  it('requires every field when creating', () => {
    expect(isMissing('', '', false)).toBe(true)
    expect(isMissing([], [], false)).toBe(true)
    expect(isMissing('x', '', false)).toBe(false)
    expect(isMissing(['leche'], [], false)).toBe(false)
    expect(isMissing(0, null, false)).toBe(false)
  })

  it('on edit only requires what was already filled, so a legacy empty never blocks saving', () => {
    expect(isMissing('', '', true)).toBe(false)
    expect(isMissing('', null, true)).toBe(false)
    expect(isMissing([], [], true)).toBe(false)
    expect(isMissing('', 'Hartón', true)).toBe(true)
    expect(isMissing([], ['leche'], true)).toBe(true)
    expect(isMissing('Criollo', 'Hartón', true)).toBe(false)
  })

  it('words the message in Spanish', () => {
    expect(REQUIRED_MSG).toBe('Este campo es obligatorio')
    expect(requiredMessage('NIT')).toBe('NIT: este campo es obligatorio.')
  })
})
