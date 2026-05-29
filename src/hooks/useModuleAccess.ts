import { useTenantStatus } from './useTenantStatus'

export type ModuleAccess = {
  animals: boolean
  supplies: boolean
  healthAnimals: boolean
  production: boolean
  dashboard: boolean
  tools: boolean
  finance: boolean
}

export function useModuleAccess(): ModuleAccess {
  const status = useTenantStatus()
  const plan = status?.plan ?? null

  return {
    animals: true,
    supplies: true,
    healthAnimals: true,
    production: true,
    dashboard: true,
    tools: plan === null || (['PROFESIONAL', 'ENTERPRISE'].includes(plan) && !(status?.is_trial ?? false)),
    finance: plan === null || plan === 'ENTERPRISE',
  }
}

export default useModuleAccess
