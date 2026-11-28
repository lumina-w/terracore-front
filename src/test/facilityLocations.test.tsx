import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
vi.mock('@/hooks/useTrialGuard', () => ({ useTrialGuard: vi.fn() }))
vi.mock('@/hooks/useFacilities', () => ({ useFacilities: vi.fn() }))
vi.mock('@/hooks/useTenantStatus', () => ({ useTenantStatus: vi.fn(() => null) }))

const ensure = vi.fn(async (_f: string, name: string) => name)
const rename = vi.fn(async () => {})
const remove = vi.fn(async () => {})
const move = vi.fn(async () => {})
const ROWS = [
  { id: 'l-1', facility: 'f-1', name: 'Potrero 1' },
  { id: 'l-2', facility: 'f-1', name: 'Gallinero 2' },
  { id: 'l-3', facility: 'f-2', name: 'Sala de ordeño' },
]
vi.mock('@/hooks/useLocations', () => ({
  useLocations: (facility?: string | null) => ({
    locations: ROWS.filter((r) => !facility || r.facility === facility),
    all: ROWS,
    loading: false,
    ensure,
    rename,
    move,
    remove,
  }),
}))
vi.mock('@/hooks/useFacilityPermissions', () => ({
  useFacilityPermissions: () => ({
    permissions: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
    grant: vi.fn(),
    revoke: vi.fn(),
  }),
}))
vi.mock('@/hooks/useUsuarios', () => ({
  useUsuarios: () => ({
    usuarios: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
    invite: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  }),
}))

vi.mock('@/hooks/useLocationUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useLocationUsage')>()),
  useLocationUsage: () =>
    new Map([['potrero 1', { animals: 4, crops: 0, supplies: 1, batches: 2 }]]),
}))

import { useRole } from '@/hooks/useRole'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { useFacilities } from '@/hooks/useFacilities'
import { FacilitiesPage } from '@/features/facilities/facilities-page'
import type { Facility } from '@/features/facilities/types'

const facility = (id: string, name: string): Facility => ({
  id,
  name,
  type: 'farm',
  address: 'Km 4',
  is_active: true,
  created_at: '2026-07-24T10:00:00Z',
})

function setup(isAdmin: boolean) {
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
  vi.mocked(useTrialGuard).mockReturnValue({
    isBlocked: false,
    isExportBlocked: false,
    isReadOnly: false,
    needsCard: false,
    status: null,
  })
  vi.mocked(useFacilities).mockReturnValue({
    facilities: [facility('f-1', 'Finca Norte'), facility('f-2', 'Finca Sur')],
    loading: false,
    error: null,
    refetch: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  })
  render(
    <MemoryRouter>
      <FacilitiesPage />
    </MemoryRouter>,
  )
}

const card = (name: string) => screen.getByRole('heading', { name }).closest('article')!

describe('locations of each facility on /sedes', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows each facility only its own places', () => {
    setup(false)
    const norte = within(card('Finca Norte'))
    expect(norte.getByText('Ubicaciones (2)')).toBeInTheDocument()
    expect(norte.getByText('Potrero 1')).toBeInTheDocument()
    expect(norte.queryByText('Sala de ordeño')).toBeNull()
    expect(within(card('Finca Sur')).getByText('Sala de ordeño')).toBeInTheDocument()
  })

  it('lets only an admin manage them', () => {
    setup(false)
    expect(screen.queryByRole('button', { name: 'Gestionar' })).toBeNull()
  })

  it('shows each place as a mini card with its record count', () => {
    setup(false)
    const norte = within(card('Finca Norte'))
    expect(norte.getByRole('button', { name: /Potrero 1.*7 registros/ })).toBeInTheDocument()
    expect(norte.getByRole('button', { name: /Gallinero 2.*Sin registros/ })).toBeInTheDocument()
  })

  it('opens the info modal of a place, with only Cerrar for a non-admin', async () => {
    setup(false)
    const user = userEvent.setup()
    await user.click(within(card('Finca Norte')).getByRole('button', { name: /Potrero 1/ }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByText('Ubicación · Finca Norte')).toBeInTheDocument()
    expect(dialog.getByText('Registros en esta ubicación (7)')).toBeInTheDocument()
    expect(dialog.getByRole('button', { name: 'Cerrar' })).toBeInTheDocument()
    expect(dialog.queryByRole('button', { name: /Editar/ })).toBeNull()
    expect(dialog.queryByRole('button', { name: /Eliminar/ })).toBeNull()
  })

  it('gives an admin Cerrar, Editar, Eliminar and Cambiar sede as the primary, last', async () => {
    setup(true)
    const user = userEvent.setup()
    await user.click(within(card('Finca Norte')).getByRole('button', { name: /Potrero 1/ }))
    const dialog = within(screen.getByRole('dialog'))
    const order = dialog
      .getAllByRole('button')
      .map((b) => b.textContent?.trim())
      .filter((t) => ['Cerrar', 'Cambiar sede', 'Editar', 'Eliminar'].includes(t ?? ''))
    expect(order).toEqual(['Cerrar', 'Editar', 'Eliminar', 'Cambiar sede'])

    await user.click(dialog.getByRole('button', { name: /Editar/ }))
    const input = within(screen.getByRole('dialog')).getByLabelText(/Nombre/)
    await user.clear(input)
    await user.type(input, 'Potrero Alto')
    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }))
    expect(rename).toHaveBeenCalledWith('l-1', 'Potrero Alto')
    expect(await screen.findByRole('heading', { name: 'Potrero Alto' })).toBeInTheDocument()

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Eliminar/ }))
    await user.click(screen.getByRole('button', { name: /^Eliminar$/ }))
    expect(remove).toHaveBeenCalledWith('l-1')
  })

  it('moves a place to another active facility from its primary action', async () => {
    setup(true)
    const user = userEvent.setup()
    await user.click(within(card('Finca Norte')).getByRole('button', { name: /Potrero 1/ }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Cambiar sede' }),
    )
    const dialog = within(screen.getByRole('dialog', { name: 'Gestionar Potrero 1' }))
    expect(dialog.getByText(/Sus 7 registros pasan a la nueva sede/)).toBeInTheDocument()
    await user.click(dialog.getByLabelText(/Nueva sede/))
    await user.click(screen.getByRole('button', { name: 'Finca Sur' }))
    await user.click(dialog.getByRole('button', { name: /Guardar cambios/ }))
    expect(move).toHaveBeenCalledWith('l-1', 'f-2')
  })

  it('edits the places of a facility in the Ubicaciones tab and saves them with one Guardar', async () => {
    setup(true)
    const user = userEvent.setup()
    await user.click(within(card('Finca Norte')).getByRole('button', { name: 'Gestionar' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Editar/ }))
    const dialog = within(screen.getByRole('dialog', { name: 'Editar Finca Norte' }))
    await user.click(dialog.getByRole('tab', { name: /Ubicaciones/ }))

    await user.type(dialog.getByLabelText('Nueva ubicación'), 'potrero 1')
    expect(dialog.getByText('Ya existe una ubicación con ese nombre.')).toBeInTheDocument()
    expect(dialog.getByRole('button', { name: /Agregar/ })).toBeDisabled()
    await user.clear(dialog.getByLabelText('Nueva ubicación'))
    await user.type(dialog.getByLabelText('Nueva ubicación'), 'Corral 3')
    await user.click(dialog.getByRole('button', { name: /Agregar/ }))

    await user.click(dialog.getByLabelText('Renombrar Potrero 1'))
    const input = dialog.getByLabelText('Nuevo nombre de Potrero 1')
    await user.clear(input)
    await user.type(input, 'Potrero Alto')
    await user.click(dialog.getByLabelText('Listo'))
    await user.click(dialog.getByLabelText('Eliminar Gallinero 2'))
    expect(ensure).not.toHaveBeenCalled()

    await user.click(dialog.getByRole('button', { name: /Guardar cambios/ }))
    expect(remove).toHaveBeenCalledWith('l-2')
    expect(rename).toHaveBeenCalledWith('l-1', 'Potrero Alto')
    expect(ensure).toHaveBeenCalledWith('f-1', 'Corral 3')
  })
})
