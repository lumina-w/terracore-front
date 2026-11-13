import { useDataSynced } from './useDataSynced'
import { useState, useEffect, useCallback } from 'react'
import { fetchWithAuth } from '@/services/auth'
import { TENANT_STATUS_CHANGED, type OperationType } from '@/lib/operation'
import type { PlanLimits } from '@/lib/plan'
import { readStatusCache, writeStatusCache } from '@/lib/statusCache'

// Shape of `back/billing/serializers.py::PaymentSerializer` — the backend
// never sent `{amount, currency, reference}`; that was never a real response.
export type Payment = {
  id: string
  amount_in_cents: number
  amount_cop: number
  status: 'pending' | 'approved' | 'declined' | 'error'
  wompi_reference: string
  period_start: string
  period_end: string
  created_at: string
}

export type BillingStatus = {
  plan: string
  /** See TenantStatus: rides on this endpoint because it decides the menu. */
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
  billing_status: 'trial' | 'active' | 'past_due' | 'cancelled'
  is_trial: boolean
  trial_ends_at: string | null
  trial_expired: boolean
  days_remaining: number | null
  /** True only for a card that can be charged (it has a Wompi payment source). */
  has_payment_method: boolean
  /**
   * A card saved before payment sources existed: it cannot be charged, so the
   * backend reports `has_payment_method: false` and asks for it to be entered
   * again. `last_four` and `card_brand` still say which card it is. Older
   * cached statuses lack the field.
   */
  payment_method_needs_update?: boolean
  last_four: string | null
  card_brand: string | null
  recent_payments: Payment[]
  next_billing_date: string | null
  active: boolean
  cancellation_requested_at: string | null
  cancellation_effective_at: string | null
  /** Seller code that brought the customer; the seller's name is never sent. */
  referral_code?: string | null
  /** True while the tenant has no code and no approved payment yet. */
  referral_editable?: boolean
}

export function useBilling() {
  // The last status this user saw, when it is the full answer: the menu knows
  // the plan before the request returns, and offline there is something to show.
  const [data, setData] = useState<BillingStatus | null>(() => {
    const cached = readStatusCache<BillingStatus>()
    return cached && Array.isArray(cached.recent_payments) ? cached : null
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetchWithAuth('/api/v1/billing/status/')
      if (!res.ok) throw new Error(String(res.status))
      const body: BillingStatus = await res.json()
      setData(body)
      writeStatusCache(body)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])
  useDataSynced(() => {
    void load()
  })

  useEffect(() => {
    const handler = () => load()
    window.addEventListener(TENANT_STATUS_CHANGED, handler)
    return () => window.removeEventListener(TENANT_STATUS_CHANGED, handler)
  }, [load])

  /**
   * PATCH /billing/status/ — admin only, the backend answers 403 otherwise and
   * 400 with a `detail` for a value outside the three choices. The row is
   * updated in place so the sidebar reacts without a second round trip.
   */
  const updateOperationType = useCallback(async (operationType: OperationType) => {
    const res = await fetchWithAuth('/api/v1/billing/status/', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation_type: operationType }),
    })
    if (!res.ok) {
      let message = String(res.status)
      try {
        const body = await res.json()
        if (typeof body?.detail === 'string') message = body.detail
      } catch {
        /* fall back to the status code */
      }
      throw new Error(message)
    }
    const body = await res.json()
    setData((prev) => (prev ? { ...prev, operation_type: body.operation_type } : prev))
    // Every useBilling/useTenantStatus call holds its own state, and the sidebar
    // reads a different instance than the Suscripción screen. Without this the
    // menu would keep the old operation type until the next full load.
    window.dispatchEvent(new Event(TENANT_STATUS_CHANGED))
    return body.operation_type as OperationType
  }, [])

  return { data, loading, error, refetch: load, updateOperationType }
}
