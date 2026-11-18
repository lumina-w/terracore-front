import React from 'react'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'

type NoticeProps = {
  tone?: 'info' | 'success' | 'warning' | 'error' | 'brand'
  icon?: React.ReactNode
  /** Bold first line; `children` then reads as its detail. */
  title?: React.ReactNode
  children?: React.ReactNode
  /** Makes the whole notice a button that leads somewhere, with a chevron on the right. */
  onClick?: () => void
  /** `alert` for something the user must notice now (read out as soon as it appears). */
  role?: 'alert' | 'status'
  className?: string
}

const toneClass = {
  brand: 'bg-primary-50 border-primary-100 text-primary',
  info: 'bg-info-100 border-info-300 text-info-foreground',
  success: 'bg-success-100 border-success-300 text-success-foreground',
  warning: 'bg-warning-100 border-warning-300 text-warning-foreground',
  error: 'bg-destructive-100 border-destructive-300 text-destructive-900',
}

/** The icon of each tone, used when the notice does not bring its own. */
const toneIcon = {
  brand: 'info',
  info: 'info',
  success: 'circle-check',
  warning: 'circle-alert',
  error: 'circle-alert',
}

export function Notice({
  tone = 'brand',
  icon: iconProp,
  title,
  children,
  onClick,
  role,
  className,
}: NoticeProps) {
  const icon = iconProp ?? <Icon name={toneIcon[tone]} size={16} className="shrink-0" />
  const Root = onClick ? 'button' : 'div'
  return (
    <Root
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      role={role}
      className={cn(
        'flex items-center gap-2.5 rounded-lg border px-3.5 py-3 text-left text-sm',
        toneClass[tone],
        onClick &&
          'w-full cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
        className,
      )}
    >
      {icon &&
        (title ? (
          <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-white">
            {icon}
          </span>
        ) : (
          icon
        ))}
      {title ? (
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-md font-semibold">{title}</span>
          {children && <span className="text-xs">{children}</span>}
        </span>
      ) : (
        <span className={cn(onClick && 'flex-1')}>{children}</span>
      )}
      {onClick && <Icon name="chevron-right" size={16} className="shrink-0" />}
    </Root>
  )
}
