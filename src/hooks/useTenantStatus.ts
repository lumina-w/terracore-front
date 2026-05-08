import { useState, useEffect } from 'react'
import { getAuthHeader } from '@/services/auth'

export type TenantStatus = {
  plan: string
  is_trial: boolean
  trial_ends_at: string | null
  trial_expired: boolean
  days_remaining: number | null
  active: boolean
}

export function useTenantStatus() {
  const [status, setStatus] = useState<TenantStatus | null>(null)

  useEffect(() => {
    fetch('/api/v1/billing/status/', { headers: getAuthHeader() })
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data) setStatus(data) })
      .catch(() => {})
  }, [])

  return status
}
