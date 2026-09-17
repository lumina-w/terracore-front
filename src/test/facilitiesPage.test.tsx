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

import { useRole } from '@/hooks/useRole'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { useFacilities } from '@/hooks/useFacilities'
import { useFacilityPermissions } from '@/hooks/useFacilityPermissions'
import { useUsuarios } from '@/hooks/useUsuarios'
import { FacilitiesPage } from '@/features/facilities/facilities-page'
import { FacilityPermissionsPage } from '@/features/facilities/facility-permissions-page'
import type { Facility } from '@/features/facilities/types'

const FACILITY: Facility = {
  id: 'f-1',
  name: 'Finca La Esperanza',
  type: 'farm',
  address: 'Km 4',
  is_active: true,
  created_at: '2026-07-24T10:00:00Z',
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
    vi.mocked(useFacilities).mockReturnValue({
      facilities: [FACILITY],
      loading: false,
      error: null,
      refetch: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    })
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
