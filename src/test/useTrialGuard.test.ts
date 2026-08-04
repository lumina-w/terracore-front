import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import type { TenantStatus } from '@/hooks/useTenantStatus'

vi.mock('@/hooks/useTenantStatus', () => ({
  useTenantStatus: vi.fn(),
}))

import { useTenantStatus } from '@/hooks/useTenantStatus'

const BASE: TenantStatus = {
  plan: 'trial',
  operation_type: 'mixta',
  billing_status: 'trial',
  is_trial: true,
  trial_ends_at: null,
  trial_expired: false,
  days_remaining: 10,
  active: false,
  has_payment_method: false,
  next_billing_date: null,
}

describe('useTrialGuard', () => {
  it('isBlocked=false when status is null', () => {
    vi.mocked(useTenantStatus).mockReturnValue(null)
    const { result } = renderHook(() => useTrialGuard())
    expect(result.current.isBlocked).toBe(false)
  })

  it('isBlocked=false when trial not expired', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, trial_expired: false, active: false })
    const { result } = renderHook(() => useTrialGuard())
    expect(result.current.isBlocked).toBe(false)
  })

  it('isBlocked=true when trial_expired and subscription not active', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, trial_expired: true, active: false })
    const { result } = renderHook(() => useTrialGuard())
    expect(result.current.isBlocked).toBe(true)
  })

  it('isBlocked=false when trial_expired but subscription active', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, trial_expired: true, active: true })
    const { result } = renderHook(() => useTrialGuard())
    expect(result.current.isBlocked).toBe(false)
  })

  it('exposes status from useTenantStatus', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, days_remaining: 7 })
    const { result } = renderHook(() => useTrialGuard())
    expect(result.current.status?.days_remaining).toBe(7)
  })
})
