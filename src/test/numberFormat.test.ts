import { describe, expect, it } from 'vitest'
import {
  caretForSignificant,
  cleanNumberPaste,
  cleanNumberTyping,
  formatNumberDisplay,
  significantBefore,
} from '@/lib/numberFormat'

describe('formatNumberDisplay', () => {
  it('groups thousands with a point and uses a comma for decimals', () => {
    expect(formatNumberDisplay('100000')).toBe('100.000')
    expect(formatNumberDisplay('1234567.5')).toBe('1.234.567,5')
    expect(formatNumberDisplay('999')).toBe('999')
    expect(formatNumberDisplay('12.')).toBe('12,')
    expect(formatNumberDisplay('-1500')).toBe('-1.500')
    expect(formatNumberDisplay('')).toBe('')
  })
})

describe('cleanNumberTyping', () => {
  it('drops grouping points and keeps the comma as decimal separator', () => {
    expect(cleanNumberTyping('100.000')).toBe('100000')
    expect(cleanNumberTyping('1.500,75')).toBe('1500.75')
    expect(cleanNumberTyping('12,')).toBe('12.')
    expect(cleanNumberTyping(',5')).toBe('0.5')
  })
  it('limits decimals and rejects letters', () => {
    expect(cleanNumberTyping('1,234')).toBe('1.23')
    expect(cleanNumberTyping('12abc')).toBe('12')
    expect(cleanNumberTyping('1,5', { decimals: 0 })).toBe('15')
  })
  it('accepts a minus sign only when negatives are allowed', () => {
    expect(cleanNumberTyping('-5')).toBe('5')
    expect(cleanNumberTyping('-5', { allowNegative: true })).toBe('-5')
  })
  it('strips leading zeros', () => {
    expect(cleanNumberTyping('007')).toBe('7')
  })
})

describe('cleanNumberPaste', () => {
  it('reads a point decimal as a decimal and es-CO text as es-CO', () => {
    expect(cleanNumberPaste('1500.50')).toBe('1500.50')
    expect(cleanNumberPaste('1,500.5')).toBe('1500.5')
    expect(cleanNumberPaste('1.500,5')).toBe('1500.5')
    expect(cleanNumberPaste('2.500.000')).toBe('2500000')
  })
})

describe('caret helpers', () => {
  it('keeps the caret on the same digit when grouping changes', () => {
    const before = significantBefore('1.0000', 6)
    expect(before).toBe(5)
    expect(caretForSignificant('10.000', before)).toBe(6)
  })
})
