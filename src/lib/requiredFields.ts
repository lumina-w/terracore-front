/**
 * Required fields of the create/edit modals: every field is required except the
 * notes (and the fields that are read-only, generated, or only shown when they
 * apply).
 *
 * Old records may have empty fields from before a field was required. So that
 * saving another change never becomes impossible because of an untouched legacy
 * empty, an EDIT only requires a field that was already filled when the form
 * opened (it cannot be emptied); a field that was empty stays optional until
 * someone fills it. A CREATE requires every field.
 *
 * 0 is a value (cost 0, quantity 0 where allowed): only an empty string, null
 * or undefined is blank.
 */
export const REQUIRED_MSG = 'Este campo es obligatorio'

export function isBlank(v: unknown): boolean {
  if (v === null || v === undefined) return true
  if (typeof v === 'string') return v.trim() === ''
  if (typeof v === 'number') return Number.isNaN(v)
  if (Array.isArray(v)) return v.length === 0
  return false
}

/** True when the field is required right now and has no value. */
export function isMissing(value: unknown, initial: unknown, editing: boolean): boolean {
  if (!isBlank(value)) return false
  return !editing || !isBlank(initial)
}

/** The submit-time message for a form that reports one error line. */
export function requiredMessage(label: string): string {
  return `${label}: ${REQUIRED_MSG.toLowerCase()}.`
}
