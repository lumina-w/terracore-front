import { useConnectionGuard } from '@/hooks/useConnectionGuard'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { DialogCard } from '@/components/molecules/dialog-card'
import { removePaymentMethod } from '@/features/billing/billingService'
import { useToast } from '@/hooks/useToast'

interface Props {
  /** Closes the modal. Receives whether the card was actually removed. */
  onClose: (removed: boolean) => void
}

export function RemovePaymentMethodModal({ onClose }: Props) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { blockedOffline, modal: connectionModal } = useConnectionGuard()
  const showToast = useToast()

  const handleConfirm = async () => {
    if (blockedOffline()) return
    setError(null)
    setLoading(true)
    try {
      await removePaymentMethod()
      showToast('Tarjeta eliminada')
      onClose(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo quitar el método de pago.')
      setLoading(false)
    }
  }

  return (
    <DialogCard
      icon="credit-card"
      tone="danger"
      title="Quitar tarjeta"
      description="Se elimina la tarjeta guardada. Si tu plan sigue activo, tu cuenta pasa a pago pendiente hasta que agregues una tarjeta nueva."
      ariaLabel="Quitar método de pago"
      footerEnd
      footer={
        <>
          <Button
            variant="outline"
            iconLeft={<Icon name="arrow-left" size={16} />}
            onClick={() => onClose(false)}
            disabled={loading}
          >
            Volver
          </Button>
          <Button
            variant="danger-solid"
            iconLeft={<Icon name="trash-2" size={16} />}
            onClick={handleConfirm}
            disabled={loading}
          >
            {loading ? 'Quitando…' : 'Quitar tarjeta'}
          </Button>
        </>
      }
    >
      {error && <p className="text-xs text-destructive-900">{error}</p>}
      {connectionModal}
    </DialogCard>
  )
}
