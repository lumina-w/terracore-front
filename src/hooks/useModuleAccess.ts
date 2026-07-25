import { isProfessionalOrEnterprise } from '@/lib/plan'
import { useTenantStatus } from './useTenantStatus'

export type ModuleAccess = {
  animals: boolean
  supplies: boolean
  healthAnimals: boolean
  production: boolean
  dashboard: boolean
  tools: boolean
  finance: boolean
  csvImport: boolean
}

export function useModuleAccess(): ModuleAccess {
  const status = useTenantStatus()

  if (status === null) {
    return {
      animals: true,
      supplies: true,
      healthAnimals: true,
      production: true,
      dashboard: true,
      tools: true,
      finance: true,
      csvImport: true,
    }
  }

  const isProfOrEnterprise = isProfessionalOrEnterprise(status.plan)

  return {
    animals: true,
    supplies: true,
    healthAnimals: true,
    production: true,
    dashboard: true,
    tools: isProfOrEnterprise && !status.is_trial,
    // Finance and CSV import are open to every plan: the backend gates them by
    // role (IsAdminRole) and trims the payload by plan_level, so the frontend
    // hiding them only removed the part each plan is entitled to see.
    finance: true,
    csvImport: true,
  }
}

export default useModuleAccess
