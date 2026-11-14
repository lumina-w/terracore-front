import React from 'react'
import { cn } from '@/lib/utils'

type PageHeaderProps = {
  title: React.ReactNode
  subtitle?: React.ReactNode
  /** Small line above the title, e.g. the current date with an icon. */
  eyebrow?: React.ReactNode
  actions?: React.ReactNode
  className?: string
  /** Overrides the subtitle's default reading width, e.g. `max-w-none` to span the row. */
  subtitleClassName?: string
}

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  actions,
  className,
  subtitleClassName,
}: PageHeaderProps) {
  return (
    // `data-fs-keep`: the header stays visible when a module list is on full screen.
    <div
      data-fs-keep="header"
      className={cn('flex flex-wrap items-end justify-between gap-4', className)}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {eyebrow && (
          <span className="flex items-center gap-1.5 text-sm text-muted-foreground">{eyebrow}</span>
        )}
        <h1 className="tc-page-title max-md:tc-page-title-mobile m-0">{title}</h1>
        {subtitle && (
          <p className={cn('m-0 max-w-3xl text-md text-muted-foreground', subtitleClassName)}>
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}
