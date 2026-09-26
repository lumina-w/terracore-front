import { describe, expect, it } from 'vitest'
import { isStrongPassword, passwordChecks, PASSWORD_MIN_LENGTH } from '@/lib/password'

// Same cases as terracore-back `tests/test_password_policy.py`, so the
// checklist on screen and the backend rule cannot drift apart unnoticed.
describe('password rule shared with the backend', () => {
  it('is 10+ characters with upper, lower and a symbol', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(10)
  })

  it.each([
    ['Corta1!', ['length']],
    ['sinmayusculas1!', ['upper']],
    ['SINMINUSCULAS1!', ['lower']],
    ['SinEspeciales123', ['symbol']],
    ['Valida-2026x', []],
  ])('%s misses %j', (password, missing) => {
    const failed = passwordChecks(password)
      .filter(({ ok }) => !ok)
      .map(({ rule }) => rule.key)
    expect(failed).toEqual(missing)
    expect(isStrongPassword(password)).toBe(missing.length === 0)
  })

  it('no longer takes the old profile rule (8 characters, a digit)', () => {
    expect(isStrongPassword('Abcdef1!')).toBe(false)
  })

  it('does not require a digit, like the backend', () => {
    expect(isStrongPassword('Sin-Digitos-Aqui')).toBe(true)
  })
})
