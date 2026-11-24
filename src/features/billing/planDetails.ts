import type { BillingStatus } from '@/hooks/useBilling'
import { nextPlanOf, upgradeOffer } from '@/lib/plan'

// What each plan includes, grouped for the "Estado del plan" card. Mirrors the
// caps of `core/plan_limits.py` and the backend gates (Colaborador role,
// Herramientas, export, Finanzas tabs); PLAN_HIGHLIGHTS in `lib/plan.ts` is the
// one-line version of the same facts for the profile tip.

export type PlanDetailGroup = { title: string; items: readonly string[] }

export const PLAN_DETAILS: Record<string, readonly PlanDetailGroup[]> = {
  semilla: [
    {
      title: 'Equipo y sedes',
      items: ['Hasta 5 usuarios', 'Roles Administrador y Operario', '1 sede'],
    },
    {
      title: 'Módulos',
      items: ['Animales', 'Cultivos', 'Insumos', 'Producción', 'Salud animal'],
    },
    {
      title: 'Finanzas',
      items: ['Ingresos, gastos por categoría y utilidad'],
    },
    {
      title: 'Siempre incluido',
      items: ['Funciona sin conexión y sincroniza al volver', 'Notificaciones de actividad'],
    },
  ],
  profesional: [
    {
      title: 'Equipo y sedes',
      items: [
        'Hasta 10 usuarios',
        'Rol Colaborador (solo lectura) además de Administrador y Operario',
        'Hasta 5 sedes',
      ],
    },
    {
      title: 'Módulos',
      items: ['Todo lo de Semilla', 'Herramientas'],
    },
    {
      title: 'Finanzas',
      items: [
        'Todo lo de Semilla',
        'Compras y proveedores',
        'Rentabilidad por lote, animal y cultivo',
        'Registro de pérdidas',
        'Gasto de herramientas en el estado de resultados',
      ],
    },
    {
      title: 'Datos',
      items: ['Exportar a CSV (el administrador, sin aprobación)'],
    },
  ],
  enterprise: [
    {
      title: 'Equipo y sedes',
      items: [
        'Usuarios sin tope',
        'Sedes sin tope',
        'Los tres roles: Administrador, Operario y Colaborador',
      ],
    },
    {
      title: 'Módulos',
      items: ['Todo lo de Profesional'],
    },
    {
      title: 'Finanzas',
      items: ['Todo lo de Profesional', 'Costos fijos y variables'],
    },
    {
      title: 'Datos',
      items: ['Exportar a CSV (el administrador, sin aprobación)'],
    },
  ],
}

/** Where the plans are sold today: the app has no in-place plan change yet. */
export const PRICING_URL = 'https://terracoreapp.co/#precios'

/** Semilla suggests Profesional, Profesional suggests Enterprise, Enterprise nothing. */
export function suggestedPlan(plan: string): 'profesional' | 'enterprise' | null {
  const next = upgradeOffer(nextPlanOf(plan))
  return next ? (next.toLowerCase() as 'profesional' | 'enterprise') : null
}

export type PlanTerm =
  | { kind: 'trial'; date: string | null; daysRemaining: number | null; expired: boolean }
  | { kind: 'renews'; date: string }
  | { kind: 'ends'; date: string }
  | { kind: 'past_due' }
  | { kind: 'ended' }
  | { kind: 'unknown' }

/**
 * When the current period renews or ends. A scheduled cancellation keeps
 * `next_billing_date` set but stops the charges, so it reads as an end date.
 */
export function planTerm(status: BillingStatus): PlanTerm {
  if (status.billing_status === 'cancelled') return { kind: 'ended' }
  if (status.cancellation_effective_at)
    return { kind: 'ends', date: status.cancellation_effective_at }
  if (status.billing_status === 'trial' || status.is_trial)
    return {
      kind: 'trial',
      date: status.trial_ends_at,
      daysRemaining: status.days_remaining,
      expired: status.trial_expired,
    }
  if (status.billing_status === 'past_due') return { kind: 'past_due' }
  if (status.next_billing_date) return { kind: 'renews', date: status.next_billing_date }
  return { kind: 'unknown' }
}

/**
 * What happens once the trial or the subscription ends. Same rules as the
 * backend: `TrialExpiredMiddleware` turns every write into a 403 (read-only)
 * for an expired trial, `past_due` and `cancelled`, and `apply_cancellation`
 * deletes nothing.
 */
export function endOfPlanEffects(status: BillingStatus): readonly string[] {
  const common = [
    'Tu cuenta pasa a solo lectura: puedes consultar tus datos, pero no crear, editar ni borrar registros.',
    'No se borra nada: animales, cultivos, insumos, producción y finanzas se conservan.',
  ]
  if (status.billing_status === 'trial' || status.is_trial)
    return [
      ...common,
      'Exportar a CSV deja de estar disponible.',
      status.has_payment_method
        ? 'Con tu tarjeta guardada, el cobro se hace al terminar la prueba y sigues sin interrupciones.'
        : 'Agrega un método de pago antes de que termine para seguir sin interrupciones.',
    ]
  return [
    ...common,
    'No se hacen más cobros.',
    'Para volver a usarla por completo, activa una licencia o escríbenos.',
  ]
}
