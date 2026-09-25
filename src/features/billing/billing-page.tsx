import { useState } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { useBilling } from '@/hooks/useBilling'
import { PaymentMethodSection } from '@/components/billing/PaymentMethodSection'
import { Icon } from '@/components/ui/icon'
import { CancelSubscriptionSection } from '@/components/billing/CancelSubscriptionSection'
import { cn } from '@/lib/utils'
import { fmtLongDate as fmtDate } from '@/lib/dates'
import type { Payment } from '@/hooks/useBilling'
import { useRole } from '@/hooks/useRole'
import { PLAN_COLOR, STATUS_LABEL, STATUS_COLOR, PAYMENT_LABEL, PAYMENT_COLOR } from './labels'
import {
  OPERATION_TYPES,
  OPERATION_TYPE_HINT,
  OPERATION_TYPE_LABEL,
  type OperationType,
} from '@/lib/operation'

// ── Formatters ───────────────────────────────────────────────────────────────

function fmtCOP(amount: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(amount)
}

// ── Sub-components ────────────────────────────────────────────────────────────

function Badge({
  label,
  colorClass,
  className,
}: {
  label: string
  colorClass: string
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap',
        colorClass,
        className,
      )}
    >
      {label}
    </span>
  )
}

export function PaymentRow({ payment }: { payment: Payment }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-border last:border-0">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
          <Icon name="receipt" size={14} className="text-muted-foreground" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{fmtCOP(payment.amount_cop)}</p>
          <p className="text-xs text-muted-foreground">{fmtDate(payment.created_at)}</p>
        </div>
      </div>
      <Badge
        label={PAYMENT_LABEL[payment.status] ?? payment.status}
        colorClass={PAYMENT_COLOR[payment.status] ?? 'bg-muted text-muted-foreground border-border'}
      />
    </div>
  )
}

// ── Operation type ───────────────────────────────────────────────────────────

/**
 * Lives on the Suscripción screen because that is where the tenant-wide account
 * settings are today and there is no configuration screen yet. It is not a
 * billing fact: it decides which modules exist, so an admin hunting for "why do
 * I not see Cultivos" has to be able to find it.
 */
function OperationTypeSection({
  current,
  onChange,
}: {
  current: OperationType
  onChange: (next: OperationType) => Promise<unknown>
}) {
  const { isAdmin } = useRole()
  const [busy, setBusy] = useState<OperationType | null>(null)
  const [error, setError] = useState<string | null>(null)

  const pick = async (next: OperationType) => {
    if (next === current) return
    setBusy(next)
    setError(null)
    try {
      await onChange(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="bg-card border border-border rounded-xl p-5 space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-foreground">Tipo de operación</h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Decide qué módulos ve tu equipo. No cambia tu plan ni lo que pagas.
        </p>
      </div>

      {!isAdmin ? (
        <p className="text-sm text-muted-foreground">
          Tu operación es{' '}
          <span className="font-medium text-foreground">{OPERATION_TYPE_LABEL[current]}</span>. Solo
          un administrador puede cambiarla.
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-3">
          {OPERATION_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={current === type}
              disabled={busy !== null}
              onClick={() => pick(type)}
              className={cn(
                'text-left rounded-lg border px-3.5 py-3 transition-colors duration-[120ms] cursor-pointer disabled:cursor-not-allowed disabled:opacity-60',
                current === type
                  ? 'border-primary bg-primary-50'
                  : 'border-border bg-card hover:border-primary/50',
              )}
            >
              <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                {OPERATION_TYPE_LABEL[type]}
                {current === type && <Icon name="check" size={14} className="text-primary" />}
                {busy === type && <Icon name="loader-2" size={13} className="animate-spin" />}
              </span>
              <span className="block text-xs text-muted-foreground mt-0.5">
                {OPERATION_TYPE_HINT[type]}
              </span>
            </button>
          ))}
        </div>
      )}

      {error && <p className="text-xs text-destructive-900">{error}</p>}
    </section>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────────

export function BillingPage() {
  const { data, loading, refetch, updateOperationType } = useBilling()

  if (loading)
    return (
      <AppLayout activeNav="billing">
        <div className="p-8 text-sm text-muted-foreground">Cargando…</div>
      </AppLayout>
    )

  return (
    <AppLayout activeNav="billing">
      <div className="p-4 md:p-6 lg:p-8 space-y-6 max-w-3xl mx-auto">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Suscripción</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Gestiona tu plan, método de pago e historial de facturación.
          </p>
        </div>

        {!data && (
          <p className="text-sm text-muted-foreground">
            No se pudo cargar la información de facturación.
          </p>
        )}

        {data && (
          <div className="space-y-6">
            {/* ── Plan Status ─────────────────────────────────────────── */}
            <section className="bg-card border border-border rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-foreground">Estado del plan</h2>
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  label={data.plan}
                  colorClass={
                    PLAN_COLOR[data.plan] ?? 'bg-muted text-muted-foreground border-border'
                  }
                  className="uppercase tracking-wider"
                />
                <Badge
                  label={STATUS_LABEL[data.billing_status] ?? data.billing_status}
                  colorClass={
                    STATUS_COLOR[data.billing_status] ??
                    'bg-muted text-muted-foreground border-border'
                  }
                />
              </div>
              {data.is_trial && data.trial_ends_at && (
                <p className="text-sm text-muted-foreground">
                  Tu prueba vence el{' '}
                  <span className="font-medium text-foreground">{fmtDate(data.trial_ends_at)}</span>
                </p>
              )}
              {/* A scheduled cancellation stops the charges but leaves
                  next_billing_date set, so announcing it would be a lie. */}
              {data.billing_status === 'active' &&
                data.next_billing_date &&
                !data.cancellation_effective_at && (
                  <p className="text-sm text-muted-foreground">
                    Próximo cobro:{' '}
                    <span className="font-medium text-foreground">
                      {fmtDate(data.next_billing_date)}
                    </span>
                  </p>
                )}
            </section>

            <OperationTypeSection current={data.operation_type} onChange={updateOperationType} />

            {/* ── Payment Method ───────────────────────────────────────── */}
            <PaymentMethodSection status={data} onChange={refetch} />

            {/* ── Payment History ──────────────────────────────────────── */}
            <section className="bg-card border border-border rounded-xl p-5">
              <h2 className="text-sm font-semibold text-foreground mb-3">Historial de pagos</h2>
              {data.recent_payments.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aún no hay pagos registrados.</p>
              ) : (
                <div>
                  {data.recent_payments.map((p) => (
                    <PaymentRow key={p.id} payment={p} />
                  ))}
                </div>
              )}
            </section>

            {/* ── Cancellation ─────────────────────────────────────────── */}
            <CancelSubscriptionSection status={data} onChange={refetch} />
          </div>
        )}
      </div>
    </AppLayout>
  )
}
