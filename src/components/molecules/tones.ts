export type Tone =
  'primary' | 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'pending' | 'neutral'

/** Icon-chip colours per tone (background + foreground). */
export const toneChip: Record<Tone, string> = {
  primary: 'bg-primary-50 text-primary',
  accent: 'bg-accent-50 text-accent-700',
  success: 'bg-success-100 text-success-foreground',
  warning: 'bg-warning-100 text-warning-foreground',
  danger: 'bg-destructive-100 text-destructive-900',
  info: 'bg-info-100 text-info-foreground',
  pending: 'bg-pending-100 text-pending-foreground',
  neutral: 'bg-muted text-primary',
}
