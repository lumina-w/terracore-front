import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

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
import {
  useFinanceSummary,
  useLoteCosts,
  useFinanceStatements,
  useLosses,
  usePurchases,
  useSuppliers,
} from '@/hooks/useFinance'
import { isFacilityScoped, FINANCE_TABS } from '@/features/finance/tabs'
import type { Facility } from '@/features/facilities/types'

const NORTH: Facility = {
  id: 'f-north',
  name: 'Finca Norte',
  type: 'farm',
  address: '',
  is_active: true,
  created_at: '2026-07-24T10:00:00Z',
}
// Two of them, because a single facility leaves nothing to scope: the provider
// clears the stored id rather than keep a filter the hidden picker cannot undo.
const SOUTH: Facility = { ...NORTH, id: 'f-south', name: 'Finca Sur', type: 'pen' }

const STORAGE_KEY = 'tc_active_facility'

function wrapper({ children }: { children: React.ReactNode }) {
  return <FacilityProvider>{children}</FacilityProvider>
}

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue({
    token: 'tok',
    login: vi.fn(),
    logout: vi.fn(),
    authReady: true,
    mustChangePassword: false,
    clearMustChangePassword: vi.fn(),
  } as unknown as ReturnType<typeof useAuth>)
  vi.mocked(useFacilities).mockReturnValue({
    facilities: [NORTH, SOUTH],
    loading: false,
    error: null,
    refetch: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  } as unknown as ReturnType<typeof useFacilities>)
  vi.mocked(fetchAllPages).mockResolvedValue([])
  vi.mocked(fetchWithAuth).mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ plan_level: 'enterprise', mes: 'julio' }),
  } as Response)
})

afterEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

describe('which finance tabs the backend can scope', () => {
  it('scopes the summary, lote costs, purchases and losses', () => {
    const scoped = FINANCE_TABS.filter((t) => t.facilityScoped).map((t) => t.key)
    expect(scoped).toEqual(['resumen', 'rentabilidad', 'compras', 'perdidas'])
  })

  it('leaves statements and suppliers unscoped', () => {
    // statements/ answers 400 when the param is sent. suppliers/ ignores it on
    // purpose: a supplier is contracted company-wide, and the facility of a
    // purchase lives on the purchase.
    expect(isFacilityScoped('historico')).toBe(false)
    expect(isFacilityScoped('proveedores')).toBe(false)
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
      '/api/v1/finance/batch-costs/?facility=f-north',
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

describe('usePurchases', () => {
  it('appends the active facility', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    renderHook(() => usePurchases(), { wrapper })
    await waitFor(() => expect(fetchAllPages).toHaveBeenCalled())
    expect(vi.mocked(fetchAllPages).mock.calls[0][0]).toBe(
      '/api/v1/finance/purchases/?facility=f-north',
    )
  })

  it('stamps the active facility on a purchase created without one', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    vi.mocked(fetchWithAuth).mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ id: 'p-1', items: [] }),
    } as Response)

    const { result } = renderHook(() => usePurchases(), { wrapper })
    await waitFor(() => expect(fetchAllPages).toHaveBeenCalled())
    await act(async () => {
      await result.current.create({
        supplier: 's-1',
        facility: null,
        date: '2026-07-25',
        invoiceNumber: '',
        status: 'pendiente',
        notes: '',
        items: [],
      })
    })

    const body = JSON.parse(vi.mocked(fetchWithAuth).mock.calls.at(-1)![1]!.body as string)
    expect(body.facility).toBe('f-north')
  })

  it('keeps the facility the caller chose', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    vi.mocked(fetchWithAuth).mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ id: 'p-1', items: [] }),
    } as Response)

    const { result } = renderHook(() => usePurchases(), { wrapper })
    await waitFor(() => expect(fetchAllPages).toHaveBeenCalled())
    await act(async () => {
      await result.current.create({
        supplier: 's-1',
        facility: 'f-other',
        date: '2026-07-25',
        invoiceNumber: '',
        status: 'pendiente',
        notes: '',
        items: [],
      })
    })

    const body = JSON.parse(vi.mocked(fetchWithAuth).mock.calls.at(-1)![1]!.body as string)
    expect(body.facility).toBe('f-other')
  })
})

describe('useLosses', () => {
  it('appends the active facility', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    renderHook(() => useLosses(), { wrapper })
    await waitFor(() => expect(fetchAllPages).toHaveBeenCalled())
    expect(vi.mocked(fetchAllPages).mock.calls[0][0]).toBe(
      '/api/v1/finance/losses/?facility=f-north',
    )
  })
})

describe('useSuppliers', () => {
  it('never sends the facility: the catalogue is company-wide', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    renderHook(() => useSuppliers(), { wrapper })
    await waitFor(() => expect(fetchAllPages).toHaveBeenCalled())
    expect(vi.mocked(fetchAllPages).mock.calls[0][0]).toBe('/api/v1/finance/suppliers/')
  })
})
