import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

vi.mock('@/hooks/useTenantStatus', () => ({
  useTenantStatus: vi.fn(),
}))

import { useTenantStatus } from '@/hooks/useTenantStatus'
import { useRole } from '@/hooks/useRole'
import type { TenantStatus } from '@/hooks/useTenantStatus'

const BASE: TenantStatus = {
  plan: 'profesional',
  operation_type: 'mixta',
  billing_status: 'active',
  is_trial: false,
  trial_ends_at: null,
  trial_expired: false,
  days_remaining: null,
  active: true,
  has_payment_method: true,
  next_billing_date: null,
}

function setToken(role: string) {
  const payload = btoa(JSON.stringify({ role, user_id: 7, username: 'ana@terracore.co' }))
  localStorage.setItem('tc_access', `header.${payload}.signature`)
}

describe('useRole', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE })
  })

  it('canExport: admin on profesional', () => {
    setToken('admin')
    const { result } = renderHook(() => useRole())
    expect(result.current.canExport).toBe(true)
  })

  it('canExport: admin on enterprise', () => {
    setToken('admin')
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'enterprise' })
    const { result } = renderHook(() => useRole())
    expect(result.current.canExport).toBe(true)
  })

  it('canExport: false for admin on semilla, the backend answers 403', () => {
    setToken('admin')
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'semilla' })
    const { result } = renderHook(() => useRole())
    expect(result.current.canExport).toBe(false)
  })

  it('canExport: true during the trial of profesional, the plan being tried decides', () => {
    setToken('admin')
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, is_trial: true })
    const { result } = renderHook(() => useRole())
    expect(result.current.canExport).toBe(true)
    expect(result.current.exportBlockedBy).toBeNull()
  })

  it('canExport: false during the trial of semilla, because semilla lacks it', () => {
    setToken('admin')
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'semilla', is_trial: true })
    const { result } = renderHook(() => useRole())
    expect(result.current.canExport).toBe(false)
    expect(result.current.exportBlockedBy).toBe('plan')
  })

  it('exportBlockedBy: the role wins when both rules block', () => {
    setToken('readonly')
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'semilla' })
    const { result } = renderHook(() => useRole())
    expect(result.current.exportBlockedBy).toBe('role')
  })

  it('canExport: false for readonly on profesional', () => {
    setToken('readonly')
    const { result } = renderHook(() => useRole())
    expect(result.current.canExport).toBe(false)
  })

  it('canExport: optimistic while the status is still loading', () => {
    setToken('operator')
    vi.mocked(useTenantStatus).mockReturnValue(null)
    const { result } = renderHook(() => useRole())
    expect(result.current.canExport).toBe(true)
  })

  it('plan comparison ignores casing', () => {
    setToken('operator')
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'PROFESIONAL' })
    const { result } = renderHook(() => useRole())
    expect(result.current.canExport).toBe(true)
  })

  it('role flags stay driven by the token', () => {
    setToken('operator')
    const { result } = renderHook(() => useRole())
    expect(result.current.role).toBe('operator')
    expect(result.current.isAdmin).toBe(false)
    expect(result.current.canWrite).toBe(true)
    expect(result.current.canDelete).toBe(false)
    expect(result.current.currentUserName).toBe('ana')
    expect(result.current.currentUserId).toBe('7')
  })
})
