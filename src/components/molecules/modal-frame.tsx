import { X } from 'lucide-react'
import React from 'react'
import { createPortal } from 'react-dom'
import { IconButton } from '@/components/ui/icon-button'
import { cn } from '@/lib/utils'
import { toneChip, type Tone } from './tones'

type ModalFrameProps = {
  /** Icon shown in the 36 px chip next to the title. */
  icon?: React.ReactNode
  iconTone?: Tone
  title: React.ReactNode
  subtitle?: React.ReactNode
  /** Backdrop click and the close button. Omit both by passing `dismissible={false}`. */
  onClose: () => void
  dismissible?: boolean
  /** Hides the top-right X when the footer already has a Cancelar. */
  hideClose?: boolean
  /** Buttons row: secondary Cancel + primary action. */
  footer?: React.ReactNode
  /** `form` is a full-screen sheet on mobile, `dialog` stays a centered card. */
  mobile?: 'form' | 'dialog'
  size?: 'sm' | 'md'
  className?: string
  children: React.ReactNode
}

/**
 * Shared modal look: 18 px radius, shadow-xl, header with icon chip, title,
 * subtitle and a close button, footer for the actions.
 */
export function ModalFrame({
  icon,
  iconTone = 'primary',
  title,
  subtitle,
  onClose,
  dismissible = true,
  hideClose = false,
  footer,
  mobile = 'form',
  size = 'md',
  className,
  children,
}: ModalFrameProps) {
  const titleId = React.useId()
  const isForm = mobile === 'form'

  return createPortal(
    <div
      className={cn(
        'fixed inset-0 z-50 flex justify-center bg-primary-900/40',
        isForm ? 'items-stretch md:items-center md:p-6' : 'items-center p-4 md:p-6',
      )}
      onClick={dismissible ? onClose : undefined}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          'flex w-full flex-col overflow-hidden bg-white shadow-xl',
          isForm
            ? 'max-md:h-full md:max-h-[calc(100vh-48px)] md:rounded-2xl'
            : 'max-h-[calc(100vh-32px)] rounded-2xl',
          size === 'sm' ? 'md:max-w-[440px]' : 'md:max-w-[520px]',
          className,
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start gap-3.5 px-6 pt-[22px] pb-1.5">
          {icon && (
            <span
              className={cn(
                'flex size-11 shrink-0 items-center justify-center rounded-xl',
                toneChip[iconTone],
              )}
            >
              {icon}
            </span>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2 id={titleId} className="m-0 text-[18px] font-bold tracking-tight text-foreground">
              {title}
            </h2>
            {subtitle && <p className="m-0 text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          {dismissible && !hideClose && (
            <IconButton variant="ghost" size="sm" aria-label="Cerrar ventana" onClick={onClose}>
              <X size={16} strokeWidth={1.75} aria-hidden />
            </IconButton>
          )}
        </div>
        <div
          className={cn('flex-1 overflow-y-auto px-6 py-[18px]', isForm && 'max-md:bg-background')}
        >
          {children}
        </div>
        {footer && (
          <div className="flex shrink-0 justify-end gap-2.5 border-t border-border bg-white px-6 py-4 max-md:[&>button]:flex-1">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
