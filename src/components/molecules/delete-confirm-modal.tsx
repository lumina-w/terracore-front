import React from 'react'
import { ModalOverlay, ModalShell } from '@/components/molecules/modal-shell'
import { Notice } from '@/components/molecules/notice'
import { CancelButton, DeleteButton } from '@/components/ui/action-buttons'
import { Icon } from '@/components/ui/icon'

/**
 * The delete confirmation of every module: same header, question, blue guidance notice
 * (when deleting is the right tool and what to use instead) and footer. Each module only
 * passes its texts, plus any extra warning (`children`) such as what else goes with it.
 */
export type DeleteConfirmProps = {
  /** "Eliminar insumo". */
  title: string
  /** "¿Seguro que quieres eliminar <strong>X</strong> (ID) del inventario?" */
  question: React.ReactNode
  /** "Úsalo solo si lo cargaste por error: ... Si ..., usa «...»." */
  guidance?: React.ReactNode
  /** Why the last attempt failed. */
  error?: string | null
  busy?: boolean
  /** Label of the delete button when it names what goes ("Eliminar 3 insumos"). */
  confirmLabel?: string
  onCancel: () => void
  onConfirm: () => void
  children?: React.ReactNode
}

/** The modal with its own dimmed backdrop. */
export function DeleteConfirmModal(props: DeleteConfirmProps) {
  return (
    <ModalOverlay onClose={() => !props.busy && props.onCancel()}>
      <DeleteConfirmCard {...props} />
    </ModalOverlay>
  )
}

/** The card alone, for a page that already renders its modals inside one backdrop. */
export function DeleteConfirmCard({
  title,
  question,
  guidance,
  error,
  busy = false,
  confirmLabel,
  onCancel,
  onConfirm,
  children,
}: DeleteConfirmProps) {
  const close = () => {
    if (!busy) onCancel()
  }
  return (
    <ModalShell
      icon="trash-2"
      tone="danger"
      size="sm"
      title={title}
      subtitle="Esta acción no se puede deshacer."
      onClose={close}
      footer={
        <>
          <CancelButton disabled={busy} onClick={close} />
          <DeleteButton solid disabled={busy} loading={busy} onClick={onConfirm}>
            {confirmLabel}
          </DeleteButton>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="m-0 text-md leading-relaxed text-foreground">{question}</p>
        {guidance && (
          <Notice tone="info" icon={<Icon name="info" size={15} className="shrink-0" />}>
            {guidance}
          </Notice>
        )}
        {children}
        {error && (
          <Notice tone="error" icon={<Icon name="circle-alert" size={15} className="shrink-0" />}>
            No se pudo eliminar: {error}
          </Notice>
        )}
      </div>
    </ModalShell>
  )
}
