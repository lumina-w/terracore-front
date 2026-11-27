import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { DialogCard } from '@/components/molecules/dialog-card'
import { fmtLongDate } from '@/lib/dates'
import { scheduleCancellation } from '@/features/billing/billingService'
import { useToast } from '@/hooks/useToast'

interface Props {
  /** Closes the modal. Receives whether the cancellation was actually scheduled. */
  onClose: (scheduled: boolean) => void
}

export function CancelSubscriptionModal({ onClose }: Props) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The effective date is fixed by the backend, so it is only known once the
  // request succeeds. Showing an estimate beforehand would risk being wrong.
  const [effectiveAt, setEffectiveAt] = useState<string | null>(null)
  const [scheduled, setScheduled] = useState(false)
  const showToast = useToast()

  const handleConfirm = async () => {
    setError(null)
    setLoading(true)
    try {
      const result = await scheduleCancellation()
      setEffectiveAt(result.cancellation_effective_at)
      setScheduled(true)
      showToast('Cancelación programada')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo programar la cancelación.')
    } finally {
      setLoading(false)
    }
  }

  if (scheduled) {
    return (
      <DialogCard
        icon="calendar-clock"
        tone="warning"
        title="Cancelación programada"
        description={
          <>
            La cancelación se hará efectiva el{' '}
            <span className="font-semibold text-foreground">{fmtLongDate(effectiveAt)}</span>. Hasta
            esa fecha no se te cobra y puedes revertirla cuando quieras.
          </>
        }
        ariaLabel="Cancelar suscripción"
        onBackdropClick={() => onClose(true)}
        footer={
          <Button
            variant="primary"
            iconLeft={<Icon name="check" size={16} />}
            onClick={() => onClose(true)}
          >
            Entendido
          </Button>
        }
      />
    )
  }

  return (
    <DialogCard
      icon="triangle-alert"
      tone="danger"
      title="Cancelar suscripción"
      description="La cancelación respeta un aviso de 30 días. No se te cobrará durante ese plazo y puedes revertirla antes de la fecha de efecto, que te mostramos al confirmar. Si tu cuenta está en solo lectura por un pago pendiente, seguirá así hasta que se reactive o llegue esa fecha."
      ariaLabel="Cancelar suscripción"
      onBackdropClick={() => !loading && onClose(false)}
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
            iconLeft={<Icon name="circle-x" size={16} />}
            onClick={handleConfirm}
            disabled={loading}
          >
            {loading ? 'Programando…' : 'Confirmar cancelación'}
          </Button>
        </>
      }
    >
      <p className="text-md leading-normal text-muted-foreground">
        Puedes revertirla en cualquier momento antes de esa fecha.
      </p>
      {error && <p className="text-xs text-destructive-900">{error}</p>}
    </DialogCard>
  )
}
