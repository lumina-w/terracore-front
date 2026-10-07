/**
 * Quantities of supplies and products (stock, batch output, amounts used or
 * bought, losses) carry up to three decimals: 0.5 kg, 1.25 L, 0.125 g. Money and
 * hours keep their own two-decimal rules.
 *
 * Float sums drift (0.1 + 0.2), so every quantity that is added or subtracted
 * goes through `roundQty` and every quantity shown goes through `fmtQty`.
 */
export const QTY_DECIMALS = 3

/** Largest quantity the backend's DecimalField takes. */
export const QTY_MAX = 99_999_999.999

export const QTY_INPUT_HINT = 'Escribe un número con máximo 3 decimales, por ejemplo 1500 o 0,5.'

export const roundQty = (n: number): number => Math.round((n + Number.EPSILON) * 1000) / 1000

/** a + b without float drift. */
export const addQty = (a: number, b: number): number => roundQty(a + b)

const QTY_FORMAT = new Intl.NumberFormat('es-CO', { maximumFractionDigits: QTY_DECIMALS })

/** Up to 3 decimals, no trailing zeros, es-CO separators: 1,25 / 0,5 / 1.500. */
export function fmtQty(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return QTY_FORMAT.format(roundQty(n))
}

/** The string sent to the API: a point, at most 3 decimals, no padding. */
export function toQtyString(n: number): string {
  return String(roundQty(n))
}

/**
 * A value held by a `NumberInput` (`"1500"`, `"1.125"`, `"1."`): the clean
 * string it hands over, point as decimal separator. Null when empty or not a
 * number with at most 3 decimals.
 */
export function quantityFromClean(raw: string | number | null | undefined): number | null {
  if (raw == null) return null
  if (typeof raw === 'number') return Number.isFinite(raw) ? roundQty(raw) : null
  const s = raw.trim()
  if (!/^\d+(\.\d{0,3})?$/.test(s)) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/**
 * Text written by hand in a CSV or Excel cell: `1500`, `0,5`, `1.25`, `0,125`,
 * `1.500.000`, `1.500,25`, `1,500.25`. The comma is a decimal separator (up to
 * 3 digits); a point is one only with 1 or 2 digits after it, or `0.xxx`, since
 * `1.500` is fifteen hundred to someone writing es-CO and guessing wrong is off
 * by a thousand. Anything else is null.
 */
export function parseQuantityText(raw: string | number | null | undefined): number | null {
  if (raw == null) return null
  if (typeof raw === 'number') return Number.isFinite(raw) ? roundQty(raw) : null
  const s = raw.trim().replace(/\s+/g, '')
  if (!s) return null

  let normalized: string | null = null
  if (/^\d+$/.test(s)) normalized = s
  else if (/^\d+,\d{1,3}$/.test(s)) normalized = s.replace(',', '.')
  else if (/^\d+\.\d{1,2}$/.test(s) || /^0\.\d{3}$/.test(s)) normalized = s
  else if (/^\d{1,3}(\.\d{3}){2,}$/.test(s) || /^\d{1,3}(\.\d{3})+,\d{1,3}$/.test(s))
    normalized = s.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(,\d{3}){2,}$/.test(s) || /^\d{1,3}(,\d{3})+\.\d{1,3}$/.test(s))
    normalized = s.replace(/,/g, '')

  if (normalized === null) return null
  const n = Number(normalized)
  return Number.isFinite(n) ? n : null
}
