/**
 * Numbers typed by hand in the batch form and the CSV import.
 *
 * `Number('1,5')` is `NaN`, and the form used to turn that into 0, so a
 * Colombian user typing a decimal comma saved nothing. The backend stores these
 * as `DecimalField(decimal_places=2)`, so at most two decimals are meaningful.
 *
 * Accepted:
 * - `1500`, `1,5`, `1.5`, `12,75`: plain integers, or one separator followed by
 *   one or two decimals (comma or point, either works).
 * - `1.500.000`, `1.500,5`, `1,500,000`, `1,500.5`: thousands grouping, which is
 *   only unambiguous with two groups or with decimals after the other symbol.
 *
 * Rejected (returns null): anything else, including `1.500` on its own. It
 * reads as 1500 to someone writing pesos and as 1.5 to someone copying a scale,
 * and guessing wrong is off by a thousand, so the form asks instead.
 */
export function parseDecimalInput(raw: string | number | null | undefined): number | null {
  if (raw == null) return null
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  const s = raw.trim().replace(/\s+/g, '')
  if (!s) return null

  let normalized: string | null = null
  if (/^\d+$/.test(s)) normalized = s
  else if (/^\d+[.,]\d{1,2}$/.test(s)) normalized = s.replace(',', '.')
  else if (/^\d{1,3}(\.\d{3}){2,}$/.test(s) || /^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s))
    normalized = s.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(,\d{3}){2,}$/.test(s) || /^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(s))
    normalized = s.replace(/,/g, '')

  if (normalized === null) return null
  const n = Number(normalized)
  return Number.isFinite(n) ? n : null
}

/** Shown under a field whose text `parseDecimalInput` rejected. */
export const DECIMAL_INPUT_HINT =
  'Escribe un número con máximo 2 decimales, por ejemplo 1500 o 1,5.'

/**
 * The string the backend's DecimalField expects: point as separator, at most
 * two decimals. `toFixed` would pad `180` to `180.00`, which is the same value,
 * so the shorter form is kept for readability of the payload.
 */
export function toDecimalString(n: number): string {
  return String(Math.round(n * 100) / 100)
}

/** Largest value each DecimalField accepts (`max_digits` minus the 2 decimals). */
export const DECIMAL_LIMITS = {
  quantity: 99_999_999.999, // quantity: 3 decimals (see lib/quantity.ts)
  hours: 999.99, // hours_worked: max_digits=5
  money: 9_999_999_999.99, // cost, sale_price: max_digits=12
  area: 99_999_999.99, // area_hectares: max_digits=10
} as const

const COP = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 2,
})

/** Pesos with up to two decimals: a sale price per unit can carry cents. */
export function fmtCOP(n: number): string {
  return COP.format(n)
}
