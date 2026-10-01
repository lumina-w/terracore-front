import type { ChangeEvent, CompositionEvent } from 'react'

/**
 * What each free-text field of the forms admits, mirrored from the backend validators
 * (`core/validators.py`): any Unicode letter (tildes, ñ, ü, ...) and combining mark, plus
 * the punctuation of the field. Everything else is dropped while typing.
 *
 * The filter keeps the character classes Unicode-wide (`\p{L}`, `\p{M}`) instead of listing
 * Spanish letters: a list always misses one, and an accent typed with a dead key reaches the
 * input first as a lone combining mark.
 */
const strip = (allowed: string, digits: boolean) =>
  new RegExp(`[^\\p{L}\\p{M}${digits ? '\\d' : ''}${allowed}]`, 'gu')

const NAME_RE = strip(" '’.\\-", false)
const COMPANY_RE = strip(" &.,'’\\-()/#°+:@", true)
const JOB_RE = strip(" .,'’\\-()/&", true)
const ADDRESS_RE = strip(" .,'’\\-()/#°:&+", true)

/** Composes accents (`e` + `´` becomes `é`) before filtering, so one letter is one character. */
const make = (re: RegExp) => (v: string) => v.normalize('NFC').replace(re, '')

export const filterPersonName = make(NAME_RE)
export const filterCompanyText = make(COMPANY_RE)
export const filterJobTitle = make(JOB_RE)
export const filterAddressText = make(ADDRESS_RE)

export const filterDigits = (v: string) => v.replace(/\D/g, '')
/** NIT: digits and the verification hyphen. */
export const filterNit = (v: string) => v.replace(/[^\d-]/g, '')

/**
 * `onChange` + `onCompositionEnd` for an input that filters what it takes.
 *
 * While an IME or a dead key is composing (`isComposing`), the browser holds a provisional
 * character in the field (`´` waiting for the vowel). Filtering then deletes it and cancels
 * the accent, which is why a field that filters on every keystroke can refuse "é" on a
 * keyboard with dead keys. The filter runs again when the composition ends.
 */
export function filteredInput(filter: (v: string) => string, set: (v: string) => void) {
  return {
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      const composing = (e.nativeEvent as InputEvent | undefined)?.isComposing === true
      set(composing ? e.target.value : filter(e.target.value))
    },
    onCompositionEnd: (e: CompositionEvent<HTMLInputElement>) => {
      set(filter(e.currentTarget.value))
    },
  }
}
