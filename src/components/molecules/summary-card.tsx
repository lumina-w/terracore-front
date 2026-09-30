import React from 'react'
import { cn } from '@/lib/utils'

type SummaryCardProps = {
  label: React.ReactNode
  icon: React.ReactNode
  /** Big figure. Omit when the body is a custom visual (e.g. a health bar). */
  value?: React.ReactNode
  /** accent is the amber module-alert card. */
  tone?: 'default' | 'accent'
  onClick?: () => void
  children?: React.ReactNode
  className?: string
}

export function SummaryCard({
  label,
  icon,
  value,
  tone = 'default',
  onClick,
  children,
  className,
}: SummaryCardProps) {
  const accent = tone === 'accent'
  const Root = onClick ? 'button' : 'div'
  return (
    <Root
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={cn(
        'flex flex-col gap-3.5 rounded-xl border px-5 py-[18px] text-left',
        accent ? 'bg-accent-50 border-accent-100' : 'bg-white border-border',
        onClick && 'cursor-pointer',
        onClick && (accent ? 'hover:border-accent-300' : 'hover:shadow-md'),
        className,
      )}
    >
      <span className="flex w-full items-center justify-between">
        <span
          className={cn(
            'text-sm font-medium',
            accent ? 'text-accent-800' : 'text-muted-foreground',
          )}
        >
          {label}
        </span>
        <span className={cn('flex', accent ? 'text-accent-700' : 'text-primary')}>{icon}</span>
      </span>
      {value !== undefined && (
        <span
          className={cn(
            'text-[30px] font-bold leading-none tracking-[-0.03em] tabular-nums',
            accent && 'text-accent-900',
          )}
        >
          {value}
        </span>
      )}
      {children}
    </Root>
  )
}
