import { useTenantStatus } from './useTenantStatus'

export function useTrialGuard() {
  const status = useTenantStatus()
  const isBlocked = !!(status?.trial_expired && !status?.active)
  return { isBlocked, status }
}
