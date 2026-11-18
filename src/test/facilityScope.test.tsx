import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/context/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('@/hooks/useFacilities', () => ({ useFacilities: vi.fn() }))

import { useAuth } from '@/context/auth-context'
import { useFacilities } from '@/hooks/useFacilities'
import { FacilityProvider, useActiveFacility } from '@/context/facility-context'
import { FacilitySelector } from '@/components/layout/FacilitySelector'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import { withFacility, scopedToFacility } from '@/features/facilities/facilitiesService'
import type { Facility } from '@/features/facilities/types'

const NORTH: Facility = {
  id: 'f-north',
  name: 'Finca Norte',
  type: 'farm',
  address: '',
  is_active: true,
  created_at: '2026-07-24T10:00:00Z',
}
const SOUTH: Facility = { ...NORTH, id: 'f-south', name: 'Finca Sur', type: 'pen' }
const INACTIVE = { ...NORTH, id: 'f-inactive', name: 'Finca Vieja', is_active: false }

function mockFacilities(facilities: Facility[], loading = false) {
  vi.mocked(useFacilities).mockReturnValue({
    facilities,
    loading,
    error: null,
    refetch: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  })
}

function Probe() {
  const { facilityId, activeFacility } = useActiveFacility()
  return (
    <div data-testid="probe">
      {facilityId ?? 'consolidado'}|{activeFacility?.name ?? '-'}
    </div>
  )
}

function renderWithProvider(ui: React.ReactNode) {
  return render(<FacilityProvider>{ui}</FacilityProvider>)
}

describe('withFacility', () => {
  it('leaves the url alone when nothing is selected, which is what asks for the consolidated view', () => {
    expect(withFacility('/api/v1/dashboard/', null)).toBe('/api/v1/dashboard/')
  })

  it('appends the param with the right separator', () => {
    expect(withFacility('/api/v1/dashboard/', 'f-1')).toBe('/api/v1/dashboard/?facility=f-1')
    expect(withFacility('/api/v1/animals/?page=2', 'f-1')).toBe(
      '/api/v1/animals/?page=2&facility=f-1',
    )
  })

  it('encodes the id', () => {
    expect(withFacility('/api/v1/x/', 'a b&c')).toBe('/api/v1/x/?facility=a%20b%26c')
  })
})

describe('scopedToFacility', () => {
  const rows = [
    { id: 'a', facility: 'f-north' },
    { id: 'b', facility: 'f-south' },
    { id: 'c', facility: null },
    { id: 'd' },
  ]

  it('returns every row when nothing is selected', () => {
    expect(scopedToFacility(rows, null)).toHaveLength(4)
  })

  it('keeps only the rows of the selected facility', () => {
    expect(scopedToFacility(rows, 'f-north').map((r) => r.id)).toEqual(['a'])
  })

  it('leaves unassigned rows out, same as the backend does with ?facility=', () => {
    const scoped = scopedToFacility(rows, 'f-north').map((r) => r.id)
    expect(scoped).not.toContain('c')
    expect(scoped).not.toContain('d')
  })

  it('compares ids as strings, since Dexie and the API disagree on the type', () => {
    expect(scopedToFacility([{ facility: 123 }], '123')).toHaveLength(1)
  })
})

describe('FacilityProvider', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.mocked(useAuth).mockReturnValue({
      token: 'tok',
      login: vi.fn(),
      logout: vi.fn(),
      authReady: true,
      mustChangePassword: false,
      clearMustChangePassword: vi.fn(),
      termsRequired: false,
      clearTermsRequired: vi.fn(),
    })
    mockFacilities([NORTH, SOUTH])
  })

  it('starts consolidated when nothing was stored', () => {
    renderWithProvider(<Probe />)
    expect(screen.getByTestId('probe').textContent).toBe('consolidado|-')
  })

  it('restores the stored facility', () => {
    localStorage.setItem('tc_active_facility', 'f-south')
    renderWithProvider(<Probe />)
    expect(screen.getByTestId('probe').textContent).toBe('f-south|Finca Sur')
  })

  it('drops a stored id that no longer exists, instead of sending it and getting a 400', () => {
    localStorage.setItem('tc_active_facility', 'f-deleted')
    renderWithProvider(<Probe />)
    expect(screen.getByTestId('probe').textContent).toBe('consolidado|-')
    expect(localStorage.getItem('tc_active_facility')).toBeNull()
  })

  it('drops the stored id once a single facility is left, even though it still names a real one', () => {
    localStorage.setItem('tc_active_facility', 'f-north')
    mockFacilities([NORTH])
    renderWithProvider(<Probe />)
    expect(screen.getByTestId('probe').textContent).toBe('consolidado|-')
    expect(localStorage.getItem('tc_active_facility')).toBeNull()
  })

  it('drops a stored id once its facility is deactivated, back to consolidated', () => {
    localStorage.setItem('tc_active_facility', 'f-south')
    mockFacilities([NORTH, { ...SOUTH, is_active: false }])
    renderWithProvider(<Probe />)
    expect(screen.getByTestId('probe').textContent).toBe('consolidado|-')
    expect(localStorage.getItem('tc_active_facility')).toBeNull()
  })

  it('drops the stored id when only one active facility is left, inactive ones do not count', () => {
    localStorage.setItem('tc_active_facility', 'f-north')
    mockFacilities([NORTH, INACTIVE])
    renderWithProvider(<Probe />)
    expect(screen.getByTestId('probe').textContent).toBe('consolidado|-')
    expect(localStorage.getItem('tc_active_facility')).toBeNull()
  })

  it('keeps the stored id while the list is still loading', () => {
    localStorage.setItem('tc_active_facility', 'f-north')
    mockFacilities([], true)
    renderWithProvider(<Probe />)
    expect(screen.getByTestId('probe').textContent).toBe('f-north|-')
    expect(localStorage.getItem('tc_active_facility')).toBe('f-north')
  })

  it('does not query facilities without a session', () => {
    vi.mocked(useAuth).mockReturnValue({
      token: null,
      login: vi.fn(),
      logout: vi.fn(),
      authReady: true,
      mustChangePassword: false,
      clearMustChangePassword: vi.fn(),
      termsRequired: false,
      clearTermsRequired: vi.fn(),
    })
    renderWithProvider(<Probe />)
    expect(vi.mocked(useFacilities)).toHaveBeenCalledWith(false)
  })
})

describe('FacilitySelector', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.mocked(useAuth).mockReturnValue({
      token: 'tok',
      login: vi.fn(),
      logout: vi.fn(),
      authReady: true,
      mustChangePassword: false,
      clearMustChangePassword: vi.fn(),
      termsRequired: false,
      clearTermsRequired: vi.fn(),
    })
    mockFacilities([NORTH, SOUTH])
  })

  it('is hidden when there is nothing to choose between', () => {
    mockFacilities([NORTH])
    renderWithProvider(<FacilitySelector />)
    expect(screen.queryByLabelText('Sede activa')).toBeNull()
  })

  it('never hides while a scope it cannot clear is still active', () => {
    localStorage.setItem('tc_active_facility', 'f-north')
    mockFacilities([NORTH])
    renderWithProvider(
      <>
        <FacilitySelector />
        <Probe />
      </>,
    )
    expect(screen.queryByLabelText('Sede activa')).toBeNull()
    expect(screen.getByTestId('probe').textContent).toBe('consolidado|-')
  })

  it('lists the consolidated option first', () => {
    renderWithProvider(<FacilitySelector />)
    const options = screen.getAllByRole('option').map((o) => o.textContent)
    expect(options[0]).toBe('Todas las sedes')
    expect(options).toHaveLength(3)
  })

  it('does not list an inactive facility as an option', () => {
    mockFacilities([NORTH, SOUTH, INACTIVE])
    renderWithProvider(<FacilitySelector />)
    const options = screen.getAllByRole('option').map((o) => o.textContent)
    expect(options).toHaveLength(3)
    expect(options).not.toContain('Finca Vieja (Finca)')
  })

  it('stays hidden with only one active facility, even with inactive ones around', () => {
    mockFacilities([NORTH, INACTIVE])
    renderWithProvider(<FacilitySelector />)
    expect(screen.queryByLabelText('Sede activa')).toBeNull()
  })

  it('selecting a facility updates the context and persists it', async () => {
    renderWithProvider(
      <>
        <FacilitySelector />
        <Probe />
      </>,
    )
    await act(async () => {
      await userEvent.selectOptions(screen.getByLabelText('Sede activa'), 'f-south')
    })
    expect(screen.getByTestId('probe').textContent).toBe('f-south|Finca Sur')
    expect(localStorage.getItem('tc_active_facility')).toBe('f-south')
  })

  it('going back to consolidated clears the stored id', async () => {
    localStorage.setItem('tc_active_facility', 'f-south')
    renderWithProvider(
      <>
        <FacilitySelector />
        <Probe />
      </>,
    )
    await act(async () => {
      await userEvent.selectOptions(screen.getByLabelText('Sede activa'), '')
    })
    expect(screen.getByTestId('probe').textContent).toBe('consolidado|-')
    expect(localStorage.getItem('tc_active_facility')).toBeNull()
  })
})

describe('ScopeBadge', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.mocked(useAuth).mockReturnValue({
      token: 'tok',
      login: vi.fn(),
      logout: vi.fn(),
      authReady: true,
      mustChangePassword: false,
      clearMustChangePassword: vi.fn(),
      termsRequired: false,
      clearTermsRequired: vi.fn(),
    })
    mockFacilities([NORTH, SOUTH])
  })

  it('says the view is consolidated when no facility is active', () => {
    renderWithProvider(<ScopeBadge />)
    expect(screen.getByText('Todas las sedes')).toBeInTheDocument()
  })

  it('names the facility and its type', () => {
    localStorage.setItem('tc_active_facility', 'f-south')
    renderWithProvider(<ScopeBadge />)
    expect(screen.getByText('Finca Sur · Corral')).toBeInTheDocument()
  })

  it('is hidden on the same criterion as the selector, so neither shows up alone', () => {
    mockFacilities([NORTH])
    renderWithProvider(
      <>
        <FacilitySelector />
        <ScopeBadge />
      </>,
    )
    expect(screen.queryByText('Todas las sedes')).toBeNull()
    expect(screen.queryByLabelText('Sede activa')).toBeNull()
  })

  it('is hidden with no facilities at all', () => {
    mockFacilities([])
    renderWithProvider(<ScopeBadge />)
    expect(screen.queryByText('Todas las sedes')).toBeNull()
  })

  it('stays consolidated on a view the picker does not scope', () => {
    localStorage.setItem('tc_active_facility', 'f-south')
    renderWithProvider(<ScopeBadge scoped={false} />)
    expect(screen.getByText('Todas las sedes')).toBeInTheDocument()
    expect(screen.queryByText('Finca Sur · Corral')).toBeNull()
  })
})
