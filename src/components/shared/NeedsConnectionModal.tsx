import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { DialogCard } from '@/components/molecules/dialog-card'

export const NEEDS_CONNECTION_TITLE = 'Necesitas conexión para pagar'
export const NEEDS_CONNECTION_TEXT =
  'Los pagos y medios de pago se procesan con Wompi y requieren internet. Tus demás datos siguen guardándose y se sincronizan al volver la conexión.'

/**
 * The one thing that cannot work offline: charging and tokenizing a card goes
 * through Wompi. Instead of a dead button, the action opens this notice.
 */
export function NeedsConnectionModal({
  onClose,
  title = NEEDS_CONNECTION_TITLE,
  description = NEEDS_CONNECTION_TEXT,
}: {
  onClose: () => void
  title?: string
  description?: string
}) {
  // In a portal: it opens from inside other dialogs (the card form), whose
  // animated container would otherwise become the box it is positioned in.
  return createPortal(
    <DialogCard
      icon="wifi-off"
      tone="orange"
      title={title}
      description={description}
      ariaLabel={title}
      onBackdropClick={onClose}
      footer={
        <Button
          variant="primary"
          iconLeft={<Icon name="check" size={16} />}
          onClick={onClose}
          className="cursor-pointer"
        >
          Entendido
        </Button>
      }
    />,
    document.body,
  )
}
