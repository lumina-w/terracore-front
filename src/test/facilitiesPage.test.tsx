import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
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
    exportBlockedBy: null,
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
      needsCard: false,
      status: null,
    })
    mockRole(true)
  })

  it('opens Sedes to Semilla, disabled once its single facility is used', () => {
    vi.mocked(useTenantStatus).mockReturnValue(tenantStatus('semilla'))
    mockFacilitiesList([FACILITY])
    renderFacilities()
    const button = screen.getByText('Nueva sede').closest('button')
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('title', 'Mejora a Profesional para hasta 5 sedes.')
  })

  it('lets a Semilla tenant with no facility yet create its one', () => {
    vi.mocked(useTenantStatus).mockReturnValue(tenantStatus('semilla'))
    mockFacilitiesList([])
    renderFacilities()
    const button = screen.getByText('Nueva sede').closest('button')
    expect(button).not.toBeDisabled()
  })

  it('disables the button at the Profesional ceiling of 5, pointing at Enterprise', () => {
    vi.mocked(useTenantStatus).mockReturnValue(tenantStatus('profesional'))
    mockFacilitiesList(
      Array.from({ length: 5 }, (_, i) => ({ ...FACILITY, id: `f-${i}`, name: `Sede ${i}` })),
    )
    renderFacilities()
    const button = screen.getByText('Nueva sede').closest('button')
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('title', 'Mejora a Enterprise para sedes ilimitadas.')
  })

  it('counts an inactive facility against the limit, same as the backend', () => {
    // The backend only excludes soft-deleted facilities from the count, not
    // inactive ones (`back/facilities/views.py`); the front has to agree.
    vi.mocked(useTenantStatus).mockReturnValue(tenantStatus('semilla'))
    mockFacilitiesList([{ ...FACILITY, is_active: false }])
    renderFacilities()
    const button = screen.getByText('Nueva sede').closest('button')
    expect(button).toBeDisabled()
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

  it('never offers a per-facility role, the backend does not enforce one', () => {
    mockRole(true)
    renderPermissions()
    expect(screen.queryByLabelText(/rol/i)).toBeNull()
    expect(screen.queryByRole('combobox', { name: /rol/i })).toBeNull()
  })
})
