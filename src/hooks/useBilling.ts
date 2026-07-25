import { useState, useEffect, useCallback } from 'react'
import { fetchWithAuth } from '@/services/auth'

export type Payment = {
  id: string
  amount: number
  currency: string
  status: 'approved' | 'declined' | 'pending'
  created_at: string
  reference?: string
}

export type BillingStatus = {
  plan: string
  billing_status: 'trial' | 'active' | 'past_due' | 'cancelled'
  is_trial: boolean
  trial_ends_at: string | null
  trial_expired: boolean
  days_remaining: number | null
  has_payment_method: boolean
  last_four: string | null
  card_brand: string | null
  recent_payments: Payment[]
  next_billing_date: string | null
  active: boolean
  cancellation_requested_at: string | null
  cancellation_effective_at: string | null
}

export function useBilling() {
  const [data, setData] = useState<BillingStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetchWithAuth('/api/v1/billing/status/')
      if (!res.ok) throw new Error(String(res.status))
      setData(await res.json())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  return { data, loading, error, refetch: load }
}
