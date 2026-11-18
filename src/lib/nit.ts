/**
 * Colombian NIT: the base number, a dash and the DIAN check digit (`900123456-7`).
 * Mirrors `validate_nit` of the backend: dots and spaces are ignored, and the check digit
 * must be the one the DIAN algorithm gives for the base.
 */
const WEIGHTS = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71]

const NIT_SHAPE = /^(\d{5,15})-(\d)$/

export function nitCheckDigit(base: string): number {
  const digits = base.split('').reverse()
  const sum = digits.reduce((acc, d, i) => acc + Number(d) * WEIGHTS[i], 0)
  const r = sum % 11
  return r > 1 ? 11 - r : r
}

/** Drops dots and spaces, the separators people type. */
export const normalizeNit = (value: string): string => value.replace(/[.\s]/g, '')

/** Keeps digits, dots, spaces and one dash while typing. */
export function filterNit(value: string): string {
  const kept = value.replace(/[^\d.\s-]/g, '')
  const dash = kept.indexOf('-')
  return dash < 0 ? kept : kept.slice(0, dash + 1) + kept.slice(dash + 1).replace(/-/g, '')
}

/** Message for a NIT that is not valid, or null. An empty NIT is valid: it is optional. */
export function nitError(value: string): string | null {
  const v = normalizeNit(value ?? '')
  if (!v) return null
  const m = NIT_SHAPE.exec(v)
  if (!m) return 'Escribe el NIT con su dígito de verificación, por ejemplo 900123456-7.'
  if (nitCheckDigit(m[1]) !== Number(m[2])) {
    return 'El dígito de verificación del NIT no corresponde.'
  }
  return null
}
