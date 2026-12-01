import React from 'react'
import { ModalLayer } from '@/components/molecules/modal-layer'
import { ModalCloseButton } from '@/components/molecules/modal-close'
import { DeleteButton } from '@/components/ui/action-buttons'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { MoreActionsMenu, type MoreAction } from '@/components/molecules/more-actions-menu'
import { useEscapeToClose } from '@/hooks/useEscapeToClose'
import { cn } from '@/lib/utils'

/**
 * The footer of every info modal, always in this order: Cerrar, Editar, Eliminar and the
 * primary action last. The primary action is Editar when the module has no action of its
 * own (Cerrar, Eliminar, Editar); its single action when it has one (Editar turns outline
 * and stays second); and a "Más acciones" menu only with two or more. A destructive action
 * keeps its icon and goes red ("Dar de baja" is not destructive: it stays green). Each
 * button takes an equal share of the row.
 */
export function DetailFooter({
  onClose,
  onEdit,
  onDelete,
  moreActions = [],
}: {
  onClose: () => void
  onEdit?: () => void
  onDelete?: () => void
  moreActions?: MoreAction[]
}) {
  const hasMore = moreActions.length > 0
  const single = moreActions.length === 1 ? moreActions[0] : null
  const edit = (variant: 'outline' | 'primary') =>
    onEdit && (
      <Button variant={variant} iconLeft={<Icon name="pencil" size={16} />} onClick={onEdit}>
        Editar
      </Button>
    )
  return (
    <div className="flex shrink-0 flex-wrap gap-2 border-t border-border px-4 pt-3 pb-7 md:flex-nowrap md:px-5 md:py-4 [&>button]:flex-1">
      <ModalCloseButton onClick={onClose} />
      {hasMore && edit('outline')}
      {onDelete && <DeleteButton onClick={onDelete}>Eliminar</DeleteButton>}
      {single ? (
        <Button
          variant={single.variant ?? (single.danger ? 'danger-solid' : 'primary')}
          iconLeft={<Icon name={single.icon} size={16} />}
          onClick={single.onClick}
        >
          {single.label}
        </Button>
      ) : hasMore ? (
        <MoreActionsMenu actions={moreActions} />
      ) : (
        edit('primary')
      )}
    </div>
  )
}

/**
 * The info modal of a record (animal, crop, supply, batch, facility, location): the type
 * chip, name and a meta line on top, strictly read-only info in the middle (no editable
 * fields; editing is only via `onEdit` opening the record's edit modal) and `DetailFooter`
 * at the bottom. Backdrop and Escape close it.
 */
export function DetailModal({
  icon,
  title,
  meta,
  badge,
  onClose,
  onEdit,
  onDelete,
  moreActions,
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
  /** Shows Editar, which opens the edit form. */
  onEdit?: () => void
  /** Shows Eliminar. */
  onDelete?: () => void
  /** The module's other actions, under the primary "Más acciones" menu. */
  moreActions?: MoreAction[]
  children: React.ReactNode
}) {
  useEscapeToClose(onClose)
  return (
    <ModalLayer portal className="z-50 p-4 md:p-6 bg-primary-900/40" onBackdropClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        className="flex max-h-[calc(100dvh-32px)] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-xl md:max-h-[calc(100vh-48px)] md:max-w-[620px]"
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

        <DetailFooter
          onClose={onClose}
          onEdit={onEdit}
          onDelete={onDelete}
          moreActions={moreActions}
        />
      </aside>
    </ModalLayer>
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
