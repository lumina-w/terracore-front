import { describe, expect, it } from 'vitest'
import { COUNTRIES, searchCountries } from '@/lib/countries'
import { joinPhone, phoneError, PHONE_FORMAT, splitPhone } from '@/lib/phone'

describe('phone format', () => {
  it('joins the dial code and the national number the way the backend expects', () => {
    expect(joinPhone('57', '3001234567')).toBe('+57 3001234567')
    expect(PHONE_FORMAT.test(joinPhone('57', '300 123 4567'))).toBe(true)
    expect(joinPhone('57', '')).toBe('')
  })

  it('splits a saved phone into dial code and number', () => {
    expect(splitPhone('+57 3001234567')).toEqual({
      dial: '57',
      national: '3001234567',
      legacy: false,
    })
    expect(splitPhone('+593 991234567')).toMatchObject({ dial: '593', national: '991234567' })
  })

  it('shows an old phone without dial code as a Colombian number and flags it as legacy', () => {
    expect(splitPhone('300 000 0000')).toEqual({ dial: '57', national: '3000000000', legacy: true })
    expect(splitPhone('+57 300 000 0000')).toEqual({
      dial: '57',
      national: '3000000000',
      legacy: true,
    })
    expect(splitPhone('')).toMatchObject({ dial: '57', national: '', legacy: false })
  })
})

describe('phone validation by country', () => {
  it('accepts a number with the length of its country', () => {
    expect(phoneError('+57 3001234567')).toBeNull()
    expect(phoneError('+52 5512345678')).toBeNull()
    expect(phoneError('+51 912345678')).toBeNull()
    expect(phoneError('+56 912345678')).toBeNull()
  })

  it('rejects a number that is too short or too long for its country', () => {
    expect(phoneError('+57 30012345678')).toMatch(/Colombia/)
    expect(phoneError('+52 551234')).toMatch(/México.*10 dígitos/)
    expect(phoneError('+51 9123456789')).toMatch(/Perú/)
  })

  it('treats an empty phone as valid unless it is required', () => {
    expect(phoneError('')).toBeNull()
    expect(phoneError('', true)).toMatch(/teléfono/i)
  })

  it('does not block an old phone without dial code', () => {
    expect(phoneError('300 000 0000')).toBeNull()
    expect(phoneError('123')).toMatch(/6 dígitos/)
  })

  it('every country range satisfies the backend regex', () => {
    for (const c of COUNTRIES) {
      const min = joinPhone(c.dial, '1'.repeat(c.min))
      const max = joinPhone(c.dial, '1'.repeat(c.max))
      expect(PHONE_FORMAT.test(min), c.name).toBe(true)
      expect(PHONE_FORMAT.test(max), c.name).toBe(true)
    }
  })
})

describe('country list', () => {
  it('puts Colombia first and offers only Latin America', () => {
    expect(COUNTRIES[0].iso).toBe('CO')
    for (const iso of ['MX', 'AR', 'PE', 'EC', 'CL', 'VE', 'DO']) {
      expect(COUNTRIES.some((c) => c.iso === iso)).toBe(true)
    }
    for (const iso of ['US', 'ES', 'CA', 'DE', 'GB']) {
      expect(COUNTRIES.some((c) => c.iso === iso)).toBe(false)
    }
  })

  it('searches by name without accents, by code and by dial code', () => {
    expect(searchCountries('mexico').map((c) => c.iso)).toContain('MX')
    expect(searchCountries('peru').map((c) => c.iso)).toEqual(['PE'])
    expect(searchCountries('+593').map((c) => c.iso)).toContain('EC')
    expect(searchCountries('cu').map((c) => c.iso)).toContain('CU')
    expect(searchCountries('zzz')).toHaveLength(0)
  })
})
