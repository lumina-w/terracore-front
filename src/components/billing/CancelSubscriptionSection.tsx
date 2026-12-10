import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { InfoTip } from '@/components/ui/info-tip'
import { Notice } from '@/components/molecules/notice'
import { SectionCard } from '@/components/molecules/section-card'
import { useRole } from '@/hooks/useRole'
import { fmtLongDate } from '@/lib/dates'
import { revokeCancellation } from '@/features/billing/billingService'
import { CancelSubscriptionModal } from '@/components/billing/CancelSubscriptionModal'
import type { BillingStatus } from '@/hooks/useBilling'
import { useToast } from '@/hooks/useToast'

interface Props {
  status: BillingStatus
  /** Refetches the billing status after the cancellation state changes. */
  onChange: () => void
}

export function CancelSubscriptionSection({ status, onChange }: Props) {
  const { isAdmin } = useRole()
  const [showModal, setShowModal] = useState(false)
  const [reverting, setReverting] = useState(false)
  const showToast = useToast()
  const [error, setError] = useState<string | null>(null)

  // The backend guards this endpoint with IsAdminRole, which is about the role
  // and not the plan: cancelling is available on every plan level.
  if (!isAdmin) return null

  const handleRevert = async () => {
    setError(null)
    setReverting(true)
    try {
      await revokeCancellation()
      showToast('Cancelación revertida: tu suscripción sigue activa')
      onChange()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo revertir la cancelación.')
    } finally {
      setReverting(false)
    }
  }

  const isCancelled = status.billing_status === 'cancelled'
  const isScheduled = !isCancelled && status.cancellation_effective_at !== null
  // A trial is free, so there is nothing to cancel. past_due stays cancellable:
  // the backend exempts the endpoint so a customer in debt can stop the charges.
  const hasPaidPlan = status.billing_status === 'active' || status.billing_status === 'past_due'

  return (
    <SectionCard title="Cancelar suscripción">
      <div className="flex flex-col gap-3 p-5">
        {isCancelled && (
          <p className="text-sm leading-normal text-muted-foreground">
            Tu suscripción está cancelada. Tus datos siguen disponibles en modo solo lectura.
          </p>
        )}

        {isScheduled && (
          <>
            <Notice
              tone="warning"
              icon={<Icon name="calendar-clock" size={14} className="shrink-0" />}
            >
              Cancelación programada.{' '}
              {status.billing_status === 'active'
                ? 'Conservas el acceso completo hasta el '
                : 'Tu cuenta sigue en solo lectura hasta el '}
              <span className="font-semibold">{fmtLongDate(status.cancellation_effective_at)}</span>
              , y hasta entonces no se te cobra.
            </Notice>
            <div>
              <Button
                variant="primary"
                size="md"
                iconLeft={<Icon name="undo-2" size={14} />}
                onClick={handleRevert}
                disabled={reverting}
              >
                {reverting ? 'Revirtiendo…' : 'Revertir cancelación'}
              </Button>
            </div>
          </>
        )}

        {!isCancelled && !isScheduled && (
          <>
            <p className="text-sm leading-normal text-muted-foreground">
              {hasPaidPlan
                ? status.billing_status === 'active'
                  ? 'Cancelar programa el cierre con 30 días de aviso. Sigues con acceso completo y sin cobros hasta la fecha de efecto, y puedes revertirlo antes de que llegue.'
                  : 'Cancelar programa el cierre con 30 días de aviso. No se te cobra durante ese plazo. Tu cuenta sigue en solo lectura hasta que se reactive o llegue la fecha de efecto, y puedes revertir la cancelación antes de que llegue.'
                : 'Estás en la prueba gratuita: no hay una suscripción paga que cancelar.'}
            </p>
            <div className="flex items-center gap-1.5">
              <Button
                variant="danger"
                size="md"
                iconLeft={<Icon name="circle-x" size={16} />}
                onClick={() => setShowModal(true)}
                disabled={!hasPaidPlan}
              >
                Cancelar suscripción
              </Button>
              {!hasPaidPlan && (
                <InfoTip label="Cancelar suscripción">
                  Solo se cancela un plan activo y pago. La prueba es gratis: si no agregas un
                  método de pago, termina sola en la fecha indicada y no se te cobra nada.
                </InfoTip>
              )}
            </div>
          </>
        )}

        {error && <p className="text-xs text-destructive-900">{error}</p>}
      </div>

      {showModal && (
        <CancelSubscriptionModal
          onClose={(scheduled) => {
            setShowModal(false)
            if (scheduled) onChange()
          }}
        />
      )}
    </SectionCard>
  )
}
