/**
 * How much the month result moved against the last one, in percent, like the
 * variation of Producción. Over the size of the last result, so a loss that
 * shrinks reads as a gain. Null without both results or with a last one of 0.
 */
export function resultVariation(now: number | null, prev: number | null): number | null {
  if (now == null || prev == null || prev === 0) return null
  return ((now - prev) / Math.abs(prev)) * 100
}

/** "+12%", "-8%", "0%" or "-" when there is nothing to compare. */
export function fmtVariation(pct: number | null): string {
  if (pct == null) return '0%'
  const r = Math.round(pct)
  return `${r > 0 ? '+' : ''}${r}%`
}
