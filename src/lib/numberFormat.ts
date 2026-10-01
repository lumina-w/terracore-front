/**
 * Number fields shown with es-CO grouping while the user types (`100000` ->
 * `100.000`, decimals after a comma) but stored as a clean string with a point
 * as decimal separator (`"100000"`, `"1500.5"`), which is what `Number()`,
 * `parseDecimalInput` and the API expect.
 */

export type NumberFormatOptions = {
  /** Max digits after the decimal separator. `0` means integers only. Default 2. */
  decimals?: number
  /** Accept a leading minus sign. Default false. */
  allowNegative?: boolean
}

/**
 * Typed text -> clean string. Dots are grouping marks and are dropped, the
 * comma is the decimal separator. A trailing separator (`"12."`) is kept so the
 * user can keep typing decimals.
 */
export function cleanNumberTyping(raw: string, opts: NumberFormatOptions = {}): string {
  const { decimals = 2, allowNegative = false } = opts
  let negative = false
  let intPart = ''
  let fracPart = ''
  let sepSeen = false
  for (const ch of raw) {
    if (ch >= '0' && ch <= '9') {
      if (sepSeen) {
        if (fracPart.length < decimals) fracPart += ch
      } else {
        intPart += ch
      }
    } else if (ch === ',' && decimals > 0 && !sepSeen) {
      sepSeen = true
    } else if (ch === '-' && allowNegative && !intPart && !sepSeen) {
      negative = true
    }
  }
  intPart = intPart.replace(/^0+(?=\d)/, '')
  const sign = negative ? '-' : ''
  if (!sepSeen) return intPart || negative ? `${sign}${intPart}` : ''
  return `${sign}${intPart || '0'}.${fracPart}`
}

/** Pasted text: `1500.50` / `1,500.50` read as point decimals, `1.500,50` as es-CO. */
export function cleanNumberPaste(raw: string, opts: NumberFormatOptions = {}): string {
  const s = raw.trim().replace(/\s+/g, '')
  if (/^-?\d+\.\d{1,2}$/.test(s) || /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
    return cleanNumberTyping(s.replace(/,/g, '').replace('.', ','), opts)
  }
  return cleanNumberTyping(s, opts)
}

/** Clean string -> text shown in the field (`"1500.5"` -> `"1.500,5"`). */
export function formatNumberDisplay(clean: string): string {
  if (!clean) return ''
  const negative = clean.startsWith('-')
  const body = negative ? clean.slice(1) : clean
  const [intPart, frac] = body.split('.')
  const grouped = (intPart ?? '').replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const hasSep = body.includes('.')
  return `${negative ? '-' : ''}${grouped}${hasSep ? `,${frac ?? ''}` : ''}`
}

/** Clean string -> number, or null when empty / not finite. */
export function numberFromClean(clean: string): number | null {
  if (!clean || clean === '-') return null
  const n = Number(clean)
  return Number.isFinite(n) ? n : null
}

/** Number -> clean string for seeding a field from stored data. */
export function cleanFromNumber(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return ''
  return String(n)
}

/** Count of significant characters (digits, comma, minus) in `text.slice(0, end)`. */
export function significantBefore(text: string, end: number): number {
  let n = 0
  for (let i = 0; i < end && i < text.length; i++) if (text[i] !== '.') n++
  return n
}

/** Caret index in `text` right after the `count`-th significant character. */
export function caretForSignificant(text: string, count: number): number {
  if (count <= 0) return 0
  let n = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '.') n++
    if (n === count) return i + 1
  }
  return text.length
}
