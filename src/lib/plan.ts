const PROFESSIONAL_OR_ABOVE = ['PROFESIONAL', 'ENTERPRISE']

/**
 * The API returns `tenant.plan` in lowercase (`semilla`, `profesional`,
 * `enterprise`), so plan checks must normalise the casing before comparing.
 */
export function isProfessionalOrEnterprise(plan: string | null | undefined): boolean {
  return PROFESSIONAL_OR_ABOVE.includes((plan ?? '').toUpperCase())
}

/**
 * The read-only Colaborador role is a Profesional/Enterprise feature. A tenant
 * that already has Colaborador users keeps them when it drops to Semilla: this
 * only decides whether the role can still be picked for someone new.
 *
 * While the status is loading (`null`) the role stays available, so a slow
 * request does not flash the picker into a smaller list.
 */
export function allowsCollaboratorRole(
  status: { plan: string; is_trial: boolean } | null,
): boolean {
  if (status === null) return true
  return !status.is_trial && isProfessionalOrEnterprise(status.plan)
}
