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

  const plan = status.plan
  const isProfOrEnterprise = ['PROFESIONAL', 'ENTERPRISE'].includes(plan)

  return {
    animals: true,
    supplies: true,
    healthAnimals: true,
    production: true,
    dashboard: true,
    tools: isProfOrEnterprise && !status.is_trial,
    finance: isProfOrEnterprise,
    csvImport: isProfOrEnterprise && !status.is_trial,
  }
}

export default useModuleAccess
