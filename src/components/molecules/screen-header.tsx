import React from 'react'
import { cn } from '@/lib/utils'

/**
 * The title block of a screen or a step: an optional icon tile, the title, a subtitle and
 * optional extra text. One size everywhere, so every sign-in step reads the same.
 */
export function ScreenHeader({
  icon,
  badge,
  title,
  subtitle,
  children,
  align = 'start',
  as: Heading = 'h2',
  className,
}: {
  icon?: React.ReactNode
  /** A Badge over the title ("Primer ingreso"). */
  badge?: React.ReactNode
  title: React.ReactNode
  subtitle?: React.ReactNode
  /** More paragraphs under the subtitle. */
  children?: React.ReactNode
  align?: 'start' | 'center'
  as?: 'h1' | 'h2'
  className?: string
}) {
  return (
    <div
      className={cn(
        'mb-5 flex flex-col gap-1.5',
        align === 'center' && 'items-center text-center',
        className,
      )}
    >
      {icon && (
        <span className="mb-2.5 flex size-12 items-center justify-center rounded-xl bg-primary-50 text-primary">
          {icon}
        </span>
      )}
      {badge && <span className="mb-1">{badge}</span>}
      <Heading className="text-2xl font-bold leading-tight tracking-[-0.02em] text-foreground max-md:text-[22px]">
        {title}
      </Heading>
      {subtitle && <p className="text-md text-pretty text-muted-foreground">{subtitle}</p>}
      {children && (
        <div className="mt-1.5 flex max-w-[380px] flex-col gap-2 text-sm text-muted-foreground">
          {children}
        </div>
      )}
    </div>
  )
}

/** A value to stand out inside a header's text (an email, a document number). */
export function Emphasis({ children }: { children: React.ReactNode }) {
  return <span className="font-semibold text-foreground">{children}</span>
}
