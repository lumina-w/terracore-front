import type React from 'react'

/**
 * The line under a Panel KPI figure, for `KpiCard`'s `sub` and `subEmpty`. With no
 * records behind it, `empty` (and `subEmpty`, so the card dims it) instead of a
 * description that only makes sense once there are records; otherwise the description,
 * singular or plural by `count`. `records` is the module's own total when the figure is
 * a subset of it (critical supplies of all supplies): 0 critical out of 12 supplies is a
 * description, not "nothing registered".
 */
export function kpiSub(
  count: number,
  empty: string,
  one: React.ReactNode,
  many: React.ReactNode = one,
  records: number = count,
): { sub: React.ReactNode; subEmpty: boolean } {
  if (records === 0) return { sub: empty, subEmpty: true }
  return { sub: count === 1 ? one : many, subEmpty: false }
}
