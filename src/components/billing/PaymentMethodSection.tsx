import { useState } from 'react'
import { ModalLayer } from '@/components/molecules/modal-layer'
import { Icon } from '@/components/ui/icon'
import { Button } from '@/components/ui/button'
import { SectionCard } from '@/components/molecules/section-card'
import { Notice } from '@/components/molecules/notice'
import { CardForm } from '@/components/billing/CardForm'
import { RemovePaymentMethodModal } from '@/components/billing/RemovePaymentMethodModal'
import { useRole } from '@/hooks/useRole'
import { useConnectionGuard } from '@/hooks/useConnectionGuard'
import type { BillingStatus } from '@/hooks/useBilling'
import { useEscapeToClose } from '@/hooks/useEscapeToClose'

interface Props {
  status: BillingStatus
  /** Refetches the billing status after the card is added, updated or removed. */
  onChange: () => void
}

function CardModal({ onSuccess, onClose }: { onSuccess: () => void; onClose: () => void }) {
  useEscapeToClose(onClose)
  return (
    <ModalLayer
      className="z-50 bg-primary-900/40 backdrop-blur-[2px] md:p-6"
      onBackdropClick={onClose}
    >
      <div className="bg-card shadow-xl w-full h-full md:rounded-2xl md:max-w-[440px] md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-border shrink-0">
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary">
              <Icon name="credit-card" size={20} />
            </span>
            <div className="flex flex-col gap-0.5">
              <h2 className="text-lg font-bold text-foreground">Método de pago</h2>
              <span className="text-xs text-muted-foreground">
                Cobro mensual en pesos colombianos.
              </span>
            </div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <CardForm
            onSuccess={() => {
              onClose()
              onSuccess()
            }}
            onCancel={onClose}
          />
        </div>
      </div>
    </ModalLayer>
  )
}

/**
 * Wompi tokenizes the card straight from the browser, so nothing here stops a
 * non-admin from submitting `CardForm` before the backend ever sees the
 * request: `payment-method/` POST/DELETE is `IsAdminRole` only, and would
 * answer 403 after the card was already tokenized. Gating the trigger here
 * means a non-admin never reaches the form at all.
 */
export function PaymentMethodSection({ status, onChange }: Props) {
  const { isAdmin } = useRole()
  const [showCardModal, setShowCardModal] = useState(false)
  const [showRemoveModal, setShowRemoveModal] = useState(false)
  const { requireConnection, modal: connectionModal } = useConnectionGuard()
  // A card saved before Wompi payment sources: it is on file but cannot be
  // charged, so the admin has to enter it again (the form replaces it).
  const needsUpdate = status.payment_method_needs_update === true
  const savedCard = [
    status.card_brand,
    status.last_four ? `terminada en ${status.last_four}` : null,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <SectionCard title="Método de pago">
      <div className="p-5">
        {needsUpdate ? (
          <div className="flex flex-col items-start gap-3">
            <Notice
              tone="warning"
              icon={<Icon name="triangle-alert" size={16} className="shrink-0" />}
            >
              <strong className="font-semibold">Vuelve a ingresar tu tarjeta.</strong> Cambiamos la
              forma de guardar las tarjetas y la que tenías
              {savedCard ? ` (${savedCard})` : ''} ya no se puede cobrar. Hasta que la ingreses de
              nuevo no podemos cobrar tu plan.
            </Notice>
            {isAdmin ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  size="md"
                  iconLeft={<Icon name="credit-card" size={16} />}
                  onClick={requireConnection(() => setShowCardModal(true))}
                >
                  Actualizar tarjeta
                </Button>
                <Button
                  variant="danger"
                  size="md"
                  iconLeft={<Icon name="trash-2" size={14} />}
                  onClick={requireConnection(() => setShowRemoveModal(true))}
                >
                  Quitar
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Solo un administrador puede ingresar la tarjeta de nuevo.
              </p>
            )}
          </div>
        ) : status.has_payment_method ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border p-3.5">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-[52px] shrink-0 items-center justify-center rounded-[7px] bg-primary-900 text-2xs font-bold uppercase tracking-[0.06em] text-white">
                {status.card_brand ?? <Icon name="credit-card" size={16} />}
              </span>
              <div>
                <p className="text-md font-semibold text-foreground">
                  {status.last_four ? `•••• •••• •••• ${status.last_four}` : 'Tarjeta guardada'}
                </p>
                {status.card_brand && (
                  <p className="text-xs text-muted-foreground capitalize">
                    {status.card_brand.toLowerCase()}
                  </p>
                )}
              </div>
            </div>
            {isAdmin ? (
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="outline"
                  size="md"
                  iconLeft={<Icon name="credit-card" size={16} />}
                  onClick={requireConnection(() => setShowCardModal(true))}
                >
                  Actualizar tarjeta
                </Button>
                <Button
                  variant="danger"
                  size="md"
                  iconLeft={<Icon name="trash-2" size={14} />}
                  onClick={requireConnection(() => setShowRemoveModal(true))}
                >
                  Quitar
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground text-right max-w-40">
                Solo un administrador puede actualizar la tarjeta.
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-border-strong p-4">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Icon name="credit-card" size={16} className="shrink-0" />
              No tienes un método de pago registrado.
            </div>
            {isAdmin ? (
              <Button
                variant="primary"
                size="md"
                onClick={requireConnection(() => setShowCardModal(true))}
                iconLeft={<Icon name="credit-card" size={16} />}
              >
                Agregar tarjeta
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">
                Solo un administrador puede agregar un método de pago.
              </p>
            )}
          </div>
        )}
      </div>

      {showCardModal && isAdmin && (
        <CardModal
          onClose={() => setShowCardModal(false)}
          onSuccess={() => {
            setShowCardModal(false)
            onChange()
          }}
        />
      )}

      {showRemoveModal && isAdmin && (
        <RemovePaymentMethodModal
          onClose={(removed) => {
            setShowRemoveModal(false)
            if (removed) onChange()
          }}
        />
      )}
      {connectionModal}
    </SectionCard>
  )
}
