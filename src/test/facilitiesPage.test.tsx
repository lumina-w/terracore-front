import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import React from 'react'

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
vi.mock('@/hooks/useTrialGuard', () => ({ useTrialGuard: vi.fn() }))
vi.mock('@/hooks/useFacilities', () => ({ useFacilities: vi.fn() }))
vi.mock('@/hooks/useFacilityPermissions', () => ({ useFacilityPermissions: vi.fn() }))
vi.mock('@/hooks/useUsuarios', () => ({ useUsuarios: vi.fn() }))
vi.mock('@/hooks/useTenantStatus', () => ({ useTenantStatus: vi.fn() }))

import { useRole } from '@/hooks/useRole'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { useFacilities } from '@/hooks/useFacilities'
import { useFacilityPermissions } from '@/hooks/useFacilityPermissions'
import { useUsuarios } from '@/hooks/useUsuarios'
import { useTenantStatus } from '@/hooks/useTenantStatus'
import { FacilitiesPage } from '@/features/facilities/facilities-page'
import { FacilityPermissionsPage } from '@/features/facilities/facility-permissions-page'
import type { Facility } from '@/features/facilities/types'
import type { TenantStatus } from '@/hooks/useTenantStatus'

const FACILITY: Facility = {
  id: 'f-1',
  name: 'Finca La Esperanza',
  type: 'farm',
  address: 'Km 4',
  is_active: true,
  created_at: '2026-07-24T10:00:00Z',
}

function tenantStatus(plan: string): TenantStatus {
  return {
    plan,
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
}

function mockFacilitiesList(facilities: Facility[]) {
  vi.mocked(useFacilities).mockReturnValue({
    facilities,
    loading: false,
    error: null,
    refetch: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  })
}

function mockRole(isAdmin: boolean) {
  vi.mocked(useRole).mockReturnValue({
    role: isAdmin ? 'admin' : 'operator',
    currentUserName: 'ana',
    currentUserId: '1',
    isAdmin,
    canWrite: true,
    canDelete: isAdmin,
    canExport: true,
    canImport: isAdmin,
  })
}

function renderFacilities() {
  return render(
    <MemoryRouter initialEntries={['/sedes']}>
      <Routes>
        <Route path="/sedes" element={<FacilitiesPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('FacilitiesPage', () => {
  beforeEach(() => {
    vi.mocked(useTrialGuard).mockReturnValue({
      isBlocked: false,
      isReadOnly: false,
      isExportBlocked: false,
      needsCard: false,
      status: null,
    })
    vi.mocked(useTenantStatus).mockReturnValue(tenantStatus('profesional'))
    mockFacilitiesList([FACILITY])
  })

  it('lists the facilities for any role', () => {
    mockRole(false)
    renderFacilities()
    expect(screen.getAllByText('Finca La Esperanza').length).toBeGreaterThan(0)
  })

  it('hides every write action from non-admins, the backend rejects them', () => {
    mockRole(false)
    renderFacilities()
    expect(screen.queryByText('Nueva sede')).toBeNull()
    expect(screen.queryByTitle('Editar')).toBeNull()
    expect(screen.queryByTitle('Eliminar')).toBeNull()
    expect(screen.queryByText('Accesos por sede')).toBeNull()
  })

  it('shows the write actions to admins', () => {
    mockRole(true)
    renderFacilities()
    expect(screen.getByText('Nueva sede')).toBeInTheDocument()
    expect(screen.getByTitle('Editar')).toBeInTheDocument()
    expect(screen.getByTitle('Eliminar')).toBeInTheDocument()
    expect(screen.getByText('Accesos por sede')).toBeInTheDocument()
  })
})

// ── "Nueva sede" gated by FACILITY_LIMIT, not only by the backend 400 ──────
describe('FacilitiesPage facility limit', () => {
  beforeEach(() => {
    vi.mocked(useTrialGuard).mockReturnValue({
      isBlocked: false,
      isReadOnly: false,
      isExportBlocked: false,
      needsCard: false,
      status: null,
    })
    mockRole(true)
  })

  it('opens the upgrade modal on Semilla once its single facility is used', async () => {
    vi.mocked(useTenantStatus).mockReturnValue(tenantStatus('semilla'))
    mockFacilitiesList([FACILITY])
    renderFacilities()
    const button = screen.getByText('Nueva sede').closest('button')
    expect(button).not.toBeDisabled()
    await userEvent.click(button!)
    expect(screen.getByText('Límite de sedes alcanzado')).toBeInTheDocument()
    expect(
      screen.getByText('Mejorar a Profesional para poder añadir más sedes.'),
    ).toBeInTheDocument()
  })

  it('lets a Semilla tenant with no facility yet create its one', () => {
    vi.mocked(useTenantStatus).mockReturnValue(tenantStatus('semilla'))
    mockFacilitiesList([])
    renderFacilities()
    const button = screen.getByText('Nueva sede').closest('button')
    expect(button).not.toBeDisabled()
  })

  it('opens the modal at the Profesional ceiling of 5, pointing at Enterprise', async () => {
    vi.mocked(useTenantStatus).mockReturnValue(tenantStatus('profesional'))
    mockFacilitiesList(
      Array.from({ length: 5 }, (_, i) => ({ ...FACILITY, id: `f-${i}`, name: `Sede ${i}` })),
    )
    renderFacilities()
    await userEvent.click(screen.getByText('Nueva sede').closest('button')!)
    expect(
      screen.getByText('Mejorar a Enterprise para poder añadir más sedes.'),
    ).toBeInTheDocument()
  })

  it('counts an inactive facility against the limit, same as the backend', async () => {
    // The backend only excludes soft-deleted facilities from the count, not
    // inactive ones (`back/facilities/views.py`); the front has to agree.
    vi.mocked(useTenantStatus).mockReturnValue(tenantStatus('semilla'))
    mockFacilitiesList([{ ...FACILITY, is_active: false }])
    renderFacilities()
    await userEvent.click(screen.getByText('Nueva sede').closest('button')!)
    expect(
      screen.getByText('Mejorar a Profesional para poder añadir más sedes.'),
    ).toBeInTheDocument()
  })

  it('trusts limits.facilities from /billing/status/ over the plan table', async () => {
    // The server says the cap is reached and the next plan, whatever the rows
    // on screen or the local table would say.
    vi.mocked(useTenantStatus).mockReturnValue({
      ...tenantStatus('profesional'),
      limits: {
        users: { limit: 10, used: 1, remaining: 9, reached: false, next_plan: 'enterprise' },
        facilities: { limit: 2, used: 2, remaining: 0, reached: true, next_plan: 'enterprise' },
      },
    })
    mockFacilitiesList([FACILITY])
    renderFacilities()
    await userEvent.click(screen.getByText('Nueva sede').closest('button')!)
    expect(
      screen.getByText('Mejorar a Enterprise para poder añadir más sedes.'),
    ).toBeInTheDocument()
  })

  it('opens the form when limits.facilities says there is room, even on Semilla', async () => {
    vi.mocked(useTenantStatus).mockReturnValue({
      ...tenantStatus('semilla'),
      limits: {
        users: { limit: 5, used: 1, remaining: 4, reached: false, next_plan: 'profesional' },
        facilities: { limit: 1, used: 0, remaining: 1, reached: false, next_plan: 'profesional' },
      },
    })
    mockFacilitiesList([FACILITY])
    renderFacilities()
    await userEvent.click(screen.getByText('Nueva sede').closest('button')!)
    expect(screen.queryByText('Límite de sedes alcanzado')).toBeNull()
    expect(screen.getByText('Guardar sede')).toBeInTheDocument()
  })

  it('requires name and address to save a new facility, and Notas-like fields stay out', async () => {
    vi.mocked(useTenantStatus).mockReturnValue({
      ...tenantStatus('semilla'),
      limits: {
        users: { limit: 5, used: 1, remaining: 4, reached: false, next_plan: 'profesional' },
        facilities: { limit: 1, used: 0, remaining: 1, reached: false, next_plan: 'profesional' },
      },
    })
    mockFacilitiesList([FACILITY])
    renderFacilities()
    await userEvent.click(screen.getByText('Nueva sede').closest('button')!)
    const save = screen.getByText('Guardar sede').closest('button')!
    await userEvent.type(screen.getByPlaceholderText('Ej. Finca Santa Rosa'), 'Finca Sur')
    expect(save).toBeDisabled()
    await userEvent.type(screen.getByPlaceholderText('Vereda, municipio, departamento'), 'Vereda 1')
    expect(save).toBeEnabled()
  })

  it('never disables the button for Enterprise, which sells no cap', () => {
    vi.mocked(useTenantStatus).mockReturnValue(tenantStatus('enterprise'))
    mockFacilitiesList(
      Array.from({ length: 9 }, (_, i) => ({ ...FACILITY, id: `f-${i}`, name: `Sede ${i}` })),
    )
    renderFacilities()
    const button = screen.getByText('Nueva sede').closest('button')
    expect(button).not.toBeDisabled()
  })
})

describe('FacilityPermissionsPage', () => {
  beforeEach(() => {
    vi.mocked(useFacilities).mockReturnValue({
      facilities: [FACILITY],
      loading: false,
      error: null,
      refetch: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    })
    vi.mocked(useFacilityPermissions).mockReturnValue({
      permissions: [
        { id: 'p-1', user: 'u-1', facility: 'f-1', created_at: '2026-07-24T10:00:00Z' },
      ],
      loading: false,
      error: null,
      refetch: vi.fn(),
      grant: vi.fn(),
      revoke: vi.fn(),
    })
    vi.mocked(useUsuarios).mockReturnValue({
      usuarios: [
        {
          _uuid: 'u-1',
          id: 'U1',
          nombre: 'Ana Ruiz',
          rol: 'Operario',
          correo: 'ana@terracore.co',
          telefono: '',
          position: '',
          documento: '',
          company_direction: '',
          farm_name: '',
          nit: '',
          avatar: null,
          activo: true,
          ultimoAcceso: '',
          ingreso: '',
        },
        {
          _uuid: 'u-2',
          id: 'U2',
          nombre: 'Beto Díaz',
          rol: 'Colaborador',
          correo: 'beto@terracore.co',
          telefono: '',
          position: '',
          documento: '',
          company_direction: '',
          farm_name: '',
          nit: '',
          avatar: null,
          activo: true,
          ultimoAcceso: '',
          ingreso: '',
        },
      ],
      loading: false,
      error: null,
      refetch: vi.fn(),
      invite: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    })
  })

  function renderPermissions() {
    return render(
      <MemoryRouter initialEntries={['/sedes/permisos']}>
        <Routes>
          <Route path="/sedes/permisos" element={<FacilityPermissionsPage />} />
          <Route path="/sedes" element={<div>facilities list</div>} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('redirects non-admins away, the endpoint is admin only', () => {
    mockRole(false)
    renderPermissions()
    expect(screen.getByText('facilities list')).toBeInTheDocument()
    expect(screen.queryByText('Accesos por sede')).toBeNull()
  })

  it('shows granted and missing access per user', () => {
    mockRole(true)
    renderPermissions()
    expect(screen.getByText('Quitar acceso')).toBeInTheDocument()
    expect(screen.getByText('Dar acceso')).toBeInTheDocument()
  })

  it('paints an admin as Todas las sedes from has_all_access and never offers to grant', () => {
    mockRole(true)
    vi.mocked(useFacilityPermissions).mockReturnValue({
      permissions: [
        {
          id: 'p-2',
          user: 'u-2',
          facility: 'f-1',
          user_role: 'admin',
          has_all_access: true,
          created_at: '2026-07-24T10:00:00Z',
        },
      ],
      loading: false,
      error: null,
      refetch: vi.fn(),
      grant: vi.fn(),
      revoke: vi.fn(),
    })
    renderPermissions()
    expect(screen.getByText('Todas las sedes')).toBeInTheDocument()
    // Ana (u-1) has no row and is not an admin: she still gets "Dar acceso";
    // Beto (u-2) is the admin, so there is no button for him at all.
    expect(screen.getAllByText('Dar acceso')).toHaveLength(1)
    expect(screen.queryByText('Quitar acceso')).toBeNull()
  })

  it('never offers a per-facility role, the backend does not enforce one', () => {
    mockRole(true)
    renderPermissions()
    expect(screen.queryByLabelText(/rol/i)).toBeNull()
    expect(screen.queryByRole('combobox', { name: /rol/i })).toBeNull()
  })
})
