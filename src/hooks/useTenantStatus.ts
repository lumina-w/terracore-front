import { useState, useEffect, useCallback } from 'react'
import { fetchWithAuth } from '@/services/auth'
import { TENANT_STATUS_CHANGED, type OperationType } from '@/lib/operation'

export type TenantStatus = {
  plan: string
  /**
   * What the tenant produces, which decides whether Animales and Cultivos are
   * on the menu. It rides on /billing/status/ rather than a route of its own
   * because that is the request the client already makes before painting the
   * sidebar, and a second one would only delay it.
   */
  operation_type: OperationType
  billing_status: 'trial' | 'active' | 'past_due' | 'cancelled' | string
  is_trial: boolean
  trial_ends_at: string | null
  trial_expired: boolean
  days_remaining: number | null
  active: boolean
  has_payment_method: boolean
  next_billing_date: string | null
}

export function useTenantStatus() {
  const [status, setStatus] = useState<TenantStatus | null>(null)

  const load = useCallback(() => {
    fetchWithAuth('/api/v1/billing/status/')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setStatus(data)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // Keeps the route guards honest after the operation type changes: without it
  // OperationRoute would still be deciding from the value loaded at mount.
  useEffect(() => {
    const handler = () => load()
    window.addEventListener(TENANT_STATUS_CHANGED, handler)
    return () => window.removeEventListener(TENANT_STATUS_CHANGED, handler)
  }, [load])

  return status
}
