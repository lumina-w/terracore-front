import { useSyncExternalStore } from 'react'
import { isTenantInactive, subscribeTenantInactive } from '@/lib/tenantInactive'

/** True while the backend is refusing this account with `tenant_inactive`. */
export function useTenantInactive(): boolean {
  return useSyncExternalStore(subscribeTenantInactive, isTenantInactive, () => false)
}
