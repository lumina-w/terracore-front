import { useDataSynced } from './useDataSynced'
import { useState, useEffect, useCallback } from 'react'
import { fetchWithAuth } from '@/services/auth'
import { TENANT_STATUS_CHANGED, type OperationType } from '@/lib/operation'
import type { PlanLimits } from '@/lib/plan'
import { readStatusCache, writeStatusCache } from '@/lib/statusCache'

export type TenantStatus = {
  plan: string
  /**
   * What the tenant produces, which decides whether Animales and Cultivos are
   * on the menu. It rides on /billing/status/ rather than a route of its own
   * because that is the request the client already makes before painting the
   * sidebar, and a second one would only delay it.
   */
  operation_type: OperationType
  /** Caps and current use of users and facilities, served by the backend. */
  limits?: PlanLimits
  /** Whether the plan includes Herramientas; older cached statuses lack it. */
  tools_enabled?: boolean
  /** Caps of an Excel import, published by the backend (`lib/importFile.ts` reads them). */
  import_limits?: {
    max_file_bytes: number
    max_unpacked_bytes: number
    max_rows: number
    max_columns: number
  }
  billing_status: 'trial' | 'active' | 'past_due' | 'cancelled' | string
  is_trial: boolean
  trial_ends_at: string | null
  trial_expired: boolean
  days_remaining: number | null
  active: boolean
  has_payment_method: boolean
  next_billing_date: string | null
  /** See BillingStatus: older cached statuses lack both fields. */
  referral_code?: string | null
  referral_editable?: boolean
}

export function useTenantStatus() {
  // Starts from the last status this user saw, so the menu and the guards know
  // the plan on a cold start without a connection (and without a flash).
  const [status, setStatus] = useState<TenantStatus | null>(() => readStatusCache<TenantStatus>())

  const load = useCallback(() => {
    fetchWithAuth('/api/v1/billing/status/')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setStatus(data)
          writeStatusCache(data)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    load()
  }, [load])
  useDataSynced(load)

  // Keeps the route guards honest after the operation type changes: without it
  // OperationRoute would still be deciding from the value loaded at mount.
  useEffect(() => {
    const handler = () => load()
    window.addEventListener(TENANT_STATUS_CHANGED, handler)
    return () => window.removeEventListener(TENANT_STATUS_CHANGED, handler)
  }, [load])

  return status
}
