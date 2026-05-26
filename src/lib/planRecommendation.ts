export function recommendPlanByUsage(users: number, sites: number): string {
  if (users <= 5 && sites === 1) return 'SEMILLA'
  if (users > 5 && users <= 15) return 'PROFESIONAL'
  return 'ENTERPRISE'
}

const PLAN_DETAILS: Record<string, { sedes: string; usuarios: string }> = {
  SEMILLA:     { sedes: '1 sede',         usuarios: 'hasta 5 usuarios' },
  PROFESIONAL: { sedes: '3 sedes',        usuarios: 'hasta 15 usuarios' },
  ENTERPRISE:  { sedes: 'ilimitadas',     usuarios: 'usuarios ilimitados' },
}

export function getPlanDetails(plan: string) {
  return PLAN_DETAILS[plan] ?? PLAN_DETAILS['PROFESIONAL']
}
