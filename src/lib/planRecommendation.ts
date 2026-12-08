import { FACILITY_LIMIT } from '@/lib/plan'

// The ceilings each plan sells, mirrored from the landing. Profesional was read
// here as 15 users and 3 sites, neither of which is on sale any more.
const SEMILLA_MAX_USERS = 5
const PROFESIONAL_MAX_USERS = 10
// Sites read from FACILITY_LIMIT instead of a second hardcoded 1/5: this file
// and `lib/plan.ts` used to each keep their own copy of the same two numbers.
const SEMILLA_MAX_SITES = FACILITY_LIMIT.SEMILLA ?? 1
const PROFESIONAL_MAX_SITES = FACILITY_LIMIT.PROFESIONAL ?? 5

/**
 * The smallest plan the usage fits in. Both ceilings have to hold at once:
 * going over either one is enough to need the next plan up, so twelve users
 * across two sites is Enterprise even though those two sites fit Profesional.
 *
 * The sites side used to be checked only against `=== 1`, which sent every
 * tenant with two or three sites straight to Enterprise, and read a tenant with
 * no facility registered yet as if it had outgrown every plan.
 */
export function recommendPlanByUsage(users: number, sites: number): string {
  if (users <= SEMILLA_MAX_USERS && sites <= SEMILLA_MAX_SITES) return 'SEMILLA'
  if (users <= PROFESIONAL_MAX_USERS && sites <= PROFESIONAL_MAX_SITES) return 'PROFESIONAL'
  return 'ENTERPRISE'
}

const PLAN_DETAILS: Record<string, { sedes: string; usuarios: string }> = {
  SEMILLA: { sedes: '1 sede', usuarios: 'hasta 5 usuarios' },
  PROFESIONAL: { sedes: '5 sedes', usuarios: 'hasta 10 usuarios' },
  ENTERPRISE: { sedes: 'ilimitadas', usuarios: 'usuarios ilimitados' },
}

export function getPlanDetails(plan: string) {
  return PLAN_DETAILS[plan] ?? PLAN_DETAILS['PROFESIONAL']
}
