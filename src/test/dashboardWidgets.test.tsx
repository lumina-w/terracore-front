import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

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
import { FacilitySelector } from '@/components/layout/FacilitySelector'
import { SuppliesBarChart } from '@/components/dashboard/SuppliesBarChart'
import { RecentActivity } from '@/components/dashboard/RecentActivity'
import type { Facility } from '@/features/facilities/types'

const NORTH: Facility = {
  id: 'f-north',
  name: 'Finca Norte',
  type: 'farm',
  address: '',
  is_active: true,
  created_at: '2026-07-24T10:00:00Z',
}
// Two of them: below two facilities the picker (and the ScopeBadge that
// mirrors it) hides itself, so a single-facility fixture could not tell "no
// facility chosen" from "no choice to make".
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
})

afterEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

describe('SuppliesBarChart', () => {
  beforeEach(() => {
    vi.mocked(fetchWithAuth).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ categories: ['concentrado'], data: [12] }),
    } as Response)
    vi.mocked(fetchAllPages).mockResolvedValue([])
  })

  it('asks for the consolidated stats and batches when no facility is active', async () => {
    render(<SuppliesBarChart />, { wrapper })
    await waitFor(() => expect(fetchWithAuth).toHaveBeenCalled())
    expect(vi.mocked(fetchWithAuth).mock.calls[0][0]).toBe('/api/v1/inventory/supplies/stats/')
    await waitFor(() => expect(fetchAllPages).toHaveBeenCalled())
    expect(vi.mocked(fetchAllPages).mock.calls[0][0] as string).toMatch(
      /^\/api\/v1\/production\/batches\/\?date__gte=.+&date__lte=.+$/,
    )
  })

  it('appends the active facility to both the stats and the batches request', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    render(<SuppliesBarChart />, { wrapper })
    await waitFor(() => expect(fetchWithAuth).toHaveBeenCalled())
    expect(vi.mocked(fetchWithAuth).mock.calls[0][0]).toBe(
      '/api/v1/inventory/supplies/stats/?facility=f-north',
    )
    await waitFor(() => expect(fetchAllPages).toHaveBeenCalled())
    expect(vi.mocked(fetchAllPages).mock.calls[0][0] as string).toMatch(/facility=f-north$/)
  })

  it('fetches every page of batches instead of only the first', async () => {
    render(<SuppliesBarChart />, { wrapper })
    await waitFor(() => expect(fetchAllPages).toHaveBeenCalled())
    // fetchAllPages, not fetchWithAuth, is what walks `next` until exhausted;
    // asserting the batches url went through it is what pins this down.
    expect(vi.mocked(fetchAllPages)).toHaveBeenCalledTimes(1)
  })

  it('re-fetches both sources when the active facility changes', async () => {
    render(
      <>
        <FacilitySelector />
        <SuppliesBarChart />
      </>,
      { wrapper },
    )
    await waitFor(() => expect(fetchWithAuth).toHaveBeenCalledTimes(1))
    expect(vi.mocked(fetchWithAuth).mock.calls[0][0]).toBe('/api/v1/inventory/supplies/stats/')

    await act(async () => {
      await userEvent.selectOptions(screen.getByLabelText('Sede activa'), NORTH.id)
    })

    await waitFor(() => expect(fetchWithAuth).toHaveBeenCalledTimes(2))
    expect(vi.mocked(fetchWithAuth).mock.calls[1][0]).toBe(
      '/api/v1/inventory/supplies/stats/?facility=f-north',
    )
    expect(vi.mocked(fetchAllPages)).toHaveBeenCalledTimes(2)
    expect(vi.mocked(fetchAllPages).mock.calls[1][0] as string).toMatch(/facility=f-north$/)
  })
})

describe('RecentActivity', () => {
  beforeEach(() => {
    vi.mocked(fetchWithAuth).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        count: 1,
        notifications: [
          {
            id: 'n-1',
            type: 'animal_created',
            message: 'Se registró un nuevo animal',
            read: false,
            created_at: new Date().toISOString(),
            actor: null,
            metadata: {},
          },
        ],
      }),
    } as Response)
  })

  it('always shows "Todas las sedes", even with a facility active', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    render(<RecentActivity />, { wrapper })
    await screen.findByText('Se registró un nuevo animal')
    expect(screen.getByText('Todas las sedes')).toBeInTheDocument()
    expect(screen.queryByText('Finca Norte · Finca')).toBeNull()
  })

  it('renders the notification list from the {notifications: [...]} shape', async () => {
    render(<RecentActivity />, { wrapper })
    expect(await screen.findByText('Se registró un nuevo animal')).toBeInTheDocument()
    expect(vi.mocked(fetchWithAuth).mock.calls[0][0]).toBe('/api/v1/notifications/?global=true')
  })
})
