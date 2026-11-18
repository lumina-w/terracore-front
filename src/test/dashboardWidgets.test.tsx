import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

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
import { SidebarFacilitySwitcher } from '@/components/layout/SidebarFacilitySwitcher'
import { SuppliesBarChart } from '@/components/dashboard/SuppliesBarChart'
import { todayInBogota } from '@/lib/dates'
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

// The chart cuts its periods by the date in Bogotá, so the fixtures do too.
const today = () => todayInBogota()
const daysAgo = (n: number) => {
  const d = new Date(`${today()}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}

describe('SuppliesBarChart', () => {
  // The chart reads Dexie, like every other figure of the panel: no request,
  // so it keeps working offline and counts what was done offline.
  it('reads Dexie with no request when no facility is active', async () => {
    await fake.supplies.put(supply('a', NORTH.id, 'alimento', '12'))
    await fake.supplies.put(supply('b', SOUTH.id, 'alimento', '8'))
    await fake.supplies.put(supply('c', null, 'vacuna', '3'))

    render(<SuppliesBarChart />, { wrapper })

    expect(await screen.findByText('Lote')).toBeInTheDocument()
    expect(fetchWithAuth).not.toHaveBeenCalled()
  })

  it('charts what the batches consumed, not the stock on hand', async () => {
    await fake.supplies.put(supply('Concentrado', null, 'alimento', '500'))
    await fake.supplies.put(supply('Bodega', null, 'alimento', '900'))
    await fake.production_batches.put({
      ...batch('LOTE-1', null, today()),
      supplies_used: [{ name: 'Concentrado', quantity: 4, unit: 'kg', supply_id: 'Concentrado' }],
    })

    render(<SuppliesBarChart />, { wrapper })

    expect(await screen.findByText('Concentrado')).toBeInTheDocument()
    expect(screen.queryByText('Bodega')).toBeNull()
  })

  it('cuts the consumption by the period chip', async () => {
    await fake.production_batches.put({
      ...batch('LOTE-VIEJO', null, daysAgo(60)),
      supplies_used: [{ name: 'Melaza', quantity: 2, unit: 'kg' }],
    })

    render(<SuppliesBarChart />, { wrapper })
    expect(
      await screen.findByText(/lotes de producción de los últimos 30 días/),
    ).toBeInTheDocument()

    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: '90 días' }))
    })
    expect(await screen.findByText('Melaza')).toBeInTheDocument()
  })

  it('shows one category at a time through its chips', async () => {
    await fake.supplies.put(supply('Concentrado', null, 'alimento', '1'))
    await fake.supplies.put(supply('Ivermectina', null, 'medicamento', '1'))
    await fake.production_batches.put({
      ...batch('LOTE-1', null, today()),
      supplies_used: [
        { name: 'Concentrado', quantity: 4, unit: 'kg', supply_id: 'Concentrado' },
        { name: 'Ivermectina', quantity: 10, unit: 'ml', supply_id: 'Ivermectina' },
      ],
    })

    render(<SuppliesBarChart />, { wrapper })
    const alimento = await screen.findByRole('button', { name: /Alimento/ })
    expect(alimento).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Concentrado')).toBeInTheDocument()
    expect(screen.queryByText('Ivermectina')).toBeNull()

    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: /Medicamento/ }))
    })
    expect(await screen.findByText('Ivermectina')).toBeInTheDocument()
    expect(screen.queryByText('Concentrado')).toBeNull()
  })

  it('offers the batches of the facility on screen only', async () => {
    await fake.supplies.put(supply('a', NORTH.id, 'alimento', '12'))
    await fake.production_batches.put(batch('LOTE-N', NORTH.id, today()))
    await fake.production_batches.put(batch('LOTE-S', SOUTH.id, today()))
    localStorage.setItem(STORAGE_KEY, NORTH.id)

    render(<SuppliesBarChart />, { wrapper })
    await screen.findByText('Lote')
    await act(async () => {
      await userEvent.click(screen.getByText('Lote'))
    })

    expect(await screen.findByText(/^LOTE-N/)).toBeInTheDocument()
    expect(screen.queryByText(/^LOTE-S/)).toBeNull()
  })

  it('the side menu farm card opens the facilities and switches the active one', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    render(<SidebarFacilitySwitcher farmName="El Rancho" expanded allowAll={false} />, { wrapper })
    const card = await screen.findByRole('button', { name: /Sede activa: Finca Norte/ })
    await userEvent.click(card)
    expect(screen.queryByText('Todas las sedes')).toBeNull()
    await userEvent.click(screen.getByText('Finca Sur'))
    expect(localStorage.getItem(STORAGE_KEY)).toBe(SOUTH.id)
    expect(
      await screen.findByRole('button', { name: /Sede activa: Finca Sur/ }),
    ).toBeInTheDocument()
  })

  it('without allowAll only switches between facilities, no "Todas las sedes"', async () => {
    localStorage.setItem(STORAGE_KEY, NORTH.id)
    render(<FacilitySelector allowAll={false} />, { wrapper })
    const picker = await screen.findByRole('combobox', { name: 'Sede activa' })
    expect(screen.queryByRole('option', { name: 'Todas las sedes' })).toBeNull()
    await userEvent.selectOptions(picker, SOUTH.id)
    expect(localStorage.getItem(STORAGE_KEY)).toBe(SOUTH.id)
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
    await screen.findByText('Lote')

    await act(async () => {
      await userEvent.selectOptions(screen.getByLabelText('Sede activa'), SOUTH.id)
    })
    await act(async () => {
      await userEvent.click(screen.getByText('Lote'))
    })

    await waitFor(() => expect(screen.getByText(/^LOTE-S/)).toBeInTheDocument())
    expect(screen.queryByText(/^LOTE-N/)).toBeNull()
    expect(fetchWithAuth).not.toHaveBeenCalled()
  })

  it('updates by itself when a row changes, offline included', async () => {
    render(<SuppliesBarChart />, { wrapper })
    await screen.findByText('Lote')

    await act(async () => {
      await fake.production_batches.put(batch('LOTE-NUEVO', null, today()))
    })
    await act(async () => {
      await userEvent.click(screen.getByText('Lote'))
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

  it('opens the notification detail when an entry is clicked', async () => {
    render(
      <MemoryRouter>
        <RecentActivity />
      </MemoryRouter>,
      { wrapper },
    )
    const row = await screen.findByText('Se registró un nuevo animal')
    await act(async () => {
      await userEvent.click(row)
    })
    await waitFor(() =>
      expect(vi.mocked(fetchWithAuth)).toHaveBeenCalledWith('/api/v1/notifications/n-1/'),
    )
    expect(screen.getByRole('button', { name: /cerrar/i })).toBeInTheDocument()
  })
})
