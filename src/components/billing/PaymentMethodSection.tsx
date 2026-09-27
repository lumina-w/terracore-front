import { useState } from 'react'
import { Icon } from '@/components/ui/icon'
import { Button } from '@/components/ui/button'
import { CardForm } from './CardForm'
import { RemovePaymentMethodModal } from './RemovePaymentMethodModal'
import { useRole } from '@/hooks/useRole'
import type { BillingStatus } from '@/hooks/useBilling'

interface Props {
  status: BillingStatus
  /** Refetches the billing status after the card is added, updated or removed. */
  onChange: () => void
}

function CardModal({ onSuccess, onClose }: { onSuccess: () => void; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center md:p-6 bg-primary-900/40"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="bg-card shadow-xl w-full h-full md:rounded-xl md:max-w-120 md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden animate-tc-fade-up">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0">
          <h2 className="text-base font-semibold text-foreground">Método de pago</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <Icon name="x" size={18} />
          </button>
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
    </div>
  )
}

/**
 * Wompi tokenizes the card straight from the browser, so nothing here stops a
 * non-admin from submitting `CardForm` before the backend ever sees the
 * request — `payment-method/` POST/DELETE is `IsAdminRole` only, and would
 * answer 403 after the card was already tokenized. Gating the trigger here
 * means a non-admin never reaches the form at all.
 */
export function PaymentMethodSection({ status, onChange }: Props) {
  const { isAdmin } = useRole()
  const [showCardModal, setShowCardModal] = useState(false)
  const [showRemoveModal, setShowRemoveModal] = useState(false)

  return (
    <section className="bg-card border border-border rounded-xl p-5 space-y-3">
      <h2 className="text-sm font-semibold text-foreground">Método de pago</h2>
      {status.has_payment_method ? (
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center">
              <Icon name="credit-card" size={16} className="text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">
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
              <Button variant="secondary" size="md" onClick={() => setShowCardModal(true)}>
                Actualizar tarjeta
              </Button>
              <Button variant="danger" size="md" onClick={() => setShowRemoveModal(true)}>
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
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
            <Icon name="triangle-alert" size={14} className="shrink-0" />
            No tienes un método de pago registrado.
          </div>
          {isAdmin ? (
            <Button
              variant="primary"
              size="md"
              onClick={() => setShowCardModal(true)}
              iconLeft={<Icon name="plus" size={15} />}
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
    </section>
  )
}
