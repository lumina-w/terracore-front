import React from 'react'
import { cn } from '@/lib/utils'

type SectionCardProps = {
  title?: React.ReactNode
  subtitle?: React.ReactNode
  /** Right side of the header: a TextAction, a Badge... */
  action?: React.ReactNode
  /** Divider under the header (list cards); off for chart cards. */
  divided?: boolean
  /**
   * `info`: a card that only informs (recent activity, upcoming boosters), in blue.
   * `warning`: a card with something to watch (supplies near their minimum), in yellow.
   */
  tone?: 'info' | 'warning'
  children?: React.ReactNode
  className?: string
}

const TONE = {
  info: { border: 'border-info-300', header: 'bg-info-100', title: 'text-info-foreground' },
  warning: {
    border: 'border-warning-300',
    header: 'bg-warning-100',
    title: 'text-warning-foreground',
  },
} as const

export function SectionCard({
  title,
  subtitle,
  action,
  divided = true,
  tone,
  children,
  className,
}: SectionCardProps) {
  const look = tone ? TONE[tone] : null
  return (
    <section
      className={cn(
        // As tall as its content, never stretched by a taller neighbour; an empty
        // card keeps a minimum so its empty state still reads as a card.
        'flex h-fit min-h-64 flex-col rounded-xl border bg-white',
        look ? look.border : 'border-border',
        className,
      )}
    >
      {(title || action) && (
        <div
          className={cn(
            'flex items-center justify-between gap-2 px-5',
            divided ? 'border-b py-4' : 'py-[18px]',
            look ? cn('rounded-t-xl', look.border, look.header) : 'border-border',
          )}
        >
          <div className="flex flex-col gap-0.5">
            {title && <h3 className={cn('m-0 text-base font-semibold', look?.title)}>{title}</h3>}
            {subtitle && <span className="text-xs text-muted-foreground">{subtitle}</span>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}
