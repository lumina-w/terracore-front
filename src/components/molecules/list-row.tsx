import React from 'react'
import { cn } from '@/lib/utils'
import { toneChip, type Tone } from '@/components/molecules/tones'

type ListRowProps = {
  /** Leading visual: an Avatar or an icon. Wrapped in a 32 px chip when `icon` is used. */
  leading?: React.ReactNode
  icon?: React.ReactNode
  iconTone?: Tone
  title: React.ReactNode
  meta?: React.ReactNode
  /** Right side: a Badge, a figure... */
  trailing?: React.ReactNode
  onClick?: () => void
  className?: string
  'data-testid'?: string
}

export function ListRow({
  leading,
  icon,
  iconTone = 'accent',
  title,
  meta,
  trailing,
  onClick,
  className,
  'data-testid': testId,
}: ListRowProps) {
  const Root = onClick ? 'button' : 'div'
  return (
    <Root
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      data-testid={testId}
      className={cn(
        'flex w-full items-center gap-3 border-b border-muted bg-white px-5 py-3 text-left',
        onClick && 'cursor-pointer hover:bg-background',
        className,
      )}
    >
      {leading ??
        (icon && (
          <span
            className={cn(
              'flex size-8 shrink-0 items-center justify-center rounded-[9px]',
              toneChip[iconTone],
            )}
          >
            {icon}
          </span>
        ))}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold text-foreground">{title}</span>
        {meta && <span className="text-xs text-muted-foreground">{meta}</span>}
      </span>
      {trailing}
    </Root>
  )
}
