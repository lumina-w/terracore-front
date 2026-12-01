import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import userEvent from '@testing-library/user-event'

vi.mock('@/context/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('@/hooks/useFacilities', () => ({ useFacilities: vi.fn() }))
vi.mock('@/context/SyncContext', () => ({
  useSyncContext: () => ({
    isSyncing: false,
    pendingCount: 0,
    isOnline: true,
    lastSync: '2026-11-13T10:00:00Z',
    lastError: null,
    readOnly: false,
    sync: vi.fn(),
  }),
}))
vi.mock('@/components/NotificacionesCampana', () => ({ NotificacionesCampana: () => null }))
vi.mock('@/components/shared/SyncRejections', () => ({ SyncRejectionsButton: () => null }))
vi.mock('@/hooks/useTour', () => ({ useTour: () => ({ resetAndStart: vi.fn() }) }))

import { useAuth } from '@/context/auth-context'
import { useFacilities } from '@/hooks/useFacilities'
import { FacilityProvider } from '@/context/facility-context'
import { AppLayout } from '@/components/layout/AppLayout'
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

async function renderLayout() {
  render(
    <MemoryRouter initialEntries={['/panel']}>
      <FacilityProvider>
        <AppLayout>
          <div>contenido</div>
        </AppLayout>
      </FacilityProvider>
    </MemoryRouter>,
  )
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('tc_access', `h.${btoa(JSON.stringify({ role: 'admin' }))}.s`)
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
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }),
    ),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('AppLayout header facility icon', () => {
  it('disables the facility icon with a sole active facility', async () => {
    mockFacilities([NORTH])
    await renderLayout()

    const header = screen.getByRole('banner')
    expect(within(header).getByText('Sincronizado')).toBeInTheDocument()
    const picker = within(header).getByRole('button', { name: 'Sede activa' })
    expect(picker).toBeDisabled()
  })

  it('opens the facility dialog when multiple exist', async () => {
    localStorage.setItem('tc_active_facility', SOUTH.id)
    mockFacilities([NORTH, SOUTH])
    await renderLayout()

    const header = screen.getByRole('banner')
    const picker = within(header).getByRole('button', { name: 'Sede activa' })
    expect(picker).toBeEnabled()
    await userEvent.click(picker)
    const dialog = screen.getByRole('dialog', { name: 'Elige la sede' })
    expect(within(dialog).getByText('Finca Sur').closest('button')).toHaveAttribute(
      'aria-current',
      'true',
    )
  })

  it('hides the facility icon when there are no active facilities', async () => {
    mockFacilities([])
    await renderLayout()

    const header = screen.getByRole('banner')
    expect(within(header).getByText('Sincronizado')).toBeInTheDocument()
    expect(within(header).queryByRole('button', { name: 'Sede activa' })).toBeNull()
  })

  it('names the active facility in the icon tooltip', async () => {
    localStorage.setItem('tc_active_facility', SOUTH.id)
    mockFacilities([NORTH, SOUTH])
    await renderLayout()

    const picker = within(screen.getByRole('banner')).getByRole('button', { name: 'Sede activa' })
    await userEvent.hover(picker)
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Sede: Finca Sur')
  })

  it('shows only the logo below lg, never the TerraCore name in the header', async () => {
    mockFacilities([NORTH])
    await renderLayout()

    const header = screen.getByRole('banner')
    expect(within(header).getByAltText('TerraCore')).toBeInTheDocument()
    expect(within(header).queryByText('TerraCore')).toBeNull()
    expect(within(header).getAllByText('Plataforma de gestión agropecuaria')).toHaveLength(1)
  })
})
