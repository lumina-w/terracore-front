import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

vi.mock('@/context/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('@/hooks/useFacilities', () => ({ useFacilities: vi.fn() }))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
}))

import { useAuth } from '@/context/auth-context'
import { useFacilities } from '@/hooks/useFacilities'
import { fetchAllPages, fetchWithAuth } from '@/services/auth'
import { FacilityProvider } from '@/context/facility-context'
import { useFinanceSummary, useLoteCosts, useFinanceStatements } from '@/hooks/useFinance'
import { isFacilityScoped, FINANCE_TABS } from '@/features/finance/tabs'
import type { Facility } from '@/features/facilities/types'

const NORTH: Facility = {
  id: 'f-north', name: 'Finca Norte', type: 'farm', address: '', is_active: true,
  created_at: '2026-07-24T10:00:00Z',
}

const STORAGE_KEY = 'tc_active_facility'

function wrapper({ children }: { children: React.ReactNode }) {
  return <FacilityProvider>{children}</FacilityProvider>
}

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue({
    token: 'tok', login: vi.fn(), logout: vi.fn(), authReady: true,
    mustChangePassword: false, clearMustChangePassword: vi.fn(),
  } as unknown as ReturnType<typeof useAuth>)
  vi.mocked(useFacilities).mockReturnValue({
    facilities: [NORTH], loading: false, error: null,
    refetch: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(),
  } as unknown as ReturnType<typeof useFacilities>)
  vi.mocked(fetchAllPages).mockResolvedValue([])
  vi.mocked(fetchWithAuth).mockResolvedValue({
    ok: true, status: 200, json: async () => ({ plan_level: 'enterprise', mes: 'julio' }),
  } as Response)
})

afterEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

describe('which finance tabs the backend can scope', () => {
  it('marks only the summary and lote costs as scoped', () => {
    const scoped = FINANCE_TABS.filter(t => t.facilityScoped).map(t => t.key)
    expect(scoped).toEqual(['resumen', 'rentabilidad'])
  })

  it('leaves statements, suppliers, purchases and losses unscoped', () => {
    // statements/ answers 400 when the param is sent; the supplier, purchase and
    // loss viewsets ignore it, so a request would return company-wide rows.
    expect(isFacilityScoped('historico')).toBe(false)
    expect(isFacilityScoped('proveedores')).toBe(false)
    expect(isFacilityScoped('compras')).toBe(false)
    expect(isFacilityScoped('perdidas')).toBe(false)
  })
})

describe('useFinanceSummary', () => {
  it('asks for the consolidated summary when no facility is active', async () => {
    renderHook(() => useFinanceSummary(), { wrapper })
    await waitFor(() => expect(fetchWithAuth).toHaveBeenCalled())
    expect(vi.mocked(fetchWithAuth).mock.calls[0][0]).toBe('/api/v1/finance/summary/')
  })

  it('appends the active facility', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    renderHook(() => useFinanceSummary(), { wrapper })
    await waitFor(() => expect(fetchWithAuth).toHaveBeenCalled())
    expect(vi.mocked(fetchWithAuth).mock.calls[0][0]).toBe(
      '/api/v1/finance/summary/?facility=f-north',
    )
  })
})

describe('useLoteCosts', () => {
  it('appends the active facility', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    renderHook(() => useLoteCosts(), { wrapper })
    await waitFor(() => expect(fetchAllPages).toHaveBeenCalled())
    expect(vi.mocked(fetchAllPages).mock.calls[0][0]).toBe(
      '/api/v1/finance/lote-costs/?facility=f-north',
    )
  })
})

describe('useFinanceStatements', () => {
  it('never sends the facility, since the endpoint answers 400 for it', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    renderHook(() => useFinanceStatements(), { wrapper })
    await waitFor(() => expect(fetchAllPages).toHaveBeenCalled())
    expect(vi.mocked(fetchAllPages).mock.calls[0][0]).toBe('/api/v1/finance/statements/')
  })
})
