import type { ReactNode } from 'react'

/**
 * Orders a list of items (e.g. table columns or import specs) according to a
 * canonical sequence of field keys. Items whose key is not in `order` are
 * preserved at the end in their original relative order.
 */
export function orderByFieldKeys<T>(
  items: readonly T[],
  order: readonly string[],
  getKey: (item: T) => string,
): T[] {
  const rank = new Map(order.map((k, i) => [k, i]))
  const fallback = order.length
  return items
    .map((item, idx) => ({ item, idx, pos: rank.get(getKey(item)) ?? fallback }))
    .sort((a, b) => (a.pos !== b.pos ? a.pos - b.pos : a.idx - b.idx))
    .map((entry) => entry.item)
}

/**
 * Derives the ordered list of CSV column headers from a module's canonical
 * table field order. Keys without a CSV counterpart (e.g. computed columns or
 * `acciones`) are omitted; keys that expand to multiple CSV columns (e.g.
 * `cantidad` -> `['Cantidad', 'Unidad']`) expand in place. Extra CSV-only
 * columns (such as closing-cycle columns) are appended at the end.
 */
export function deriveCsvOrder<K extends string>(
  order: readonly K[],
  csvByKey: Partial<Record<K, string | readonly string[]>>,
  extraCols: readonly string[] = [],
): string[] {
  const cols: string[] = []
  for (const key of order) {
    const mapped = csvByKey[key]
    if (!mapped) continue
    if (typeof mapped === 'string') {
      cols.push(mapped)
    } else {
      cols.push(...mapped)
    }
  }
  for (const col of extraCols) {
    if (!cols.includes(col)) cols.push(col)
  }
  return cols
}

const LOCATION_KEYS: readonly string[] = ['ubicacion', 'location']

/**
 * Orders form field nodes according to the module's canonical table field
 * order, skipping keys that are absent or falsy (computed/table-only columns
 * or conditional fields). Any extra keys in `fields` not present in `order`
 * are appended at the end so nothing is silently dropped.
 *
 * In forms, `sede` always precedes `ubicacion` / `location` because location
 * options depend on the selected facility, without altering table or CSV order.
 */
export function orderFormFields<K extends string>(
  order: readonly K[],
  fields: Partial<Record<K, ReactNode>>,
): ReactNode[] {
  const effectiveOrder = [...order]
  const sedeIdx = effectiveOrder.indexOf('sede' as K)
  const locIdx = effectiveOrder.findIndex((k) => LOCATION_KEYS.includes(k))
  if (sedeIdx !== -1 && locIdx !== -1 && sedeIdx > locIdx) {
    const [sedeKey] = effectiveOrder.splice(sedeIdx, 1)
    effectiveOrder.splice(locIdx, 0, sedeKey)
  }

  const out: ReactNode[] = []
  const seen = new Set<string>()
  for (const key of effectiveOrder) {
    seen.add(key)
    const node = fields[key]
    if (node) out.push(node)
  }
  for (const [key, node] of Object.entries(fields) as [string, ReactNode][]) {
    if (!seen.has(key) && node) out.push(node)
  }
  return out
}
