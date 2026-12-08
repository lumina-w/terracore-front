import { ApiError } from '@/lib/apiError'
import { readStatusCache } from '@/lib/statusCache'

const PROFESSIONAL_OR_ABOVE = ['PROFESIONAL', 'ENTERPRISE']

/**
 * Shown when a Colaborador taps export on a plan that sells it: the only way out
 * left is an administrator. Semilla gets `ExportLockedModal` instead.
 */
export const EXPORT_ROLE_BLOCKED_MSG = 'Necesitas permiso del administrador para exportar datos.'

/** Profesional is not purchasable yet; interested Semilla accounts join this form. */
export const PROFESSIONAL_WAITLIST_URL = 'https://forms.gle/qjXqNmwLxcF669iJ7'

/**
 * The API returns `tenant.plan` in lowercase (`semilla`, `profesional`,
 * `enterprise`), so plan checks must normalise the casing before comparing.
 */
export function isProfessionalOrEnterprise(plan: string | null | undefined): boolean {
  return PROFESSIONAL_OR_ABOVE.includes((plan ?? '').toUpperCase())
}

/**
 * The read-only Colaborador role is not sold on Semilla. Same rule as the
 * backend (`validate_role` in `accounts/serializers_users.py`), which rejects it
 * only when `tenant.plan` is `semilla`: a trial is gated by the plan being tried,
 * so a tenant trying Profesional can already pick it. A tenant that already has
 * Colaborador users keeps them when it drops to Semilla: this only decides
 * whether the role can still be picked for someone new.
 *
 * While the status is loading (`null`) the role stays available, so a slow
 * request does not flash the picker into a smaller list.
 */
export function allowsCollaboratorRole(status: { plan: string } | null): boolean {
  if (status === null) return true
  return status.plan.toLowerCase() !== 'semilla'
}

/** How many users each plan sells. `null` means the plan sets no cap. */
const USER_LIMIT: Record<string, number | null> = {
  SEMILLA: 5,
  PROFESIONAL: 10,
  ENTERPRISE: null,
}

/**
 * The user cap belongs to the plan alone, never to the trial: a tenant trying
 * Profesional is entitled to the ten users Profesional sells. It used to be
 * derived from `allowsCollaboratorRole`, which back then also closed every
 * trial, so every trial was capped at five.
 *
 * Returns `null` when there is no cap, when the status is still loading, and
 * when the plan is one this table does not know: staying optimistic keeps the
 * invite button enabled and leaves the decision to the backend, same as the
 * rest of the plan checks here.
 */
export function userLimitForPlan(status: { plan: string } | null): number | null {
  if (status === null) return null
  return USER_LIMIT[status.plan.toUpperCase()] ?? null
}

/**
 * How many facilities each plan sells. `null` means the plan sets no cap.
 * Mirrors `FACILITY_LIMITS` in `back/facilities/views.py`; exported (unlike
 * `USER_LIMIT`) because `planRecommendation.ts` used to hardcode these same
 * two numbers on its own.
 */
export const FACILITY_LIMIT: Record<string, number | null> = {
  SEMILLA: 1,
  PROFESIONAL: 5,
  ENTERPRISE: null,
}

/**
 * The facility cap for the plan being tried, same rule as `userLimitForPlan`:
 * gated by the plan under trial, not by the trial flag itself. `null` while
 * the status is loading or the plan is unknown, which leaves the "Nueva sede"
 * button enabled and the decision to the backend.
 */
export function facilityLimitForPlan(status: { plan: string } | null): number | null {
  if (status === null) return null
  return FACILITY_LIMIT[status.plan.toUpperCase()] ?? null
}

/**
 * Tooltip on the disabled "Nueva sede" button once the tenant is at its cap.
 * Only called for Semilla or Profesional, the two plans that have a cap to
 * hit; Enterprise sells no limit, so its button is never disabled.
 */
export function facilityLimitBlockedMessage(plan: string): string {
  return plan.toUpperCase() === 'SEMILLA'
    ? 'Mejora a Profesional para hasta 5 sedes.'
    : 'Mejora a Enterprise para sedes ilimitadas.'
}

/**
 * One cap as `GET /billing/status/` serves it in `limits`. `limit` and
 * `remaining` are `null` when the plan sets no cap (Enterprise); `next_plan` is
 * `null` when there is no plan above.
 */
export type PlanLimit = {
  limit: number | null
  used: number
  remaining: number | null
  reached: boolean
  next_plan: string | null
}

export type PlanLimitResource = 'users' | 'facilities'

export type PlanLimits = Record<PlanLimitResource, PlanLimit>

/**
 * The cap of one resource. The server's `limits` is the source of truth (it
 * counts what the backend will count and knows the next plan). A status saved
 * before the backend sent `limits` has none, so the plan table above answers
 * with the count the caller has; `null` while the status is still loading,
 * which leaves the button open and the decision to the backend.
 */
export function resolvePlanLimit(
  status: { plan: string; limits?: Partial<PlanLimits> | null } | null,
  resource: PlanLimitResource,
  fallbackUsed: number,
  /**
   * Count with what is on this device instead of the server's `used`: offline,
   * or with creations still waiting to sync, the served count is out of date
   * (it does not know about them) and the cap is checked against the last known
   * `limit` and the local count.
   */
  preferLocal = false,
): PlanLimit | null {
  if (status === null) return null
  const served = status.limits?.[resource]
  if (served && preferLocal && served.limit !== null) {
    return {
      ...served,
      used: fallbackUsed,
      remaining: Math.max(0, served.limit - fallbackUsed),
      reached: fallbackUsed >= served.limit,
    }
  }
  if (served) return served
  const limit = resource === 'users' ? userLimitForPlan(status) : facilityLimitForPlan(status)
  const next = nextPlanOf(status.plan)
  return {
    limit,
    used: fallbackUsed,
    remaining: limit === null ? null : Math.max(0, limit - fallbackUsed),
    reached: limit !== null && fallbackUsed >= limit,
    next_plan: next ? next.toLowerCase() : null,
  }
}

/** The plan one step up, or `null` on Enterprise (and on a plan this table does not know). */
/**
 * Whether a plan can be activated today (`sellable_plans` of `/billing/status/`, the
 * backend's `SELLABLE_PLANS`). Production opens only Semilla for now, so the offers
 * to move up are hidden instead of sending the user to a plan they cannot get. A
 * status from an older backend, with no list, keeps the offers.
 */
export function isPlanSellable(plan: string | null | undefined): boolean {
  const sellable = readStatusCache<{ sellable_plans?: string[] }>()?.sellable_plans
  if (!Array.isArray(sellable)) return true
  return sellable.some((p) => p.toLowerCase() === (plan ?? '').toLowerCase())
}

/** The plan to offer as an upgrade: the next one, only while it can be activated. */
export function upgradeOffer(next: string | null | undefined): string | null {
  return next && isPlanSellable(next) ? next : null
}

/** A plan can be announced without being available to activate or purchase. */
export function isPlanWaitlisted(plan: string | null | undefined): boolean {
  return (plan ?? '').toLowerCase() === 'profesional' && !isPlanSellable(plan)
}

export function nextPlanOf(plan: string | null | undefined): 'PROFESIONAL' | 'ENTERPRISE' | null {
  switch ((plan ?? '').toUpperCase()) {
    case 'SEMILLA':
      return 'PROFESIONAL'
    case 'PROFESIONAL':
      return 'ENTERPRISE'
    default:
      return null
  }
}

export const PLAN_DISPLAY_NAME: Record<string, string> = {
  SEMILLA: 'Semilla',
  PROFESIONAL: 'Profesional',
  ENTERPRISE: 'Enterprise',
}

/** What the 400 `plan_limit_reached` of a create (sede, usuario) carries. */
export type PlanLimitReached = {
  resource: PlanLimitResource | null
  nextPlan: string | null
  plan: string | null
  upgradeUrl: string | null
}

/**
 * Reads the stable `code` of the backend's plan cap error, not its text. Null
 * for any other error, so the caller falls back to its usual message.
 */
export function planLimitReached(error: unknown): PlanLimitReached | null {
  if (!(error instanceof ApiError) || error.status !== 400) return null
  const b = error.body
  if (typeof b !== 'object' || b === null) return null
  const body = b as Record<string, unknown>
  if (body.code !== 'plan_limit_reached') return null
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
  return {
    resource: body.resource === 'users' || body.resource === 'facilities' ? body.resource : null,
    nextPlan: str(body.next_plan),
    plan: str(body.plan),
    upgradeUrl: str(body.upgrade_url),
  }
}

/**
 * What each plan brings, in short, for the help tip next to the plan in the profile. Mirrors the
 * caps of `core/plan_limits.py` and the gates of the backend (Herramientas, export, Finanzas tabs).
 */
export const PLAN_HIGHLIGHTS: Record<string, readonly string[]> = {
  semilla: [
    'Hasta 5 usuarios (Administrador y Operario)',
    '1 sede',
    'Animales, Cultivos, Insumos, Producción y Salud animal',
    'Finanzas: ingresos, gastos y utilidad',
    'Funciona sin conexión',
  ],
  profesional: [
    'Todo lo de Semilla',
    'Hasta 10 usuarios y el rol Colaborador',
    'Hasta 5 sedes',
    'Herramientas',
    'Exportar a CSV (el administrador, sin aprobación)',
    'Compras, proveedores y rentabilidad por lote, animal y cultivo',
    'Registro de pérdidas en Finanzas',
  ],
  enterprise: [
    'Todo lo de Profesional',
    'Usuarios y sedes sin tope',
    'Costos fijos y variables en Finanzas',
  ],
}
