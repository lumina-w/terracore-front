const PROFESSIONAL_OR_ABOVE = ['PROFESIONAL', 'ENTERPRISE']

/**
 * Shown when the export button is closed by the plan rather than by the role.
 * Same wording as `PLAN_BLOCKED_MSG` in PlanRoute, because it is the same
 * answer: the way out is an upgrade, not an administrator.
 */
export const EXPORT_PLAN_BLOCKED_MSG =
  'Exportar datos no está disponible en tu plan. Mejora a Profesional.'

/** Shown when the blocked user is a Colaborador, whose way out is an admin. */
export const EXPORT_ROLE_BLOCKED_MSG = 'Necesitás permiso del administrador para exportar datos.'

/**
 * Both rules used to answer with the role message, which reads as a lie to an
 * admin on Semilla: they hold every permission the message asks them to get.
 */
export function exportBlockedMessage(blockedBy: 'role' | 'plan' | null): string {
  return blockedBy === 'plan' ? EXPORT_PLAN_BLOCKED_MSG : EXPORT_ROLE_BLOCKED_MSG
}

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
