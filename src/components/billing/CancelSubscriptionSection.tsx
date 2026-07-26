import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { useRole } from '@/hooks/useRole'
import { fmtLongDate } from '@/lib/dates'
import { revokeCancellation } from '@/features/billing/billingService'
import { CancelSubscriptionModal } from './CancelSubscriptionModal'
import type { BillingStatus } from '@/hooks/useBilling'

interface Props {
  status: BillingStatus
  /** Refetches the billing status after the cancellation state changes. */
  onChange: () => void
}

export function CancelSubscriptionSection({ status, onChange }: Props) {
  const { isAdmin } = useRole()
  const [showModal, setShowModal] = useState(false)
  const [reverting, setReverting] = useState(false)
  const [error, setError]         = useState<string | null>(null)

  // The backend guards this endpoint with IsAdminRole, which is about the role
  // and not the plan: cancelling is available on every plan level.
  if (!isAdmin) return null

  const handleRevert = async () => {
    setError(null)
    setReverting(true)
    try {
      await revokeCancellation()
      onChange()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo revertir la cancelación.')
    } finally {
      setReverting(false)
    }
  }

  const isCancelled = status.billing_status === 'cancelled'
  const isScheduled = !isCancelled && status.cancellation_effective_at !== null

  return (
    <section className="bg-card border border-border rounded-xl p-5 space-y-3">
      <h2 className="text-sm font-semibold text-foreground">Cancelar suscripción</h2>

      {isCancelled && (
        <p className="text-sm text-muted-foreground">
          Tu suscripción está cancelada. Tus datos siguen disponibles en modo solo lectura.
        </p>
      )}

      {isScheduled && (
        <>
          <div className="flex items-start gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
            <Icon name="calendar-clock" size={14} className="shrink-0 mt-0.5" />
            <span>
              Cancelación programada. Conservas el acceso completo hasta el{' '}
              <span className="font-semibold">
                {fmtLongDate(status.cancellation_effective_at)}
              </span>
              , y hasta entonces no se te cobra.
            </span>
          </div>
          <Button variant="primary" size="md" onClick={handleRevert} disabled={reverting}>
            {reverting ? 'Revirtiendo…' : 'Revertir cancelación'}
          </Button>
        </>
      )}

      {!isCancelled && !isScheduled && (
        <>
          <p className="text-sm text-muted-foreground">
            Cancelar programa el cierre con 30 días de aviso. Sigues con acceso completo y sin
            cobros hasta la fecha de efecto, y puedes revertirlo antes de que llegue.
          </p>
          <Button variant="danger" size="md" onClick={() => setShowModal(true)}>
            Cancelar suscripción
          </Button>
        </>
      )}

      {error && <p className="text-xs text-destructive-700">{error}</p>}

      {showModal && (
        <CancelSubscriptionModal
          onClose={scheduled => {
            setShowModal(false)
            if (scheduled) onChange()
          }}
        />
      )}
    </section>
  )
}
