import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// Deleting animals in bulk is admin-only on the backend. The page hides the
// selection for anyone else, and if the server still answers 403 (the token
// says admin, the role changed since) it shows what the server said and leaves
// no half-open state behind.

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/shared/ScopeBadge', () => ({ ScopeBadge: () => null }))
vi.mock('@/components/animals/AnimalsSummaryCards', () => ({ AnimalsSummaryCards: () => null }))
vi.mock('@/hooks/useModuleAccess', () => ({
  useModuleAccess: () => ({
    animals: true,
    crops: true,
    supplies: true,
    healthAnimals: true,
    production: true,
    dashboard: true,
    tools: true,
    finance: true,
    facilities: true,
    csvImport: true,
    csvExport: true,
  }),
}))
vi.mock('@/hooks/useTrialGuard', () => ({
  useTrialGuard: () => ({
    isBlocked: false,
    isReadOnly: false,
    isExportBlocked: false,
    needsCard: false,
    status: null,
  }),
}))
vi.mock('@/services/csvActivity', () => ({ logCsvActivity: vi.fn() }))
vi.mock('@/services/exportRequest', () => ({
  checkExportApproval: vi.fn(),
  consumeExportApproval: vi.fn(),
  requestExport: vi.fn(),
}))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: null,
    activeFacility: null,
    facilities: [],
    loading: false,
  }),
}))
vi.mock('@/hooks/useAnimales', () => ({ useAnimales: vi.fn() }))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
// Keep the real module (the page imports several helpers from it) and only
// replace the paginated fetch that loads the filter options.
vi.mock('@/services/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/auth')>()
  return { ...actual, fetchAllPages: vi.fn().mockResolvedValue([]) }
})

import { useAnimales } from '@/hooks/useAnimales'
import { useRole } from '@/hooks/useRole'
import { AnimalesPage } from '@/features/animales/animales-page'
import type { Animal } from '@/features/animales/types'
import { toApiError } from '@/lib/apiError'

function animal(uuid: string, code: string, nombre: string): Animal {
  return {
    _uuid: uuid,
    id: code,
    nombre,
    tipo: 'Bovino',
    raza: 'Holstein',
    nacimiento: '2020-01-15',
    peso: 500,
    salud: 'Saludable',
    ubicacion: 'Establo Norte',
    purchase_price: 2000000,
    note: null,
  }
}

const ANIMALS = [animal('a-1', 'BOV-001', 'Lola'), animal('a-2', 'BOV-002', 'Manchas')]

const bulkDelete = vi.fn()

function mockRole(role: 'admin' | 'operator') {
  const isAdmin = role === 'admin'
  vi.mocked(useRole).mockReturnValue({
    role,
    currentUserName: 'ana',
    currentUserId: '1',
    isAdmin,
    canWrite: true,
    canDelete: isAdmin,
    canExport: true,
    canImport: isAdmin,
  })
}

/** The failure `throwApiError` raises for a non-2xx answer of the backend. */
function serverAnswer(status: number, body: unknown) {
  return toApiError({ status, json: async () => body } as Response)
}

function renderPage() {
  return render(
    <MemoryRouter>
      <AnimalesPage />
    </MemoryRouter>,
  )
}

/** Ticks the first animal of the table. */
async function selectFirstAnimal(user: ReturnType<typeof userEvent.setup>) {
  // The first checkbox is the "select all" of the header: the rows follow it.
  const [, firstRow] = screen.getAllByRole('checkbox')
  await user.click(firstRow)
}

/** Opens the confirmation and returns its box, so its buttons are not mixed up with the rows'. */
async function openBulkDeleteConfirmation(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Eliminar 1 animal' }))
  const heading = await screen.findByRole('heading', { name: 'Eliminar 1 animal' })
  return within(heading.closest('.bg-card') as HTMLElement)
}

beforeEach(() => {
  bulkDelete.mockReset()
  vi.mocked(useAnimales).mockReturnValue({
    animals: ANIMALS,
    allAnimals: ANIMALS,
    total: ANIMALS.length,
    loading: false,
    error: null,
    load: vi.fn(),
    refetch: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    registerExit: vi.fn(),
    revertExit: vi.fn(),
    remove: vi.fn(),
    bulkDelete,
  })
})

describe('Animales: bulk delete by role', () => {
  it('gives an operator nothing to select, since only an admin can delete in bulk', () => {
    mockRole('operator')
    renderPage()

    expect(screen.getAllByText('Lola').length).toBeGreaterThan(0)
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: /Eliminar \d+ animal/ })).not.toBeInTheDocument()
  })

  it('lets an admin select animals and offers the bulk delete', async () => {
    const user = userEvent.setup()
    mockRole('admin')
    renderPage()

    expect(screen.queryByRole('button', { name: /Eliminar \d+ animal/ })).not.toBeInTheDocument()
    await selectFirstAnimal(user)

    expect(screen.getByRole('button', { name: 'Eliminar 1 animal' })).toBeInTheDocument()
  })

  it('asks for the confirmation in tú, not in voseo', async () => {
    const user = userEvent.setup()
    mockRole('admin')
    renderPage()

    await selectFirstAnimal(user)
    const confirmation = await openBulkDeleteConfirmation(user)

    expect(confirmation.getByText(/¿Seguro que quieres eliminar/)).toBeInTheDocument()
    expect(confirmation.queryByText(/querés/)).not.toBeInTheDocument()
  })

  it('shows the count of the server when it accepts the selection', async () => {
    const user = userEvent.setup()
    mockRole('admin')
    bulkDelete.mockResolvedValue({ deleted_count: 1, message: '1 animal(es) eliminado(s).' })
    renderPage()

    await selectFirstAnimal(user)
    const confirmation = await openBulkDeleteConfirmation(user)
    await user.click(confirmation.getByRole('button', { name: 'Eliminar' }))

    await waitFor(() => expect(bulkDelete).toHaveBeenCalledWith(['a-1']))
    expect(await screen.findByText('1 animal(es) eliminado(s).')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Eliminar 1 animal' })).not.toBeInTheDocument()
  })
})

describe('Animales: the server refuses the bulk delete', () => {
  it('on a 403 shows what the server said and drops the confirmation and the selection', async () => {
    const user = userEvent.setup()
    mockRole('admin')
    bulkDelete.mockRejectedValue(
      await serverAnswer(403, {
        detail: 'Solo un administrador puede eliminar animales en bloque.',
      }),
    )
    renderPage()

    await selectFirstAnimal(user)
    const confirmation = await openBulkDeleteConfirmation(user)
    await user.click(confirmation.getByRole('button', { name: 'Eliminar' }))

    expect(
      await screen.findByText('Solo un administrador puede eliminar animales en bloque.'),
    ).toBeInTheDocument()
    // Nothing left half done: no confirmation open, nothing still ticked, no
    // delete button for a selection that can no longer be acted on.
    expect(screen.queryByRole('heading', { name: 'Eliminar 1 animal' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Eliminar \d+ animal/ })).not.toBeInTheDocument()
    for (const box of screen.getAllByRole('checkbox')) expect(box).not.toBeChecked()
    // And the list is exactly as it was.
    expect(screen.getAllByText('Lola').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Manchas').length).toBeGreaterThan(0)
  })

  it('on a failure that can be retried keeps the confirmation and the selection', async () => {
    const user = userEvent.setup()
    mockRole('admin')
    bulkDelete.mockRejectedValue(await serverAnswer(500, { detail: 'Error interno.' }))
    renderPage()

    await selectFirstAnimal(user)
    const confirmation = await openBulkDeleteConfirmation(user)
    await user.click(confirmation.getByRole('button', { name: 'Eliminar' }))

    expect(await screen.findByText('Error interno.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Eliminar 1 animal' })).toBeInTheDocument()
    expect(confirmation.getByRole('button', { name: 'Eliminar' })).toBeEnabled()
  })
})

describe('Animales: the note editor speaks in tú', () => {
  it('invites to write with an imperative in tú, not in voseo', async () => {
    const user = userEvent.setup()
    mockRole('operator')
    renderPage()

    await user.click(screen.getAllByText('Agregar nota…')[0])

    expect(
      await screen.findByPlaceholderText('Escribe una nota sobre este animal…'),
    ).toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/Escribí/)).not.toBeInTheDocument()
  })
})
