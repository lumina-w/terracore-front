import { PRODUCT_TYPE_LABELS } from '@/features/produccion/produccionService'
import type { BackendBatch } from '@/features/produccion/types'
import { todayInBogota } from '@/lib/dates'

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** Product type keys come from production, so their labels do too. */
export function productLabel(key: string): string {
  // Animal sales appear under this key in the revenue of a ranged statement.
  if (key.toLowerCase() === 'animales') return 'Venta de animales'
  return PRODUCT_TYPE_LABELS[key.toLowerCase() as BackendBatch['product_type']] ?? key
}

export function fmtMoney(n: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(n)
}

/** The amounts of every Finanzas donut, centre and legend: "$17.5M", "$850K", "$950". */
export function fmtMoneyCompact(n: number): string {
  const sign = n < 0 ? '-' : ''
  const v = Math.abs(n)
  const short = (x: number, unit: string) =>
    `${sign}$${x.toLocaleString('en-US', { maximumFractionDigits: 1 })}${unit}`
  if (v >= 1_000_000) return short(v / 1_000_000, 'M')
  if (v >= 1000) return short(v / 1000, 'K')
  return short(Math.round(v), '')
}

/** An amount short enough for a chart axis or the middle of a donut: "$ 39,9 M", "$ 850 mil". */
export function fmtMoneyShort(n: number): string {
  const sign = n < 0 ? '-' : ''
  const v = Math.abs(n)
  if (v >= 1_000_000)
    return `${sign}$ ${(v / 1_000_000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`
  if (v >= 1000) return `${sign}$ ${Math.round(v / 1000).toLocaleString('es-CO')} mil`
  return `${sign}$ ${v.toLocaleString('es-CO')}`
}

export function fmtNumber(n: number): string {
  return new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 }).format(n)
}

export function fmtPct(n: number | null): string {
  if (n === null) return '-'
  return `${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 }).format(n)}%`
}

export function fmtDate(iso: string): string {
  if (!iso) return '-'
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

/** "1 jul 2026 – 31 jul 2026", the label of a statement period. */
export function fmtPeriod(start: string, end: string): string {
  return `${fmtDate(start)} – ${fmtDate(end)}`
}

/** Today in Colombia, the day the backend compares dates against. */
export function todayISO(): string {
  return todayInBogota()
}
