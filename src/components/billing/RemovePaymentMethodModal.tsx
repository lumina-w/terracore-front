import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { removePaymentMethod } from '@/features/billing/billingService'

interface Props {
  /** Closes the modal. Receives whether the card was actually removed. */
  onClose: (removed: boolean) => void
}

export function RemovePaymentMethodModal({ onClose }: Props) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleConfirm = async () => {
    setError(null)
    setLoading(true)
    try {
      await removePaymentMethod()
      onClose(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo quitar el método de pago.')
      setLoading(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[400] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Quitar método de pago"
    >
      <div className="bg-card rounded-xl shadow-xl border border-border w-full max-w-[420px] p-6">
        <div className="w-12 h-12 rounded-full bg-destructive-100 flex items-center justify-center mb-4">
          <Icon name="triangle-alert" size={22} className="text-destructive-700" />
        </div>
        <h2 className="text-lg font-bold text-foreground mb-1">Quitar tarjeta</h2>
        <p className="text-sm text-muted-foreground mb-5">
          Se elimina la tarjeta guardada. Si tu plan sigue activo, tu cuenta pasa a pago pendiente
          hasta que agregues una tarjeta nueva.
        </p>
        {error && <p className="text-xs text-destructive-700 mb-3">{error}</p>}
        <div className="flex gap-2.5 justify-end">
          <Button variant="secondary" onClick={() => onClose(false)} disabled={loading}>
            Volver
          </Button>
          <Button variant="danger" onClick={handleConfirm} disabled={loading}>
            {loading ? 'Quitando…' : 'Quitar tarjeta'}
          </Button>
        </div>
      </div>
    </div>
  )
}
