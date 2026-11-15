import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

vi.mock('@/context/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('@/hooks/useFacilities', () => ({ useFacilities: vi.fn() }))
vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('./liveQuery')).liveQueryModule())
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => true }))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  getStoredToken: () => null,
}))

import { useAuth } from '@/context/auth-context'
import { useFacilities } from '@/hooks/useFacilities'
import { fetchAllPages, fetchWithAuth } from '@/services/auth'
import { FacilityProvider } from '@/context/facility-context'
import { db } from '@/lib/db'
import { resetFakeDb, type FakeDb } from './fakeDexie'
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
const fake = db as unknown as FakeDb

function wrapper({ children }: { children: React.ReactNode }) {
  return <FacilityProvider>{children}</FacilityProvider>
}

beforeEach(() => {
  resetFakeDb(fake)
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
  it('scopes the summary, the money records, lote costs and losses', () => {
    const scoped = FINANCE_TABS.filter((t) => t.facilityScoped).map((t) => t.key)
    expect(scoped).toEqual([
      'resumen',
      'ventas',
      'gastos',
      'compras',
      'personal',
      'historico',
      'rentabilidad',
      'perdidas',
    ])
  })

  it('leaves only suppliers unscoped', () => {
    // suppliers/ ignores the param on purpose: a supplier is contracted
    // company-wide, and the facility of a purchase lives on the purchase.
    // statements/ takes it since the history is also saved per facility.
    expect(isFacilityScoped('historico')).toBe(true)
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
    await waitFor(() => expect(fetchWithAuth).toHaveBeenCalled())
    expect(vi.mocked(fetchWithAuth).mock.calls[0][0]).toBe(
      '/api/v1/finance/batch-costs/?facility=f-north',
    )
  })
})

describe('useFinanceStatements', () => {
  it('asks for the consolidated history when no facility is active', async () => {
    renderHook(() => useFinanceStatements(), { wrapper })
    await waitFor(() => expect(fetchWithAuth).toHaveBeenCalled())
    expect(vi.mocked(fetchWithAuth).mock.calls[0][0]).toBe('/api/v1/finance/statements/')
  })

  it('appends the active facility, since the history is also saved per facility', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    renderHook(() => useFinanceStatements(), { wrapper })
    await waitFor(() => expect(fetchWithAuth).toHaveBeenCalled())
    expect(vi.mocked(fetchWithAuth).mock.calls[0][0]).toBe(
      '/api/v1/finance/statements/?facility=f-north',
    )
  })
})

// Purchases, losses and suppliers are synced models now: they are read from
// Dexie, cut with `scopedToFacility` (a record with no facility only counts in
// the consolidated view), and written through the outbox when offline.

function purchaseRow(id: string, facility: string | null, over: Record<string, unknown> = {}) {
  return {
    id,
    supplier: 's-1',
    facility,
    date: '2026-07-25',
    invoice_number: '',
    status: 'pendiente',
    total_amount: '10.00',
    notes: '',
    items: [],
    version: 1,
    deleted_at: null,
    _dirty: false,
    ...over,
  }
}

function lossRow(id: string, facility: string | null) {
  return {
    id,
    cause: 'otro',
    facility,
    description: '',
    estimated_value: '10.00',
    occurred_at: '2026-07-25',
    animal: null,
    batch: null,
    supply: null,
    quantity: null,
    created_at: '2026-07-25T00:00:00Z',
    version: 1,
    deleted_at: null,
    _dirty: false,
  }
}

describe('usePurchases', () => {
  const DRAFT = {
    supplier: 's-1',
    date: '2026-07-25',
    invoiceNumber: '',
    status: 'pendiente' as const,
    notes: '',
    items: [{ supply: null, description: 'Sal', quantity: 2, unitCost: 5, subtotal: 0 }],
  }

  it('lists only the purchases of the facility on screen', async () => {
    await fake.purchases.put(purchaseRow('p-n', NORTH.id))
    await fake.purchases.put(purchaseRow('p-s', SOUTH.id))
    await fake.purchases.put(purchaseRow('p-0', null))
    localStorage.setItem(STORAGE_KEY, NORTH.id)

    const { result } = renderHook(() => usePurchases(), { wrapper })

    await waitFor(() => expect(result.current.purchases.map((p) => p.id)).toEqual(['p-n']))
  })

  it('keeps every record in the consolidated view', async () => {
    await fake.purchases.put(purchaseRow('p-n', NORTH.id))
    await fake.purchases.put(purchaseRow('p-0', null))

    const { result } = renderHook(() => usePurchases(), { wrapper })

    await waitFor(() => expect(result.current.purchases).toHaveLength(2))
  })

  it('stamps the active facility on a purchase created without one', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    vi.mocked(fetchWithAuth).mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => purchaseRow('srv-1', NORTH.id),
    } as Response)

    const { result } = renderHook(() => usePurchases(), { wrapper })
    await act(async () => {
      await result.current.create({ ...DRAFT, facility: null })
    })

    const body = JSON.parse(vi.mocked(fetchWithAuth).mock.calls.at(-1)![1]!.body as string)
    expect(body.facility).toBe('f-north')
  })

  it('keeps the facility the caller chose', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    vi.mocked(fetchWithAuth).mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => purchaseRow('srv-1', 'f-other'),
    } as Response)

    const { result } = renderHook(() => usePurchases(), { wrapper })
    await act(async () => {
      await result.current.create({ ...DRAFT, facility: 'f-other' })
    })

    const body = JSON.parse(vi.mocked(fetchWithAuth).mock.calls.at(-1)![1]!.body as string)
    expect(body.facility).toBe('f-other')
  })

  it('does not list a purchase created for another facility in the scoped list', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    vi.mocked(fetchWithAuth).mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => purchaseRow('srv-1', SOUTH.id),
    } as Response)

    const { result } = renderHook(() => usePurchases(), { wrapper })
    await act(async () => {
      await result.current.create({ ...DRAFT, facility: SOUTH.id })
    })
    expect(result.current.purchases).toEqual([])
  })

  it('lists a purchase created for the active facility', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    vi.mocked(fetchWithAuth).mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => purchaseRow('srv-1', NORTH.id),
    } as Response)

    const { result } = renderHook(() => usePurchases(), { wrapper })
    await act(async () => {
      await result.current.create({ ...DRAFT, facility: NORTH.id })
    })
    await waitFor(() => expect(result.current.purchases.map((p) => p.id)).toEqual(['srv-1']))
  })
})

describe('useLosses', () => {
  it('lists only the losses of the facility on screen', async () => {
    await fake.losses.put(lossRow('l-n', NORTH.id))
    await fake.losses.put(lossRow('l-s', SOUTH.id))
    localStorage.setItem(STORAGE_KEY, NORTH.id)

    const { result } = renderHook(() => useLosses(), { wrapper })

    await waitFor(() => expect(result.current.losses.map((l) => l.id)).toEqual(['l-n']))
  })

  it('drops a loss moved to another facility from the scoped list', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    await fake.losses.put(lossRow('l-1', NORTH.id))
    vi.mocked(fetchWithAuth).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ...lossRow('l-1', SOUTH.id) }),
    } as Response)

    const { result } = renderHook(() => useLosses(), { wrapper })
    await waitFor(() => expect(result.current.losses).toHaveLength(1))
    await act(async () => {
      await result.current.update('l-1', {
        cause: 'otro',
        facility: SOUTH.id,
        description: '',
        estimatedValue: 10,
        occurredAt: '2026-07-25',
        animal: null,
        batch: null,
        supply: null,
        quantity: null,
      })
    })
    await waitFor(() => expect(result.current.losses).toEqual([]))
  })
})

describe('useSuppliers', () => {
  it('shows every supplier whatever the facility: the catalogue is company-wide', async () => {
    await fake.suppliers.put({
      id: 's-1',
      name: 'Agro SA',
      nit: '',
      contact_name: '',
      phone: '',
      email: '',
      address: '',
      notes: '',
      is_active: true,
      created_at: '2026-07-01T00:00:00Z',
      deleted_at: null,
    })
    localStorage.setItem(STORAGE_KEY, NORTH.id)

    const { result } = renderHook(() => useSuppliers(), { wrapper })

    await waitFor(() => expect(result.current.suppliers.map((s) => s.name)).toEqual(['Agro SA']))
    expect(fetchWithAuth).not.toHaveBeenCalled()
  })
})
