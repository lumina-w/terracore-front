import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// Deleting batches in bulk is admin-only on the backend. The page hides the
// selection for anyone else, and if the server still answers 403 (the token
// says admin, the role changed since) it shows what the server said and leaves
// no half-open state behind.

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/shared/ScopeBadge', () => ({ ScopeBadge: () => null }))
vi.mock('@/hooks/useModuleAccess', () => ({ useModuleAccess: vi.fn() }))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
vi.mock('@/hooks/useTrialGuard', () => ({ useTrialGuard: vi.fn() }))
vi.mock('@/hooks/useProduccion', () => ({ useProduccion: vi.fn() }))
vi.mock('@/context/facility-context', () => ({ useActiveFacility: vi.fn() }))
vi.mock('@/features/usuarios/usuariosService', () => ({ getUsuarios: vi.fn() }))

import { useModuleAccess } from '@/hooks/useModuleAccess'
import type { ModuleAccess } from '@/hooks/useModuleAccess'
import { useRole } from '@/hooks/useRole'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { useProduccion } from '@/hooks/useProduccion'
import { useActiveFacility } from '@/context/facility-context'
import { getUsuarios } from '@/features/usuarios/usuariosService'
import { ProduccionPage } from '@/features/produccion/produccion-page'
import type { LoteProd } from '@/features/produccion/types'
import { toApiError } from '@/lib/apiError'

const ALL_ACCESS: ModuleAccess = {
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
  suppliers: true,
}

function lote(uuid: string, code: string, producto: string): LoteProd {
  return {
    _uuid: uuid,
    id: code,
    fecha: '2026-05-03',
    producto,
    cantidad: 180,
    unidad: 'L',
    suppliesUsed: [],
    responsable: '',
    horas: 4,
    costo: 1500,
    sale_price: 3.25,
    notas: '',
  }
}

const LOTES = [
  lote('b-1', 'LCH-2026-05-03-001', 'Leche'),
  lote('b-2', 'QSO-2026-05-03-001', 'Queso'),
]

const bulkDelete = vi.fn()

function mockRole(role: 'admin' | 'operator') {
  const isAdmin = role === 'admin'
  vi.mocked(useRole).mockReturnValue({
    role,
    currentUserName: 'ana',
    currentUserId: 'u-ana',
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
      <ProduccionPage />
    </MemoryRouter>,
  )
}

/** Ticks the first batch, in whichever list (cards or table) comes first. */
async function selectFirstBatch(user: ReturnType<typeof userEvent.setup>) {
  const [first] = screen.getAllByRole('checkbox')
  await user.click(first)
}

/** Opens the confirmation and returns its box, so its buttons are not mixed up with the rows'. */
async function openBulkDeleteConfirmation(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Eliminar 1 lote' }))
  const heading = await screen.findByRole('heading', { name: 'Eliminar 1 lote' })
  return within(heading.closest('.bg-card') as HTMLElement)
}

beforeEach(() => {
  bulkDelete.mockReset()
  vi.mocked(getUsuarios).mockResolvedValue([])
  vi.mocked(useModuleAccess).mockReturnValue(ALL_ACCESS)
  vi.mocked(useTrialGuard).mockReturnValue({
    isBlocked: false,
    isReadOnly: false,
    isExportBlocked: false,
    needsCard: false,
    status: null,
  })
  vi.mocked(useProduccion).mockReturnValue({
    lotes: LOTES,
    insumos: [],
    crops: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    bulkDelete,
    voidBatch: vi.fn(),
  })
  vi.mocked(useActiveFacility).mockReturnValue({
    facilityId: null,
    setFacilityId: vi.fn(),
    activeFacility: null,
    facilities: [],
    loading: false,
  })
})

describe('Producción: bulk delete by role', () => {
  it('gives an operator nothing to select, since only an admin can delete in bulk', () => {
    mockRole('operator')
    renderPage()

    expect(screen.getAllByText('Leche').length).toBeGreaterThan(0)
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: /Eliminar \d+ lote/ })).not.toBeInTheDocument()
  })

  it('lets an admin select batches and offers the bulk delete', async () => {
    const user = userEvent.setup()
    mockRole('admin')
    renderPage()

    expect(screen.queryByRole('button', { name: /Eliminar \d+ lote/ })).not.toBeInTheDocument()
    await selectFirstBatch(user)

    expect(screen.getByRole('button', { name: 'Eliminar 1 lote' })).toBeInTheDocument()
  })

  it('asks for the confirmation in tú, not in voseo', async () => {
    const user = userEvent.setup()
    mockRole('admin')
    renderPage()

    await selectFirstBatch(user)
    const confirmation = await openBulkDeleteConfirmation(user)

    expect(confirmation.getByText(/¿Seguro que quieres eliminar/)).toBeInTheDocument()
    expect(confirmation.queryByText(/querés/)).not.toBeInTheDocument()
  })

  it('deletes the selection when the server accepts it', async () => {
    const user = userEvent.setup()
    mockRole('admin')
    bulkDelete.mockResolvedValue(undefined)
    renderPage()

    await selectFirstBatch(user)
    const confirmation = await openBulkDeleteConfirmation(user)
    await user.click(confirmation.getByRole('button', { name: 'Eliminar' }))

    await waitFor(() => expect(bulkDelete).toHaveBeenCalledWith(['b-1']))
    expect(await screen.findByText('1 lote eliminado')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Eliminar 1 lote' })).not.toBeInTheDocument()
  })
})

describe('Producción: the server refuses the bulk delete', () => {
  it('on a 403 shows what the server said and drops the confirmation and the selection', async () => {
    const user = userEvent.setup()
    mockRole('admin')
    bulkDelete.mockRejectedValue(
      await serverAnswer(403, { detail: 'Solo un administrador puede eliminar lotes en bloque.' }),
    )
    renderPage()

    await selectFirstBatch(user)
    const confirmation = await openBulkDeleteConfirmation(user)
    await user.click(confirmation.getByRole('button', { name: 'Eliminar' }))

    expect(
      await screen.findByText('Solo un administrador puede eliminar lotes en bloque.'),
    ).toBeInTheDocument()
    // Nothing left half done: no confirmation open, nothing still ticked, no
    // delete button for a selection that can no longer be acted on.
    expect(screen.queryByRole('heading', { name: 'Eliminar 1 lote' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Eliminar \d+ lote/ })).not.toBeInTheDocument()
    for (const box of screen.getAllByRole('checkbox')) expect(box).not.toBeChecked()
    // And the list is exactly as it was.
    expect(screen.getAllByText('Leche').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Queso').length).toBeGreaterThan(0)
  })

  it('on a failure that can be retried keeps the confirmation and the selection', async () => {
    const user = userEvent.setup()
    mockRole('admin')
    bulkDelete.mockRejectedValue(await serverAnswer(500, { detail: 'Error interno.' }))
    renderPage()

    await selectFirstBatch(user)
    const confirmation = await openBulkDeleteConfirmation(user)
    await user.click(confirmation.getByRole('button', { name: 'Eliminar' }))

    expect(await screen.findByText('Error interno.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Eliminar 1 lote' })).toBeInTheDocument()
    expect(confirmation.getByRole('button', { name: 'Eliminar' })).toBeEnabled()
  })
})
