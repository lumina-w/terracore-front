import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useTrialGuard } from '@/hooks/useTrialGuard'

vi.mock('@/hooks/useTenantStatus', () => ({
  useTenantStatus: vi.fn(),
}))

import { useTenantStatus } from '@/hooks/useTenantStatus'

const BASE: Parameters<typeof useTenantStatus>[0] extends undefined
  ? never
  : ReturnType<typeof useTenantStatus> = {
  plan: 'trial',
  is_trial: true,
  trial_ends_at: null,
  trial_expired: false,
  days_remaining: 10,
  active: false,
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
