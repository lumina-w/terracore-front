import { describe, it, expect } from 'vitest'
import { sanitizeDecimalTyping as sanitizeSupply } from '@/features/insumos/numbers'
import { sanitizeDecimalTyping as sanitizeTool } from '@/features/herramientas/numbers'

// Audit 2.6/2.7: the supplies and tools forms stripped every non-digit
// character while typing, so a quantity or cost with decimals (the backend
// accepts DecimalField(decimal_places=2)) could never be entered.
describe.each([
  ['insumos', sanitizeSupply],
  ['herramientas', sanitizeTool],
])('sanitizeDecimalTyping (%s)', (_name, sanitize) => {
  it('keeps plain integers untouched', () => {
    expect(sanitize('1500')).toBe('1500')
  })

  it('accepts a comma decimal separator, normalized to a point', () => {
    expect(sanitize('12,5')).toBe('12.5')
  })

  it('accepts a point decimal separator', () => {
    expect(sanitize('12.5')).toBe('12.5')
  })

  it('caps at two decimal digits', () => {
    expect(sanitize('12,5678')).toBe('12.56')
  })

  it('keeps a trailing separator so typing can continue', () => {
    expect(sanitize('12.')).toBe('12.')
  })

  it('ignores a second separator', () => {
    expect(sanitize('12.5.3')).toBe('12.53')
  })

  it('strips letters and other symbols', () => {
    expect(sanitize('12kg,5')).toBe('12.5')
  })

  it('returns empty for empty input', () => {
    expect(sanitize('')).toBe('')
  })

  it('returns empty for a lone separator', () => {
    expect(sanitize(',')).toBe('')
  })
})
