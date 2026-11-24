import { Icon } from '@/components/ui/icon'
import { Button } from '@/components/ui/button'
import { SectionCard } from '@/components/molecules/section-card'
import { InfoCard } from '@/components/molecules/info-card'
import { useRole } from '@/hooks/useRole'
import { fmtLongDate } from '@/lib/dates'
import {
  PLAN_DISPLAY_NAME,
  PLAN_HIGHLIGHTS,
  PROFESSIONAL_WAITLIST_URL,
  isPlanWaitlisted,
  nextPlanOf,
  upgradeOffer,
  type PlanLimit,
} from '@/lib/plan'
import { cn } from '@/lib/utils'
import { PLAN_COLOR, STATUS_COLOR, STATUS_LABEL } from '@/features/billing/labels'
import {
  PLAN_DETAILS,
  PRICING_URL,
  endOfPlanEffects,
  planTerm,
  suggestedPlan,
  type PlanTerm,
} from '@/features/billing/planDetails'
import type { BillingStatus } from '@/hooks/useBilling'

const NEUTRAL = 'bg-muted text-muted-foreground border-border'

function Pill({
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

function displayName(plan: string): string {
  return PLAN_DISPLAY_NAME[plan.toUpperCase()] ?? plan
}

function days(n: number): string {
  return `${n} día${n === 1 ? '' : 's'}`
}

function TermLine({ term }: { term: PlanTerm }) {
  const strong = (text: string) => <span className="font-semibold text-foreground">{text}</span>
  switch (term.kind) {
    case 'trial':
      if (term.expired)
        return (
          <>Tu prueba gratuita terminó{term.date && <> el {strong(fmtLongDate(term.date))}</>}.</>
        )
      // An account from before trials started at signup (or opened with a
      // license) can be in `trial` with no end date: the backend never closes it.
      if (!term.date) return <>Estás en prueba gratuita, sin fecha de vencimiento.</>
      return (
        <>
          Prueba gratuita hasta el {strong(fmtLongDate(term.date))}
          {term.daysRemaining !== null && <> (quedan {days(term.daysRemaining)})</>}.
        </>
      )
    case 'renews':
      return (
        <>Se renueva el {strong(fmtLongDate(term.date))} con un cobro automático a tu tarjeta.</>
      )
    case 'ends':
      return (
        <>
          Cancelación programada: tu suscripción termina el {strong(fmtLongDate(term.date))} y no se
          renueva.
        </>
      )
    case 'past_due':
      return <>El último cobro no se pudo hacer. Actualiza tu método de pago para renovar.</>
    case 'ended':
      return <>Tu suscripción terminó y no se renueva.</>
    default:
      return <>Aún no hay una fecha de renovación.</>
  }
}

function UsageTile({ icon, label, usage }: { icon: string; label: string; usage: PlanLimit }) {
  const capped = usage.limit !== null
  const pct =
    capped && usage.limit ? Math.min(100, Math.round((usage.used / usage.limit) * 100)) : 0
  const offer = upgradeOffer(usage.next_plan)
  const next = offer ? displayName(offer) : null
  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-xl border px-4 py-3.5',
        usage.reached ? 'border-orange-300 bg-orange-50' : 'border-border bg-card',
      )}
    >
      <span className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
        <Icon name={icon} size={16} className="text-primary" />
        {label}
      </span>
      <p className="m-0 flex items-baseline gap-1.5 text-foreground">
        <span className="text-[28px] leading-none font-bold tracking-[-0.02em]">{usage.used}</span>
        <span className="text-md text-muted-foreground">
          {capped ? `de ${usage.limit}` : 'en uso, sin tope'}
        </span>
      </p>
      {capped && (
        <div
          role="progressbar"
          aria-label={`${label} en uso`}
          aria-valuemin={0}
          aria-valuemax={usage.limit ?? 0}
          aria-valuenow={usage.used}
          className="h-2 w-full overflow-hidden rounded-pill bg-muted"
        >
          <div
            className={cn('h-full rounded-pill', usage.reached ? 'bg-orange-500' : 'bg-primary')}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
      {capped && (
        <span
          className={cn(
            'text-xs',
            usage.reached ? 'font-semibold text-orange-700' : 'text-muted-foreground',
          )}
        >
          {usage.reached
            ? next
              ? `Llegaste al tope. Mejora a ${next} para tener más.`
              : 'Llegaste al tope de tu plan.'
            : `Te quedan ${usage.remaining ?? 0} disponibles.`}
        </span>
      )}
    </div>
  )
}

export function PlanStatusSection({ status }: { status: BillingStatus }) {
  const { isAdmin } = useRole()
  const plan = status.plan.toLowerCase()
  const name = displayName(plan)
  const groups = PLAN_DETAILS[plan]
  const term = planTerm(status)
  const ended = term.kind === 'ended' || (term.kind === 'trial' && term.expired)
  const next = suggestedPlan(plan)
  const nextPlan = nextPlanOf(plan)
  const waitlisted = isPlanWaitlisted(nextPlan)
  const offeredPlan = next ?? (waitlisted ? nextPlan?.toLowerCase() : null)
  const users = status.limits?.users
  const facilities = status.limits?.facilities

  return (
    <SectionCard title="Estado del plan">
      <div className="flex flex-col gap-5 p-5">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Pill
              label={name}
              colorClass={PLAN_COLOR[plan] ?? NEUTRAL}
              className="uppercase tracking-[0.08em] font-bold"
            />
            <Pill
              label={STATUS_LABEL[status.billing_status] ?? status.billing_status}
              colorClass={STATUS_COLOR[status.billing_status] ?? NEUTRAL}
            />
          </div>
          <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
            <Icon name="calendar-clock" size={15} className="mt-0.5 shrink-0" />
            <span>
              <TermLine term={term} />
            </span>
          </p>
        </div>

        {(users || facilities) && (
          <div className="grid items-start gap-3 sm:grid-cols-2" aria-label="Uso del plan">
            {users && <UsageTile icon="users" label="Usuarios" usage={users} />}
            {facilities && <UsageTile icon="warehouse" label="Sedes" usage={facilities} />}
          </div>
        )}

        {groups && (
          <InfoCard title={`Tu plan ${name} incluye`} size="md">
            <div className="grid items-start gap-4 sm:grid-cols-2">
              {groups.map((group) => (
                <div key={group.title} className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold uppercase tracking-[0.06em] text-info-foreground">
                    {group.title}
                  </span>
                  <ul className="m-0 flex list-none flex-col gap-1 p-0">
                    {group.items.map((item) => (
                      <li key={item} className="flex items-start gap-1.5 text-sm">
                        <Icon name="check" size={14} className="mt-0.5 shrink-0" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </InfoCard>
        )}

        <div className="flex flex-col gap-1.5 rounded-lg bg-muted px-4 py-3">
          <h4 className="m-0 text-sm font-semibold text-foreground">
            {ended
              ? 'Qué cambió al terminar tu plan'
              : term.kind === 'trial'
                ? 'Qué cambia cuando termina tu prueba'
                : 'Qué cambia cuando termina tu suscripción'}
          </h4>
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">
            {endOfPlanEffects(status).map((effect) => (
              <li key={effect}>{effect}</li>
            ))}
          </ul>
        </div>

        {isAdmin && offeredPlan && (
          <div className="flex flex-col gap-2 rounded-lg border border-accent-200 bg-accent-50 px-4 py-3">
            <p className="m-0 flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <Icon name="sparkles" size={15} className="text-accent" />
              {waitlisted
                ? `Profesional estará disponible pronto`
                : `Mejora al plan ${displayName(offeredPlan)}`}
            </p>
            <ul className="m-0 flex list-disc flex-col gap-0.5 pl-5 text-sm text-muted-foreground">
              {PLAN_HIGHLIGHTS[offeredPlan].map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <Button
              variant="tertiary"
              size="sm"
              href={waitlisted ? PROFESSIONAL_WAITLIST_URL : PRICING_URL}
              iconRight={<Icon name="external-link" size={13} />}
              className="w-fit"
            >
              {waitlisted
                ? 'Unirme a la lista de espera'
                : `Conocer el plan ${displayName(offeredPlan)}`}
            </Button>
          </div>
        )}
      </div>
    </SectionCard>
  )
}
