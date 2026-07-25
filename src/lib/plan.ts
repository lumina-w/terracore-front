const PROFESSIONAL_OR_ABOVE = ['PROFESIONAL', 'ENTERPRISE']

/**
 * The API returns `tenant.plan` in lowercase (`semilla`, `profesional`,
 * `enterprise`), so plan checks must normalise the casing before comparing.
 */
export function isProfessionalOrEnterprise(plan: string | null | undefined): boolean {
  return PROFESSIONAL_OR_ABOVE.includes((plan ?? '').toUpperCase())
}
