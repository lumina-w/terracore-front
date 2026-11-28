import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

// A page that guards its writes with the real useTrialGuard. Everything else it
// reads (the layout, the role, the facilities and the tenant status) is fixed.
vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
vi.mock('@/hooks/useFacilities', () => ({ useFacilities: vi.fn() }))
vi.mock('@/hooks/useTenantStatus', () => ({ useTenantStatus: vi.fn() }))

import { useRole } from '@/hooks/useRole'
import { useFacilities } from '@/hooks/useFacilities'
import { useTenantStatus, type TenantStatus } from '@/hooks/useTenantStatus'
import { FacilitiesPage } from '@/features/facilities/facilities-page'

const STATUS: TenantStatus = {
  plan: 'semilla',
  operation_type: 'mixta',
  billing_status: 'trial',
  is_trial: true,
  trial_ends_at: '2026-10-14T15:00:00Z',
  trial_expired: false,
  days_remaining: 3,
  active: true,
  has_payment_method: false,
  next_billing_date: null,
}

function renderPage(status: TenantStatus) {
  vi.mocked(useTenantStatus).mockReturnValue(status)
  return render(
    <MemoryRouter initialEntries={['/sedes']}>
      <Routes>
        <Route path="/sedes" element={<FacilitiesPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.mocked(useRole).mockReturnValue({
    role: 'admin',
    currentUserName: 'ana',
    currentUserId: '1',
    isAdmin: true,
    canWrite: true,
    canDelete: true,
    canExport: true,
    canImport: true,
  })
  vi.mocked(useFacilities).mockReturnValue({
    facilities: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  })
})

describe('writes after a trial that ended without a plan', () => {
  it('stops the write on screen, as the backend will refuse it', async () => {
    const user = userEvent.setup()
    renderPage({ ...STATUS, trial_expired: true, days_remaining: null })

    await user.click(screen.getByText('Agregar sede'))

    expect(screen.getByText('Plan requerido')).toBeInTheDocument()
  })

  it('lets the write through while the trial still runs', async () => {
    const user = userEvent.setup()
    renderPage(STATUS)

    await user.click(screen.getByText('Agregar sede'))

    expect(screen.queryByText('Plan requerido')).toBeNull()
  })
})

describe('writes of a subscription that stopped being paid or was cancelled', () => {
  // A plan took over from the trial: the backend clears `trial_ends_at` then.
  const PAID: TenantStatus = {
    ...STATUS,
    plan: 'profesional',
    is_trial: false,
    trial_ends_at: null,
    trial_expired: false,
    days_remaining: null,
    has_payment_method: true,
  }

  it('past_due opens the read-only modal that sends to the card, not the plan one', async () => {
    const user = userEvent.setup()
    renderPage({ ...PAID, billing_status: 'past_due' })

    await user.click(screen.getByText('Agregar sede'))

    expect(screen.getByText('Acceso de solo lectura')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Actualizar tarjeta/ })).toBeInTheDocument()
    expect(screen.queryByText('Plan requerido')).toBeNull()
  })

  it('cancelled opens the plan modal', async () => {
    const user = userEvent.setup()
    renderPage({ ...PAID, billing_status: 'cancelled' })

    await user.click(screen.getByText('Agregar sede'))

    expect(screen.getByText('Plan requerido')).toBeInTheDocument()
    expect(screen.queryByText('Acceso de solo lectura')).toBeNull()
  })
})
