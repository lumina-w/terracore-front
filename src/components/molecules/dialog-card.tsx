import React from 'react'
import { ModalLayer } from '@/components/molecules/modal-layer'
import { useEscapeToClose } from '@/hooks/useEscapeToClose'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'

const iconTone = {
  danger: 'bg-destructive-100 text-destructive-900',
  warning: 'bg-warning-100 text-warning-foreground',
  brand: 'bg-primary-50 text-primary',
  orange: 'bg-orange-100 text-orange-600',
}

type DialogCardProps = {
  icon: string
  tone?: keyof typeof iconTone
  title: React.ReactNode
  description?: React.ReactNode
  /** Extra content between the text and the footer. */
  children?: React.ReactNode
  /** Buttons. Two flex-1 buttons by default; `footerEnd` right-aligns them instead. */
  footer: React.ReactNode
  footerEnd?: boolean
  /** Click on the backdrop. Omit for dialogs that only close through their buttons. */
  onBackdropClick?: () => void
  portal?: boolean
  ariaLabel?: string
}

/** Centered notice / confirmation dialog: 400px, rounded-2xl, blurred backdrop. */
export function DialogCard({
  icon,
  tone = 'brand',
  title,
  description,
  children,
  footer,
  footerEnd,
  onBackdropClick,
  portal,
  ariaLabel,
}: DialogCardProps) {
  useEscapeToClose(onBackdropClick, Boolean(onBackdropClick))
  return (
    <ModalLayer
      portal={portal}
      className="z-[400] p-4"
      onBackdropClick={onBackdropClick}
      {...(ariaLabel ? { role: 'dialog', 'aria-modal': true, 'aria-label': ariaLabel } : {})}
    >
      <div
        className="flex w-full max-w-[400px] flex-col gap-3.5 rounded-2xl border border-border bg-card p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <span
          className={cn('flex size-12 items-center justify-center rounded-pill', iconTone[tone])}
        >
          <Icon name={icon} size={22} />
        </span>
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-[18px] font-bold text-foreground">{title}</h2>
          {description && (
            <p className="m-0 text-md leading-normal text-muted-foreground">{description}</p>
          )}
        </div>
        {children}
        <div className={cn('flex gap-2.5', footerEnd ? 'justify-end' : '[&>*]:flex-1')}>
          {footer}
        </div>
      </div>
    </ModalLayer>
  )
}
