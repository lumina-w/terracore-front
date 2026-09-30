import React from 'react'
import { cn } from '@/lib/utils'

type SectionCardProps = {
  title?: React.ReactNode
  subtitle?: React.ReactNode
  /** Right side of the header: a TextAction, a Badge... */
  action?: React.ReactNode
  /** Divider under the header (list cards); off for chart cards. */
  divided?: boolean
  children?: React.ReactNode
  className?: string
}

export function SectionCard({
  title,
  subtitle,
  action,
  divided = true,
  children,
  className,
}: SectionCardProps) {
  return (
    <section className={cn('flex flex-col rounded-xl border border-border bg-white', className)}>
      {(title || action) && (
        <div
          className={cn(
            'flex items-center justify-between gap-2 px-5',
            divided ? 'border-b border-border py-4' : 'py-[18px]',
          )}
        >
          <div className="flex flex-col gap-0.5">
            {title && <h3 className="m-0 text-base font-semibold">{title}</h3>}
            {subtitle && <span className="text-xs text-muted-foreground">{subtitle}</span>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}
