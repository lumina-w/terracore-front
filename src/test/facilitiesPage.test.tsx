import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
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
vi.mock('@/hooks/useLocations', () => ({
  useLocations: () => ({
    locations: [],
    all: [],
    loading: false,
    ensure: vi.fn(),
    rename: vi.fn(),
    move: vi.fn(),
    remove: vi.fn(),
  }),
}))
vi.mock('@/hooks/useLocationUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useLocationUsage')>()),
  useLocationUsage: () => new Map(),
}))
vi.mock('@/lib/facilityLock', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/facilityLock')>()),
  countFacilityRecords: vi.fn(async () => [
    { label: 'Animales', count: 3 },
    { label: 'Cultivos', count: 1 },
  ]),
}))

import { useRole } from '@/hooks/useRole'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { useFacilities } from '@/hooks/useFacilities'
import { useFacilityPermissions } from '@/hooks/useFacilityPermissions'
import { useUsuarios } from '@/hooks/useUsuarios'
import { useTenantStatus } from '@/hooks/useTenantStatus'
import { FacilitiesPage } from '@/features/facilities/facilities-page'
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

// The cards read users and accesses; a suite that tests them overrides this.
beforeEach(() => mockNoAccessData())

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

  it('filters and sorts the cards by what they show, like Usuarios', () => {
    mockRole(false)
    renderFacilities()
    for (const label of [
      'Nombre de la sede',
      'Dirección',
      'Estado de la sede',
      'Fecha de creación',
    ])
      expect(screen.getByRole('button', { name: `Filtrar ${label}` })).toBeInTheDocument()
    expect(screen.getByLabelText('Ordenar por')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Limpiar filtros/ })).toBeDisabled()
  })

  it('lists the facilities for any role', () => {
    mockRole(false)
    renderFacilities()
    expect(screen.getAllByText('Finca La Esperanza').length).toBeGreaterThan(0)
  })

  it('hides every write action from non-admins, the backend rejects them', () => {
    mockRole(false)
    renderFacilities()
    expect(screen.queryByText('Agregar sede')).toBeNull()
    expect(screen.queryByLabelText('Editar')).toBeNull()
    expect(screen.queryByLabelText('Eliminar')).toBeNull()
    expect(screen.queryByRole('button', { name: /Gestionar/ })).toBeNull()
    expect(screen.queryByText('Accesos por sede')).toBeNull()
  })

  it('shows the write actions to admins', () => {
    mockRole(true)
    renderFacilities()
    expect(screen.getByText('Agregar sede')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gestionar' })).toBeInTheDocument()
    expect(screen.getByText('Accesos por sede')).toBeInTheDocument()
    // Editar, Accesos and the trash icon of each card live inside Gestionar now.
    expect(screen.queryByLabelText('Editar')).toBeNull()
    expect(screen.queryByLabelText('Eliminar')).toBeNull()
  })
})

// ── "Agregar sede" gated by FACILITY_LIMIT, not only by the backend 400 ────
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
    const button = screen.getByText('Agregar sede').closest('button')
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
    const button = screen.getByText('Agregar sede').closest('button')
    expect(button).not.toBeDisabled()
  })

  it('opens the modal at the Profesional ceiling of 5, pointing at Enterprise', async () => {
    vi.mocked(useTenantStatus).mockReturnValue(tenantStatus('profesional'))
    mockFacilitiesList(
      Array.from({ length: 5 }, (_, i) => ({ ...FACILITY, id: `f-${i}`, name: `Sede ${i}` })),
    )
    renderFacilities()
    await userEvent.click(screen.getByText('Agregar sede').closest('button')!)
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
    await userEvent.click(screen.getByText('Agregar sede').closest('button')!)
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
    await userEvent.click(screen.getByText('Agregar sede').closest('button')!)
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
    await userEvent.click(screen.getByText('Agregar sede').closest('button')!)
    expect(screen.queryByText('Límite de sedes alcanzado')).toBeNull()
    expect(screen.getByText('Guardar cambios')).toBeInTheDocument()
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
    await userEvent.click(screen.getByText('Agregar sede').closest('button')!)
    const save = screen.getByText('Guardar cambios').closest('button')!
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
    const button = screen.getByText('Agregar sede').closest('button')
    expect(button).not.toBeDisabled()
  })
})

function usuario(id: string, nombre: string, rol: 'Operario' | 'Colaborador' | 'Administrador') {
  return {
    _uuid: id,
    id: id.toUpperCase(),
    nombre,
    rol,
    correo: `${id}@terracore.co`,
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
  }
}

const SECOND: Facility = { ...FACILITY, id: 'f-2', name: 'Corral Norte', type: 'pen' }

/** Gestionar opens the info modal of the facility; its Editar opens the form. */
async function openEdit() {
  await userEvent.click(screen.getByRole('button', { name: 'Gestionar' }))
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Editar/ }))
}

function mockNoAccessData() {
  vi.mocked(useFacilityPermissions).mockReturnValue({
    permissions: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
    grant: vi.fn(),
    revoke: vi.fn(),
  })
  vi.mocked(useUsuarios).mockReturnValue({
    usuarios: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
    invite: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  })
}

describe('Datos tab of Gestionar', () => {
  beforeEach(() => {
    mockNoAccessData()
    vi.mocked(useTrialGuard).mockReturnValue({
      isBlocked: false,
      isExportBlocked: false,
      isReadOnly: false,
      needsCard: false,
      status: null,
    })
    vi.mocked(useTenantStatus).mockReturnValue(tenantStatus('profesional'))
    mockRole(true)
  })

  it('keeps Guardar disabled until something changes, and again once it is undone', async () => {
    mockFacilitiesList([FACILITY])
    renderFacilities()
    await openEdit()
    const save = screen.getByText('Guardar cambios').closest('button')!
    expect(save).toBeDisabled()
    const name = screen.getByPlaceholderText('Ej. Finca Santa Rosa')
    await userEvent.type(name, 'X')
    console.log(
      'DBG',
      save.isConnected,
      screen.getByText('Guardar cambios').closest('button')!.disabled,
    )
    expect(save).toBeEnabled()
    await userEvent.type(name, '{Backspace}')
    expect(save).toBeDisabled()
  })

  it('picks the type and the state from dropdowns and saves only those changes', async () => {
    const update = vi.fn().mockResolvedValue(undefined)
    vi.mocked(useFacilities).mockReturnValue({
      facilities: [FACILITY],
      loading: false,
      error: null,
      refetch: vi.fn(),
      create: vi.fn(),
      update,
      remove: vi.fn(),
    })
    renderFacilities()
    await openEdit()
    expect(screen.queryByRole('radiogroup')).toBeNull()
    // The page's Tipo filter dropdown shares the name; the field is the dialog's.
    await userEvent.click(within(screen.getByRole('dialog')).getByLabelText(/^Tipo/))
    await userEvent.click(screen.getByRole('button', { name: 'Corral' }))
    await userEvent.click(screen.getByLabelText(/^Estado de la sede/))
    await userEvent.click(screen.getByRole('button', { name: 'Inactiva' }))
    await userEvent.click(screen.getByText('Guardar cambios'))
    expect(update).toHaveBeenCalledWith('f-1', {
      name: 'Finca La Esperanza',
      type: 'pen',
      address: 'Km 4',
      is_active: false,
    })
  })

  it('does not save a facility with an empty field, even an old one saved without address', async () => {
    mockFacilitiesList([{ ...FACILITY, address: '' }])
    renderFacilities()
    await openEdit()
    const save = screen.getByText('Guardar cambios').closest('button')!
    await userEvent.type(screen.getByPlaceholderText('Ej. Finca Santa Rosa'), ' 2')
    expect(save).toBeDisabled()
    await userEvent.type(screen.getByPlaceholderText('Vereda, municipio, departamento'), 'Km 9')
    expect(save).toBeEnabled()
  })
})

describe('FacilityAccessModal', () => {
  const grant = vi.fn()
  const revoke = vi.fn()

  beforeEach(() => {
    grant.mockReset().mockResolvedValue(undefined)
    revoke.mockReset().mockResolvedValue(undefined)
    vi.mocked(useTrialGuard).mockReturnValue({
      isBlocked: false,
      isExportBlocked: false,
      isReadOnly: false,
      needsCard: false,
      status: null,
    })
    vi.mocked(useTenantStatus).mockReturnValue(tenantStatus('profesional'))
    mockRole(true)
    mockFacilitiesList([FACILITY, SECOND])
    vi.mocked(useFacilityPermissions).mockReturnValue({
      permissions: [
        { id: 'p-1', user: 'u-1', facility: 'f-1', created_at: '2026-07-24T10:00:00Z' },
      ],
      loading: false,
      error: null,
      refetch: vi.fn(),
      grant,
      revoke,
    })
    vi.mocked(useUsuarios).mockReturnValue({
      usuarios: [
        usuario('u-1', 'Ana Ruiz', 'Operario'),
        usuario('u-2', 'Beto Díaz', 'Colaborador'),
        usuario('u-3', 'Carla Gómez', 'Administrador'),
      ],
      loading: false,
      error: null,
      refetch: vi.fn(),
      invite: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    })
  })

  const dialog = () => screen.getByRole('dialog', { name: 'Accesos por sede' })

  it('lists on each card the users who enter it, admins first', () => {
    renderFacilities()
    const first = within(screen.getByText('Finca La Esperanza').closest('article')!)
    expect(first.getByText('Usuarios con acceso (2)')).toBeInTheDocument()
    expect(first.getByText('Ana Ruiz')).toBeInTheDocument()
    expect(first.getByText('Carla Gómez')).toBeInTheDocument()
    expect(first.queryByText('Beto Díaz')).toBeNull()
    const second = within(screen.getByText('Corral Norte').closest('article')!)
    expect(second.getByText('Usuarios con acceso (1)')).toBeInTheDocument()
    expect(second.queryByText('Ana Ruiz')).toBeNull()
  })

  it('opens as a modal on /sedes, not as another page', async () => {
    renderFacilities()
    await userEvent.click(screen.getByText('Accesos por sede'))
    expect(dialog()).toBeInTheDocument()
    expect(within(dialog()).getByLabelText('Acceso de Ana Ruiz')).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(within(dialog()).getByLabelText('Acceso de Beto Díaz')).toHaveAttribute(
      'aria-checked',
      'false',
    )
  })

  it('lists admins apart, with no switch: they reach every facility by role', async () => {
    renderFacilities()
    await userEvent.click(screen.getByText('Accesos por sede'))
    expect(within(dialog()).getByText('Carla Gómez')).toBeInTheDocument()
    expect(within(dialog()).queryByLabelText('Acceso de Carla Gómez')).toBeNull()
  })

  it('shows the accesses of the card whose Gestionar was clicked, in its Accesos tab', async () => {
    renderFacilities()
    const card = screen.getByText('Corral Norte').closest('article')!
    await userEvent.click(within(card).getByRole('button', { name: 'Gestionar' }))
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /Editar/ }),
    )
    const manage = screen.getByRole('dialog', { name: 'Editar Corral Norte' })
    await userEvent.click(within(manage).getByRole('tab', { name: /Accesos/ }))
    expect(within(manage).queryByLabelText('Sede')).toBeNull()
    expect(within(manage).getByLabelText('Acceso de Ana Ruiz')).toHaveAttribute(
      'aria-checked',
      'false',
    )
    await userEvent.click(within(manage).getByLabelText('Acceso de Ana Ruiz'))
    await userEvent.click(within(manage).getByText('Guardar cambios'))
    expect(grant).toHaveBeenCalledWith('u-1', 'f-2')
  })

  it('keeps changes of several facilities and saves them together', async () => {
    renderFacilities()
    await userEvent.click(screen.getByText('Accesos por sede'))
    const save = within(dialog()).getByText('Guardar cambios').closest('button')!
    expect(save).toBeDisabled()
    await userEvent.click(within(dialog()).getByLabelText('Acceso de Ana Ruiz'))
    await userEvent.click(within(dialog()).getByLabelText('Sede'))
    await userEvent.click(screen.getByRole('button', { name: 'Corral Norte (Corral)' }))
    await userEvent.click(within(dialog()).getByLabelText('Acceso de Beto Díaz'))
    expect(within(dialog()).getByText(/2 cambios sin guardar en 2 sedes/)).toBeInTheDocument()
    await userEvent.click(save)
    expect(revoke).toHaveBeenCalledWith('p-1')
    expect(grant).toHaveBeenCalledWith('u-2', 'f-2')
  })

  it('switching a user back drops the change and disables Guardar again', async () => {
    renderFacilities()
    await userEvent.click(screen.getByText('Accesos por sede'))
    const sw = within(dialog()).getByLabelText('Acceso de Beto Díaz')
    await userEvent.click(sw)
    await userEvent.click(sw)
    expect(within(dialog()).getByText('Guardar cambios').closest('button')).toBeDisabled()
  })

  it('filters by access and grants to every visible user from dropdowns', async () => {
    renderFacilities()
    await userEvent.click(screen.getByText('Accesos por sede'))
    expect(within(dialog()).queryByRole('tab')).toBeNull()
    await userEvent.click(within(dialog()).getByLabelText('Mostrar'))
    await userEvent.click(screen.getByRole('button', { name: 'Sin acceso' }))
    expect(within(dialog()).queryByText('Ana Ruiz')).toBeNull()
    await userEvent.click(within(dialog()).getByLabelText('Mostrar'))
    await userEvent.click(screen.getByRole('button', { name: 'Todos' }))
    await userEvent.click(within(dialog()).getByLabelText('Acciones de acceso'))
    await userEvent.click(screen.getByRole('button', { name: 'Dar acceso a 2 usuarios' }))
    await userEvent.click(within(dialog()).getByText('Guardar cambios'))
    expect(grant).toHaveBeenCalledTimes(1)
    expect(grant).toHaveBeenCalledWith('u-2', 'f-1')
  })

  it('opens from /sedes?accesos=1, where the old /sedes/permisos link lands', () => {
    render(
      <MemoryRouter initialEntries={['/sedes?accesos=1']}>
        <Routes>
          <Route path="/sedes" element={<FacilitiesPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(dialog()).toBeInTheDocument()
  })

  it('never offers a per-facility role, the backend does not enforce one', async () => {
    renderFacilities()
    await userEvent.click(screen.getByText('Accesos por sede'))
    expect(within(dialog()).queryByLabelText(/rol/i)).toBeNull()
  })
})

describe('info modal of a facility', () => {
  beforeEach(() => {
    vi.mocked(useTrialGuard).mockReturnValue({
      isBlocked: false,
      isExportBlocked: false,
      isReadOnly: false,
      needsCard: false,
      status: null,
    })
    vi.mocked(useTenantStatus).mockReturnValue(tenantStatus('profesional'))
    mockRole(true)
    mockFacilitiesList([FACILITY])
  })

  it('opens from Gestionar with Cerrar, Eliminar and Editar as the primary, last', async () => {
    renderFacilities()
    await userEvent.click(screen.getByRole('button', { name: 'Gestionar' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Sede · Finca')).toBeInTheDocument()
    expect(within(dialog).getByText('Km 4')).toBeInTheDocument()
    const labels = within(dialog)
      .getAllByRole('button')
      .map((b) => b.textContent?.trim())
      .filter((t) => ['Cerrar', 'Editar', 'Eliminar'].includes(t ?? ''))
    expect(labels).toEqual(['Cerrar', 'Eliminar', 'Editar'])
  })
})

describe('deleting a facility', () => {
  beforeEach(() => {
    vi.mocked(useTrialGuard).mockReturnValue({
      isBlocked: false,
      isExportBlocked: false,
      isReadOnly: false,
      needsCard: false,
      status: null,
    })
    vi.mocked(useTenantStatus).mockReturnValue(tenantStatus('profesional'))
    mockRole(true)
    mockFacilitiesList([FACILITY])
    mockNoAccessData()
  })

  it('warns that its records are paused and lose their facility, with the count per module', async () => {
    renderFacilities()
    await userEvent.click(screen.getByRole('button', { name: 'Gestionar' }))
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }),
    )
    expect(
      await screen.findByText(/quedan en pausa: no se podrán editar ni eliminar/),
    ).toBeInTheDocument()
    expect(screen.getByText(/se quitará su relación con la sede/)).toBeInTheDocument()
    expect(screen.getByText('Animales: 3')).toBeInTheDocument()
    expect(screen.getByText('Cultivos: 1')).toBeInTheDocument()
  })
})
