import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/context/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('@/hooks/useFacilities', () => ({ useFacilities: vi.fn() }))
vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('./liveQuery')).liveQueryModule())
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
}))

import { useAuth } from '@/context/auth-context'
import { useFacilities } from '@/hooks/useFacilities'
import { fetchWithAuth } from '@/services/auth'
import { db } from '@/lib/db'
import { resetFakeDb, type FakeDb } from './fakeDexie'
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
})

afterEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

function supply(id: string, facility: string | null, category: string, quantity: string) {
  return { id, name: id, category, quantity, facility, deleted_at: null }
}

function batch(id: string, facility: string | null, date: string) {
  return {
    id,
    batch_code: id,
    date,
    product_type: 'leche',
    quantity: '10',
    unit: 'L',
    supplies_used: [{ name: 'Sal', quantity: 3, unit: 'kg' }],
    facility,
    deleted_at: null,
  }
}

const today = () => new Date().toISOString().slice(0, 10)

describe('SuppliesBarChart', () => {
  // The chart reads Dexie, like every other figure of the panel: no request,
  // so it keeps working offline and counts what was done offline.
  it('sums the stock per category of every facility when none is active', async () => {
    await fake.supplies.put(supply('a', NORTH.id, 'alimento', '12'))
    await fake.supplies.put(supply('b', SOUTH.id, 'alimento', '8'))
    await fake.supplies.put(supply('c', null, 'vacuna', '3'))

    render(<SuppliesBarChart />, { wrapper })

    expect(await screen.findByText('Todos los lotes')).toBeInTheDocument()
    expect(fetchWithAuth).not.toHaveBeenCalled()
  })

  it('offers the batches of the facility on screen only', async () => {
    await fake.supplies.put(supply('a', NORTH.id, 'alimento', '12'))
    await fake.production_batches.put(batch('LOTE-N', NORTH.id, today()))
    await fake.production_batches.put(batch('LOTE-S', SOUTH.id, today()))
    localStorage.setItem(STORAGE_KEY, NORTH.id)

    render(<SuppliesBarChart />, { wrapper })
    await screen.findByText('Todos los lotes')
    await act(async () => {
      await userEvent.click(screen.getByText('Todos los lotes'))
    })

    expect(await screen.findByText(/^LOTE-N/)).toBeInTheDocument()
    expect(screen.queryByText(/^LOTE-S/)).toBeNull()
  })

  it('follows the facility picker: switching it cuts the batches without a request', async () => {
    await fake.production_batches.put(batch('LOTE-N', NORTH.id, today()))
    await fake.production_batches.put(batch('LOTE-S', SOUTH.id, today()))
    render(
      <>
        <FacilitySelector />
        <SuppliesBarChart />
      </>,
      { wrapper },
    )
    await screen.findByText('Todos los lotes')

    await act(async () => {
      await userEvent.selectOptions(screen.getByLabelText('Sede activa'), SOUTH.id)
    })
    await act(async () => {
      await userEvent.click(screen.getByText('Todos los lotes'))
    })

    await waitFor(() => expect(screen.getByText(/^LOTE-S/)).toBeInTheDocument())
    expect(screen.queryByText(/^LOTE-N/)).toBeNull()
    expect(fetchWithAuth).not.toHaveBeenCalled()
  })

  it('updates by itself when a row changes, offline included', async () => {
    render(<SuppliesBarChart />, { wrapper })
    await screen.findByText('Todos los lotes')

    await act(async () => {
      await fake.production_batches.put(batch('LOTE-NUEVO', null, today()))
    })
    await act(async () => {
      await userEvent.click(screen.getByText('Todos los lotes'))
    })

    expect(await screen.findByText(/^LOTE-NUEVO/)).toBeInTheDocument()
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
