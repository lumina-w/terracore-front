/**
 * Sanitizes what the user is typing into a quantity/cost field, one keystroke
 * at a time, so the draft can never hold anything the backend's
 * `DecimalField(decimal_places=2)` would reject: digits, one decimal
 * separator (comma or point, always normalized to a point) and at most two
 * digits after it. A trailing separator with no decimals yet (`"12."`) is
 * kept so the user can keep typing.
 */
export function sanitizeDecimalTyping(raw: string): string {
  let intPart = ''
  let fracPart = ''
  let sepSeen = false
  for (const ch of raw) {
    if (ch >= '0' && ch <= '9') {
      if (sepSeen) {
        if (fracPart.length < 2) fracPart += ch
      } else {
        intPart += ch
      }
    } else if ((ch === '.' || ch === ',') && !sepSeen) {
      sepSeen = true
    }
  }
  if (!sepSeen) return intPart
  if (!intPart && !fracPart) return ''
  return `${intPart}.${fracPart}`
}
