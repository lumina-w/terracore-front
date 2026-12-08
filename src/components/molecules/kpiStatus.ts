import type { Tone } from '@/components/molecules/tones'

/**
 * How a KPI card reads its state, so every module colours the same situation the same
 * way. Red, yellow and green say how the figure stands; blue is informative; white
 * (`neutral`) is a zero, nothing to act on.
 *
 * - `sign`: a balance or a change. Negative red, positive green, 0 white.
 * - `alert`: things that need attention now (critical stock, expired boosters, tools
 *   in bad shape). 0 white, 1 or more red.
 * - `warn`: things to watch (low stock, doses due in 5 days, tools in fair shape).
 *   0 white, 1 or more yellow.
 * - `good`: things that are fine (income, tools in good shape). 0 white, more green.
 * - `compare`: a figure against its reference (this month against the previous one).
 *   Above green, below red, equal white.
 * - `pending`: changes waiting to sync or to be approved. 0 white, 1 or more violet.
 * - `info`: a reference or a count that only informs (previous month, daily average,
 *   upcoming doses, recent activity, facilities, users). Always blue.
 */
export type KpiStatus =
  | { kind: 'sign'; value: number | null | undefined }
  | { kind: 'alert' | 'warn' | 'good' | 'pending'; count: number | null | undefined }
  | { kind: 'compare'; value: number | null | undefined; reference: number | null | undefined }
  | { kind: 'info'; count?: number | null }

const has = (n: number | null | undefined): n is number => n != null && Number.isFinite(n)

/** The tone of a state. A figure that is not known yet reads as white. */
export function kpiStatusTone(status: KpiStatus): Tone {
  switch (status.kind) {
    case 'info':
      if ('count' in status && status.count !== undefined) {
        return !has(status.count) || status.count <= 0 ? 'neutral' : 'info'
      }
      return 'info'
    case 'sign':
      if (!has(status.value) || status.value === 0) return 'neutral'
      return status.value > 0 ? 'success' : 'danger'
    case 'compare':
      if (!has(status.value) || !has(status.reference) || status.value === status.reference)
        return 'neutral'
      return status.value > status.reference ? 'success' : 'danger'
    default: {
      if (!has(status.count) || status.count <= 0) return 'neutral'
      if (status.kind === 'alert') return 'danger'
      if (status.kind === 'warn') return 'warning'
      return status.kind === 'pending' ? 'pending' : 'success'
    }
  }
}
