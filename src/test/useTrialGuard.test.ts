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

  it('isBlocked=false when trial_expired but a paid subscription took over', () => {
    vi.mocked(useTenantStatus).mockReturnValue({
      ...BASE,
      billing_status: 'active',
      trial_expired: true,
      active: true,
    })
    const { result } = renderHook(() => useTrialGuard())
    expect(result.current.isBlocked).toBe(false)
  })

  it('isBlocked=true when the trial ended without a plan and the account is still active', () => {
    // Day 14 with no card: the backend keeps the account active, answers reads
    // and refuses writes (403 with billing_status "trial").
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, trial_expired: true, active: true })
    const { result } = renderHook(() => useTrialGuard())
    expect(result.current.isBlocked).toBe(true)
    expect(result.current.isReadOnly).toBe(false)
  })

  it('a failed charge is read-only, not blocked, so guards open the update-card modal', () => {
    vi.mocked(useTenantStatus).mockReturnValue({
      ...BASE,
      billing_status: 'past_due',
      is_trial: false,
      active: true,
      has_payment_method: true,
    })
    const { result } = renderHook(() => useTrialGuard())
    expect(result.current.isBlocked).toBe(false)
    expect(result.current.isReadOnly).toBe(true)
  })

  it('exposes status from useTenantStatus', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, days_remaining: 7 })
    const { result } = renderHook(() => useTrialGuard())
    expect(result.current.status?.days_remaining).toBe(7)
  })
})

describe('useTrialGuard needsCard', () => {
  const RUNNING = { ...BASE, active: true, trial_ends_at: '2026-10-14T15:00:00Z' }

  it('is true for a running trial with no card, dated or not', () => {
    // The trial runs from the signup, so it is dated from day one; an older
    // backend leaves it undated until the first card.
    vi.mocked(useTenantStatus).mockReturnValue(RUNNING)
    expect(renderHook(() => useTrialGuard()).result.current.needsCard).toBe(true)

    vi.mocked(useTenantStatus).mockReturnValue({ ...RUNNING, trial_ends_at: null })
    expect(renderHook(() => useTrialGuard()).result.current.needsCard).toBe(true)
  })

  it('is false once there is a card', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...RUNNING, has_payment_method: true })
    expect(renderHook(() => useTrialGuard()).result.current.needsCard).toBe(false)
  })

  it('is false when the trial is over: the account is read-only, not waiting to start', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...RUNNING, trial_expired: true })
    expect(renderHook(() => useTrialGuard()).result.current.needsCard).toBe(false)
  })

  it('is false for an account that cannot add a card because it is inactive', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...RUNNING, active: false })
    expect(renderHook(() => useTrialGuard()).result.current.needsCard).toBe(false)
  })
})
