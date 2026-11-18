import { countryByDial, DEFAULT_COUNTRY_ISO, findCountry } from '@/lib/countries'
import type { Country } from '@/lib/countries'

/**
 * A phone travels as `+<dial code> <national number>` (`+57 3001234567`), the format the
 * backend validates. Phones saved before that rule have no dial code (`300 000 0000`) or a
 * different spacing: they are shown and edited without being rewritten until the user
 * changes them.
 */
export const PHONE_FORMAT = /^\+[1-9][0-9]{0,2} [0-9]{6,14}$/

export type PhoneParts = {
  /** Dial code without the plus, `57`. */
  dial: string
  /** Digits after the dial code. */
  national: string
  /** False when the value did not come in the `+<dial> <number>` shape. */
  legacy: boolean
}

const digitsOf = (s: string) => s.replace(/\D/g, '')

export function joinPhone(dial: string, national: string): string {
  const n = digitsOf(national)
  return n ? `+${dial} ${n}` : ''
}

/**
 * Splits a stored phone. A value with a plus is matched to the longest known dial code;
 * one without is taken as a national number of the default country.
 */
export function splitPhone(value: string | null | undefined): PhoneParts {
  const raw = (value ?? '').trim()
  const defaults = findCountry(DEFAULT_COUNTRY_ISO)
  if (!raw) return { dial: defaults.dial, national: '', legacy: false }
  if (raw.startsWith('+')) {
    const exact = /^\+(\d{1,3}) (\d+)$/.exec(raw)
    if (exact && countryByDial(exact[1])) {
      return { dial: exact[1], national: exact[2], legacy: false }
    }
    const digits = digitsOf(raw)
    for (const len of [3, 2, 1]) {
      const dial = digits.slice(0, len)
      if (countryByDial(dial)) {
        return { dial, national: digits.slice(len), legacy: true }
      }
    }
    return { dial: defaults.dial, national: digits, legacy: true }
  }
  return { dial: defaults.dial, national: digitsOf(raw), legacy: true }
}

/** The country a dial code points to; unknown codes fall back to the default one. */
export function countryOfDial(dial: string): Country {
  return countryByDial(dial) ?? findCountry(DEFAULT_COUNTRY_ISO)
}

export function nationalLengthHint(country: Country): string {
  return country.min === country.max
    ? `${country.min} dígitos`
    : `entre ${country.min} y ${country.max} dígitos`
}

/**
 * Message for a phone that does not fit its country, or null when it does. An empty value is
 * valid unless `required`. A legacy value (no dial code) is only checked for a minimum of
 * digits, so a profile that kept its old phone is not blocked.
 */
export function phoneError(value: string, required = false): string | null {
  const raw = (value ?? '').trim()
  if (!raw) return required ? 'Escribe tu teléfono.' : null
  const parts = splitPhone(raw)
  if (parts.legacy) {
    return parts.national.length >= 6 ? null : 'Escribe al menos 6 dígitos.'
  }
  const country = countryOfDial(parts.dial)
  const n = parts.national.length
  if (n < country.min || n > country.max) {
    return `En ${country.name} el teléfono lleva ${nationalLengthHint(country)}.`
  }
  return null
}

export function isValidPhone(value: string, required = false): boolean {
  return phoneError(value, required) === null
}
