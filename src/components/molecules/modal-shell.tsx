import React from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { cn } from '@/lib/utils'
import { toneChip, type Tone } from './tones'

const MODAL_MAX_W = { sm: 'md:max-w-[460px]', md: 'md:max-w-[640px]', xl: 'md:max-w-5xl' }

/**
 * The look shared by every modal of the Animales page: 18px radius, shadow-xl,
 * header with icon chip, title, subtitle and close button, footer with the
 * actions. `fullScreen` turns it into a full-screen sheet on mobile (forms);
 * the confirmations stay a centered card.
 */
export function ModalShell({
  icon,
  tone = 'primary',
  title,
  subtitle,
  onClose,
  hideClose = false,
  footer,
  footerNote,
  size = 'md',
  fullScreen = false,
  children,
}: {
  icon: string
  tone?: Tone
  title: React.ReactNode
  subtitle?: React.ReactNode
  onClose: () => void
  /** Hides the top-right X when the footer already has a Cancelar. */
  hideClose?: boolean
  footer: React.ReactNode
  footerNote?: React.ReactNode
  size?: keyof typeof MODAL_MAX_W
  fullScreen?: boolean
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        'bg-card rounded-2xl shadow-xl w-full max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden animate-tc-fade-up',
        MODAL_MAX_W[size],
        fullScreen && 'max-md:h-full max-md:max-h-none max-md:max-w-none max-md:rounded-none',
      )}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-start gap-3.5 px-6 py-5 border-b border-border shrink-0 max-md:px-4">
        <span
          className={cn(
            'size-11 rounded-xl flex items-center justify-center shrink-0',
            toneChip[tone],
          )}
        >
          <Icon name={icon} size={20} />
        </span>
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <h2 className="m-0 text-lg font-bold tracking-tight text-foreground">{title}</h2>
          {subtitle && <p className="m-0 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {!hideClose && (
          <IconButton
            aria-label="Cerrar"
            onClick={onClose}
            className="max-md:size-11 max-md:rounded-xl"
          >
            <Icon name="x" size={16} />
          </IconButton>
        )}
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1 max-md:px-4">{children}</div>
      <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-border shrink-0 max-md:px-4 max-md:pb-6">
        {footerNote ? (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground max-md:hidden">
            {footerNote}
          </span>
        ) : (
          <span />
        )}
        <div className="flex gap-2 max-md:w-full max-md:[&>button]:flex-1">{footer}</div>
      </div>
    </div>
  )
}

/**
 * The dimmed, click-to-close layer a `ModalShell` sits on. Forms and the CSV
 * import drop their padding on mobile (`flush`) so the sheet reaches the edges
 * of the screen.
 */
export function ModalOverlay({
  flush = false,
  onClose,
  children,
}: {
  flush?: boolean
  onClose: () => void
  children: React.ReactNode
}) {
  return createPortal(
    <div
      className={cn(
        'fixed inset-0 z-50 flex items-center justify-center p-4 md:p-6 bg-primary-900/40',
        flush && 'max-md:p-0',
      )}
      onClick={onClose}
    >
      {children}
    </div>,
    document.body,
  )
}
