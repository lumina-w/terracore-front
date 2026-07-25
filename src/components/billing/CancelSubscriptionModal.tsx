import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { fmtLongDate } from '@/lib/dates'
import { scheduleCancellation } from '@/features/billing/billingService'

interface Props {
  /** Closes the modal. Receives whether the cancellation was actually scheduled. */
  onClose: (scheduled: boolean) => void
}

export function CancelSubscriptionModal({ onClose }: Props) {
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState<string | null>(null)
  // The effective date is fixed by the backend, so it is only known once the
  // request succeeds. Showing an estimate beforehand would risk being wrong.
  const [effectiveAt, setEffectiveAt] = useState<string | null>(null)
  const [scheduled, setScheduled]     = useState(false)

  const handleConfirm = async () => {
    setError(null)
    setLoading(true)
    try {
      const result = await scheduleCancellation()
      setEffectiveAt(result.cancellation_effective_at)
      setScheduled(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo programar la cancelación.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[400] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Cancelar suscripción"
    >
      <div className="bg-card rounded-xl shadow-xl border border-border w-full max-w-[420px] p-6">
        {scheduled ? (
          <>
            <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center mb-4">
              <Icon name="calendar-clock" size={22} className="text-amber-700" />
            </div>
            <h2 className="text-lg font-bold text-foreground mb-1">Cancelación programada</h2>
            <p className="text-sm text-muted-foreground mb-5">
              Conservas el acceso completo hasta el{' '}
              <span className="font-semibold text-foreground">{fmtLongDate(effectiveAt)}</span>.
              Hasta esa fecha no se te cobra y puedes revertir la cancelación cuando quieras.
            </p>
            <Button variant="primary" fullWidth onClick={() => onClose(true)}>
              Entendido
            </Button>
          </>
        ) : (
          <>
            <div className="w-12 h-12 rounded-full bg-destructive-100 flex items-center justify-center mb-4">
              <Icon name="triangle-alert" size={22} className="text-destructive-700" />
            </div>
            <h2 className="text-lg font-bold text-foreground mb-1">Cancelar suscripción</h2>
            <p className="text-sm text-muted-foreground mb-3">
              La cancelación respeta un aviso de 30 días: tu servicio sigue activo y sin
              cobros hasta la fecha de efecto, que te mostramos al confirmar.
            </p>
            <p className="text-sm text-muted-foreground mb-5">
              Puedes revertirla en cualquier momento antes de esa fecha.
            </p>
            {error && (
              <p className="text-xs text-destructive-700 mb-3">{error}</p>
            )}
            <div className="flex gap-2.5 justify-end">
              <Button variant="secondary" onClick={() => onClose(false)} disabled={loading}>
                Volver
              </Button>
              <Button variant="danger" onClick={handleConfirm} disabled={loading}>
                {loading ? 'Programando…' : 'Confirmar cancelación'}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
