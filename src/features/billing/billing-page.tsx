import { useState } from 'react'
import { COL_MIN_W } from '@/lib/tableWidths'
import { AppLayout } from '@/components/layout/AppLayout'
import { useBilling } from '@/hooks/useBilling'
import { PaymentMethodSection } from '@/components/billing/PaymentMethodSection'
import { ReferralCodeSection } from '@/components/billing/ReferralCodeSection'
import { PaymentHistorySection } from '@/components/billing/PaymentHistorySection'
import { Icon } from '@/components/ui/icon'
import { PageHeader } from '@/components/molecules/page-header'
import { SectionCard } from '@/components/molecules/section-card'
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
        'inline-flex items-center px-2.5 py-[3px] rounded-pill text-xs font-semibold border whitespace-nowrap',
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
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 border-b border-muted last:border-0">
      <div className={cn('flex items-center gap-3', COL_MIN_W.short)}>
        <div className="size-8 rounded-pill bg-muted flex items-center justify-center shrink-0">
          <Icon name="receipt" size={14} className="text-muted-foreground" />
        </div>
        <div className="min-w-0">
          <p className="text-md font-medium text-foreground">{fmtCOP(payment.amount_cop)}</p>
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

const OPERATION_ICON: Record<OperationType, string> = {
  ganadera: 'beef',
  agricola: 'sprout',
  mixta: 'layers',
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
    <SectionCard
      title="Tipo de operación"
      subtitle="Decide qué módulos ve tu equipo. No cambia tu plan ni lo que pagas."
    >
      <div className="flex flex-col gap-3 p-5">
        {!isAdmin ? (
          <p className="text-sm text-muted-foreground">
            Tu operación es{' '}
            <span className="font-medium text-foreground">{OPERATION_TYPE_LABEL[current]}</span>.
            Solo un administrador puede cambiarla.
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
                    : 'border-border bg-card hover:border-border-strong',
                )}
              >
                <span className="flex items-center gap-1.5 text-md font-semibold text-foreground">
                  <Icon name={OPERATION_ICON[type]} size={16} className="text-primary" />
                  {OPERATION_TYPE_LABEL[type]}
                  {current === type && (
                    <Icon name="check" size={14} className="ml-auto text-primary" />
                  )}
                  {busy === type && <Icon name="loader-2" size={13} className="animate-spin" />}
                </span>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {OPERATION_TYPE_HINT[type]}
                </span>
              </button>
            ))}
          </div>
        )}

        {error && <p className="text-xs text-destructive-900">{error}</p>}
      </div>
    </SectionCard>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────────

export function BillingPage() {
  const { data, loading, refetch, updateOperationType } = useBilling()
  // The card and the payments belong to the administrator: the backend answers
  // 403 to any other role on `payment-method/` and `payments/`, and sends them
  // `/billing/status/` without the card. The menu hides this screen from them,
  // but the url still opens it, so those two sections are simply not drawn (and
  // the payment history is never requested).
  const { isAdmin } = useRole()

  // A refetch with a status already on screen keeps the page (and the state of
  // its sections, like a just-saved referral code) instead of blanking it.
  if (loading && !data)
    return (
      <AppLayout activeNav="billing">
        <div className="p-8 text-sm text-muted-foreground">Cargando…</div>
      </AppLayout>
    )

  return (
    <AppLayout activeNav="billing">
      <div className="p-4 md:p-6 lg:p-8 space-y-5 max-w-[820px] mx-auto">
        <PageHeader
          title="Suscripción"
          subtitle="Gestiona tu plan, método de pago e historial de facturación."
        />

        {!data && (
          <p className="text-sm text-muted-foreground">
            No se pudo cargar la información de facturación.
          </p>
        )}

        {data && (
          <div className="space-y-5">
            {/* ── Plan Status ─────────────────────────────────────────── */}
            <SectionCard title="Estado del plan">
              <div className="flex flex-col gap-3 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    label={data.plan}
                    colorClass={
                      PLAN_COLOR[data.plan] ?? 'bg-muted text-muted-foreground border-border'
                    }
                    className="uppercase tracking-[0.08em] font-bold"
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
                    <span className="font-medium text-foreground">
                      {fmtDate(data.trial_ends_at)}
                    </span>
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
              </div>
            </SectionCard>

            <OperationTypeSection current={data.operation_type} onChange={updateOperationType} />

            {/* ── Payment Method ───────────────────────────────────────── */}
            {isAdmin && <PaymentMethodSection status={data} onChange={refetch} />}

            <ReferralCodeSection status={data} onChange={refetch} />

            {/* ── Payment History ──────────────────────────────────────── */}
            {isAdmin && <PaymentHistorySection />}

            {/* ── Cancellation ─────────────────────────────────────────── */}
            <CancelSubscriptionSection status={data} onChange={refetch} />
          </div>
        )}
      </div>
    </AppLayout>
  )
}
