import { MONTHS_ES } from '@/components/dashboard/productionUnits'

/**
 * "20 Nov" for a `YYYY-MM-DD` date. Read from the string: `new Date('YYYY-MM-DD')`
 * is UTC midnight, which is the day before in Bogotá.
 */
export function formatDateES(iso: string): string {
  const [, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  return m && d ? `${d} ${MONTHS_ES[m - 1]}` : '-'
}
