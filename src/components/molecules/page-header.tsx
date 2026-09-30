import React from 'react'
import { cn } from '@/lib/utils'

type PageHeaderProps = {
  title: React.ReactNode
  subtitle?: React.ReactNode
  /** Small line above the title, e.g. the current date with an icon. */
  eyebrow?: React.ReactNode
  actions?: React.ReactNode
  className?: string
}

export function PageHeader({ title, subtitle, eyebrow, actions, className }: PageHeaderProps) {
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="flex flex-col gap-1.5">
        {eyebrow && (
          <span className="flex items-center gap-1.5 text-sm text-muted-foreground">{eyebrow}</span>
        )}
        <h1 className="tc-page-title max-md:tc-page-title-mobile m-0">{title}</h1>
        {subtitle && <p className="m-0 text-md text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}
