import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

vi.mock('@/hooks/useTenantStatus', () => ({
  useTenantStatus: vi.fn(),
}))

import { useTenantStatus } from '@/hooks/useTenantStatus'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import type { TenantStatus } from '@/hooks/useTenantStatus'

const BASE: TenantStatus = {
  plan: 'SEMILLA',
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

describe('useModuleAccess', () => {
  it('test_module_access_semilla: tools=false, finance=true', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'SEMILLA' })
    const { result } = renderHook(() => useModuleAccess())
    expect(result.current.tools).toBe(false)
    expect(result.current.finance).toBe(true)
  })

  // Sedes has no plan gate on the backend (FACILITY_LIMITS in
  // back/facilities/views.py sells every plan at least one facility), so
  // facilities is always true, unlike tools and csvExport below. What the
  // plan still decides is the count cap, in FACILITY_LIMIT (lib/plan.ts),
  // covered by plan.test.ts and facilitiesPage.test.tsx, not here.
  it('facilities: true on every plan, including semilla', () => {
    for (const plan of [
      'SEMILLA',
      'TRIAL',
      'PROFESIONAL',
      'ENTERPRISE',
      'profesional',
      'semilla',
    ]) {
      vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan })
      expect(renderHook(() => useModuleAccess()).result.current.facilities).toBe(true)
    }
  })

  it('facilities: true whatever plan is under trial, semilla included', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'semilla', is_trial: true })
    expect(renderHook(() => useModuleAccess()).result.current.facilities).toBe(true)
  })

  it('finance and csvImport are open to every plan', () => {
    for (const plan of ['SEMILLA', 'TRIAL', 'PROFESIONAL', 'ENTERPRISE']) {
      vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan })
      const { result } = renderHook(() => useModuleAccess())
      expect(result.current.finance).toBe(true)
      expect(result.current.csvImport).toBe(true)
    }
  })

  it('csvExport: false on semilla, which buys import but not export', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'SEMILLA' })
    const { result } = renderHook(() => useModuleAccess())
    expect(result.current.csvExport).toBe(false)
    expect(result.current.csvImport).toBe(true)
  })

  it('csvExport: true on profesional and enterprise', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'PROFESIONAL' })
    expect(renderHook(() => useModuleAccess()).result.current.csvExport).toBe(true)

    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'ENTERPRISE' })
    expect(renderHook(() => useModuleAccess()).result.current.csvExport).toBe(true)
  })

  it('csvExport: matches the lowercase plan the API actually returns', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'profesional' })
    expect(renderHook(() => useModuleAccess()).result.current.csvExport).toBe(true)

    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'semilla' })
    expect(renderHook(() => useModuleAccess()).result.current.csvExport).toBe(false)
  })

  it('csvExport: follows the plan under trial, not the trial itself', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'profesional', is_trial: true })
    expect(renderHook(() => useModuleAccess()).result.current.csvExport).toBe(true)

    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'semilla', is_trial: true })
    expect(renderHook(() => useModuleAccess()).result.current.csvExport).toBe(false)
  })

  it('csvExport: closed while the plan is unknown, it is a plan feature', () => {
    vi.mocked(useTenantStatus).mockReturnValue(null)
    expect(renderHook(() => useModuleAccess()).result.current.csvExport).toBe(false)
  })

  it('test_module_access_semilla: base modules always true', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'SEMILLA' })
    const { result } = renderHook(() => useModuleAccess())
    expect(result.current.animals).toBe(true)
    expect(result.current.supplies).toBe(true)
    expect(result.current.healthAnimals).toBe(true)
    expect(result.current.production).toBe(true)
    expect(result.current.dashboard).toBe(true)
  })

  it('test_module_access_profesional: tools=true', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'PROFESIONAL' })
    const { result } = renderHook(() => useModuleAccess())
    expect(result.current.tools).toBe(true)
    expect(result.current.finance).toBe(true)
  })

  it('test_module_access_enterprise: tools=true', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'ENTERPRISE' })
    const { result } = renderHook(() => useModuleAccess())
    expect(result.current.tools).toBe(true)
  })

  it('tools: matches the lowercase plan the API actually returns', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'profesional' })
    expect(renderHook(() => useModuleAccess()).result.current.tools).toBe(true)

    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'enterprise' })
    expect(renderHook(() => useModuleAccess()).result.current.tools).toBe(true)

    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'semilla' })
    expect(renderHook(() => useModuleAccess()).result.current.tools).toBe(false)
  })

  it('tools: true during the trial of profesional, the plan being tried decides', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'profesional', is_trial: true })
    const { result } = renderHook(() => useModuleAccess())
    expect(result.current.tools).toBe(true)
  })

  it('tools: false during the trial of semilla, because semilla lacks it', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'semilla', is_trial: true })
    const { result } = renderHook(() => useModuleAccess())
    expect(result.current.tools).toBe(false)
  })

  it('plan unknown (loading, or offline with nothing saved): the plan modules stay closed', () => {
    vi.mocked(useTenantStatus).mockReturnValue(null)
    const { result } = renderHook(() => useModuleAccess())
    // Herramientas is sold from Profesional: guessing "open" showed it to a
    // Semilla tenant that opened the app without a connection.
    expect(result.current.tools).toBe(false)
    expect(result.current.planKnown).toBe(false)
    expect(result.current.finance).toBe(true)
    expect(result.current.facilities).toBe(true)
    expect(result.current.animals).toBe(true)
    expect(result.current.crops).toBe(true)
  })

  it('TRIAL plan: tools=false', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'TRIAL' })
    const { result } = renderHook(() => useModuleAccess())
    expect(result.current.tools).toBe(false)
  })
})
