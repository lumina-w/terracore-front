import { describe, it, expect } from 'vitest'
import { filterNit, nitCheckDigit, nitError, normalizeNit } from '@/lib/nit'

describe('NIT', () => {
  it('computes the DIAN check digit', () => {
    expect(nitCheckDigit('800197268')).toBe(4)
    expect(nitCheckDigit('860002964')).toBe(4)
  })

  it('accepts a NIT with its right check digit, with or without dots', () => {
    expect(nitError('800197268-4')).toBeNull()
    expect(nitError('800.197.268-4')).toBeNull()
    expect(nitError('')).toBeNull()
  })

  it('refuses a wrong check digit or a NIT without it', () => {
    expect(nitError('800197268-5')).toMatch(/dígito de verificación/)
    expect(nitError('800197268')).toMatch(/por ejemplo/)
    expect(nitError('80019A268-4')).toMatch(/por ejemplo/)
  })

  it('normalizes and filters what is typed', () => {
    expect(normalizeNit('800 197.268-4')).toBe('800197268-4')
    expect(filterNit('800a19-7-2')).toBe('80019-72')
  })
})
