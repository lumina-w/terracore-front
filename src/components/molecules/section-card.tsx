import React from 'react'
import { Skeleton, SkeletonStatus, useInitialSkeleton } from '@/components/ui/skeleton'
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
   * `accent`: a card that stands out without a state (today's equity), in soft amber.
   */
  tone?: 'info' | 'warning' | 'accent'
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
  accent: {
    border: 'border-accent-100',
    header: 'bg-accent-100',
    title: 'text-accent-700',
    body: 'bg-accent-50',
  },
} as const

function SectionCardSkeleton({ className }: { className?: string }) {
  return (
    <SkeletonStatus
      label="Cargando módulo…"
      className={cn('flex min-h-64 flex-col rounded-xl border border-border bg-white', className)}
    >
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3 w-52" />
        </div>
        <Skeleton className="h-7 w-16 rounded-pill" />
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    </SkeletonStatus>
  )
}

export function SectionCard({
  title,
  subtitle,
  action,
  divided = true,
  tone,
  children,
  className,
}: SectionCardProps) {
  const initialSkeleton = useInitialSkeleton()
  if (initialSkeleton) return <SectionCardSkeleton className={className} />
  const look = tone ? TONE[tone] : null
  return (
    <section
      className={cn(
        // As tall as its content, never stretched by a taller neighbour; an empty
        // card keeps a minimum so its empty state still reads as a card.
        'flex h-fit min-h-64 flex-col rounded-xl border',
        look && 'body' in look ? look.body : 'bg-white',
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
