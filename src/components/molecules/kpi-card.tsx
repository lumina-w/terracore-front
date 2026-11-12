import React from 'react'
import { cn } from '@/lib/utils'
import { toneChip, type Tone } from './tones'

type KpiCardProps = {
  label: React.ReactNode
  value: React.ReactNode
  sub?: React.ReactNode
  icon: React.ReactNode
  /** danger and warning also tint the card itself. */
  tone?: Tone
  onClick?: () => void
  /** Extra content at the bottom of the card, such as a dropdown. Ignored when the card is a button. */
  footer?: React.ReactNode
  /**
   * Link in the top right corner (a TextAction). With it the icon moves to the
   * bottom right and the card itself is not a button: a link inside a button
   * is not valid markup and a screen reader announces both.
   */
  action?: React.ReactNode
  className?: string
}

const shell: Partial<Record<Tone, string>> = {
  danger: 'bg-destructive-100 border-destructive-300',
  warning: 'bg-warning-100 border-warning-300',
}
const valueColor: Partial<Record<Tone, string>> = {
  danger: 'text-destructive-900',
  warning: 'text-warning-foreground',
}
const subColor: Partial<Record<Tone, string>> = {
  success: 'text-success-foreground',
  danger: 'text-destructive-900',
  warning: 'text-warning-foreground',
}

export function KpiCard({
  label,
  value,
  sub,
  icon,
  tone = 'primary',
  onClick,
  footer,
  action,
  className,
}: KpiCardProps) {
  const tinted = tone === 'danger' || tone === 'warning'
  const clickable = Boolean(onClick) && !action
  const Root = clickable ? 'button' : 'div'
  const iconChip = (
    <span
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-lg',
        tinted ? 'bg-white' : '',
        tinted ? (valueColor[tone] ?? '') : toneChip[tone],
      )}
    >
      {icon}
    </span>
  )
  const figures = (
    <span className="flex min-w-0 flex-col gap-1">
      <span className={cn('tc-kpi', valueColor[tone] ?? 'text-foreground')}>{value}</span>
      {sub && (
        <span className={cn('text-xs font-medium', subColor[tone] ?? 'text-muted-foreground')}>
          {sub}
        </span>
      )}
    </span>
  )
  if (action) {
    return (
      <div
        className={cn(
          'flex flex-col gap-5 rounded-xl border p-5 text-left',
          tinted ? shell[tone] : 'bg-white border-border',
          className,
        )}
      >
        <span className="flex w-full flex-wrap items-start justify-between gap-x-2 gap-y-1">
          <span className="text-sm font-medium text-muted-foreground">{label}</span>
          {action}
        </span>
        <span className="mt-auto flex w-full items-end justify-between gap-2">
          {figures}
          {iconChip}
        </span>
        {footer}
      </div>
    )
  }
  return (
    <Root
      {...(clickable ? { type: 'button' as const, onClick } : {})}
      className={cn(
        'flex flex-col gap-5 rounded-xl border p-5 text-left transition-shadow duration-150',
        tinted ? shell[tone] : 'bg-white border-border',
        clickable && 'cursor-pointer hover:shadow-md',
        className,
      )}
    >
      <span className="flex w-full items-center justify-between">
        <span className="text-sm font-medium text-muted-foreground">{label}</span>
        {iconChip}
      </span>
      {figures}
      {!clickable && footer}
    </Root>
  )
}
