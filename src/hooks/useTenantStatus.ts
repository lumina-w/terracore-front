import { useState, useEffect } from 'react'
import { fetchWithAuth } from '@/services/auth'

export type TenantStatus = {
  plan: string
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

  useEffect(() => {
    fetchWithAuth('/api/v1/billing/status/')
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data) setStatus(data) })
      .catch(() => {})
  }, [])

  return status
}
