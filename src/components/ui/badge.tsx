import { cva, type VariantProps } from 'class-variance-authority'
import React from 'react'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-pill border py-[3px] pl-2 pr-2.5 text-xs font-semibold whitespace-nowrap',
  {
    variants: {
      tone: {
        success: 'bg-success-100 border-success-300 text-success-foreground',
        warning: 'bg-warning-100 border-warning-300 text-warning-foreground',
        error: 'bg-destructive-100 border-destructive-300 text-destructive-900',
        info: 'bg-info-100 border-info-300 text-info-foreground',
        pending: 'bg-pending-100 border-pending-300 text-pending-foreground',
        neutral: 'bg-muted border-border text-muted-foreground',
        brand: 'bg-primary-50 border-primary-100 text-primary',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
)

const dotColor: Record<NonNullable<VariantProps<typeof badgeVariants>['tone']>, string> = {
  success: 'bg-success',
  warning: 'bg-warning-dot',
  error: 'bg-destructive',
  info: 'bg-info',
  pending: 'bg-pending',
  neutral: 'bg-border-strong',
  brand: 'bg-primary',
}

export type BadgeProps = {
  dot?: boolean
  /**
   * The colour classes of a category (a crop or animal type, a production branch), for a
   * chip that carries the colour of its type instead of a status tone. The dot takes the
   * text colour.
   */
  tint?: string
  children: React.ReactNode
  className?: string
} & VariantProps<typeof badgeVariants>

export function Badge({ tone = 'neutral', dot = true, tint, children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        badgeVariants({ tone }),
        tint && ['border-transparent', tint],
        !dot && 'pl-2.5',
        className,
      )}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={cn('size-1.5 rounded-pill', tint ? 'bg-current' : dotColor[tone ?? 'neutral'])}
        />
      )}
      {children}
    </span>
  )
}
