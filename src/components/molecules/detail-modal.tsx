import React from 'react'
import { createPortal } from 'react-dom'
import { ModalCloseButton } from '@/components/molecules/modal-close'
import { Icon } from '@/components/ui/icon'
import { useEscapeToClose } from '@/hooks/useEscapeToClose'
import { cn } from '@/lib/utils'

/**
 * The info modal of a record (animal, crop, supply): the type chip, name and a meta line
 * on top, the module's content in the middle, and Cerrar first in the footer followed by
 * the module's actions, each taking an equal share of the row. Backdrop and Escape close it.
 */
export function DetailModal({
  icon,
  title,
  meta,
  badge,
  onClose,
  actions,
  children,
}: {
  /** The type chip, 48px (`AnimalTypeIcon`, `CropTypeIcon`, `SupplyTypeIcon`). */
  icon: React.ReactNode
  title: React.ReactNode
  /** Mono line under the title: "BOV-001 · Bovino Holstein". */
  meta?: React.ReactNode
  /** Status badge next to the meta line. */
  badge?: React.ReactNode
  onClose: () => void
  /** Buttons after Cerrar, in the order they appear. */
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  useEscapeToClose(onClose)
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-6 bg-primary-900/40"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        className="flex max-h-[calc(100dvh-32px)] w-full animate-tc-fade-up flex-col overflow-hidden rounded-2xl bg-white shadow-xl md:max-h-[calc(100vh-48px)] md:max-w-[520px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center gap-3.5 px-4 pt-3.5 md:items-start md:px-5 md:pt-5">
          {icon}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="m-0 truncate text-xl font-bold tracking-[-0.02em] text-foreground">
              {title}
            </h2>
            {(meta || badge) && (
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                {meta && (
                  <span className="truncate font-mono text-xs text-muted-foreground">{meta}</span>
                )}
                {badge}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4 md:gap-5 md:p-5">
          {children}
        </div>

        <div className="flex shrink-0 flex-wrap gap-2 border-t border-border px-4 pt-3 pb-7 md:flex-nowrap md:px-5 md:py-4 [&>button]:flex-1">
          <ModalCloseButton onClick={onClose} />
          {actions}
        </div>
      </aside>
    </div>,
    document.body,
  )
}

/** One fact of the record in the two-column grid of a `DetailModal`. */
export function InfoTile({
  icon,
  label,
  value,
  className,
}: {
  icon: string
  label: string
  value: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col gap-1.5 rounded-xl bg-background px-3.5 py-3', className)}>
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon name={icon} size={14} />
        {label}
      </span>
      <span className="text-md font-semibold text-foreground">{value}</span>
    </div>
  )
}

export function InfoGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-2 md:gap-2.5">{children}</div>
}

/** A titled block of a `DetailModal` ("Historial sanitario", "Notas"). */
export function DetailSection({
  title,
  children,
}: {
  title: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <span className="tc-eyebrow">{title}</span>
      {children}
    </div>
  )
}

/** The Notas block, with "Sin notas" when there is none. */
export function DetailNote({ note, title = 'Notas' }: { note?: string | null; title?: string }) {
  return (
    <DetailSection title={title}>
      <p className="m-0 rounded-xl bg-background px-3.5 py-3 text-sm leading-[1.55] text-foreground">
        {note ? (
          <span className="whitespace-pre-wrap">{note}</span>
        ) : (
          <span className="italic text-muted-foreground">Sin notas</span>
        )}
      </p>
    </DetailSection>
  )
}
