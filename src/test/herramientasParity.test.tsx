import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/shared/ScopeBadge', () => ({ ScopeBadge: () => null }))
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
  useTrialGuard: () => ({ isBlocked: false, isReadOnly: false, needsCard: false, status: null }),
}))
vi.mock('@/services/csvActivity', () => ({ logCsvActivity: vi.fn() }))
vi.mock('@/services/exportRequest', () => ({
  checkExportApproval: vi.fn(),
  consumeExportApproval: vi.fn(),
  requestExport: vi.fn(),
  approveExport: vi.fn(),
}))
vi.mock('@/hooks/useHerramientas', () => ({ useHerramientas: vi.fn() }))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: null,
    setFacilityId: vi.fn(),
    activeFacility: null,
    facilities: [],
    loading: false,
  }),
}))

import { useRole } from '@/hooks/useRole'
import { useHerramientas } from '@/hooks/useHerramientas'
import { HerramientasPage } from '@/features/herramientas/herramientas-page'
import type { Herramienta } from '@/features/herramientas/types'

const noop = vi.fn()
const bulkDelete = vi.fn()

function tool(overrides: Partial<Herramienta>): Herramienta {
  return {
    _uuid: 'u0',
    id: 'HER-000',
    nombre: 'Herramienta',
    condicion: 'Bueno',
    ultimoMantenimiento: '2026-01-01',
    notas: '',
    purchase_cost: 1000,
    maintenance_cost: 0,
    createdAt: '2026-03-15T10:00:00Z',
    ...overrides,
  }
}

const rows = [
  tool({ _uuid: 'u1', id: 'HER-001', nombre: 'Pala', notas: 'Mango nuevo' }),
  tool({ _uuid: 'u2', id: 'HER-002', nombre: 'Rastrillo' }),
  tool({ _uuid: 'u3', id: 'HER-003', nombre: 'Tractor' }),
]

function setRole(canDelete: boolean) {
  vi.mocked(useRole).mockReturnValue({
    role: canDelete ? 'admin' : 'operator',
    currentUserName: 'ana',
    currentUserId: '1',
    isAdmin: canDelete,
    canWrite: true,
    canDelete,
    canExport: true,
    canImport: true,
  })
}

function renderPage() {
  return render(
    <MemoryRouter>
      <HerramientasPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  bulkDelete.mockReset().mockResolvedValue(undefined)
  setRole(true)
  vi.mocked(useHerramientas).mockReturnValue({
    herramientas: rows,
    loading: false,
    error: null,
    refetch: noop,
    create: noop,
    update: noop,
    remove: noop,
    bulkDelete,
  })
})

describe('Herramientas parity with Insumos', () => {
  it('opens the shared detail modal from the name in the table', async () => {
    renderPage()
    const table = screen.getByRole('table')
    await userEvent.click(within(table).getByRole('button', { name: 'Pala' }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Pala' })).toBeInTheDocument()
    expect(within(dialog).getByText('HER-001')).toBeInTheDocument()
    expect(within(dialog).getByText('Último mantenimiento')).toBeInTheDocument()
    expect(within(dialog).getByText(/hace \d+ días/)).toBeInTheDocument()
    expect(within(dialog).getByText('Fecha de creación')).toBeInTheDocument()
    expect(within(dialog).getByText('Mango nuevo')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: /Editar/ })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: /Eliminar/ })).toBeInTheDocument()
  })

  it('hides Eliminar in the detail modal without delete permission', async () => {
    setRole(false)
    renderPage()
    await userEvent.click(within(screen.getByRole('table')).getByRole('button', { name: 'Pala' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByRole('button', { name: /Eliminar/ })).toBeNull()
    expect(within(dialog).getByRole('button', { name: /Editar/ })).toBeInTheDocument()
  })

  it('deletes the selected rows in bulk', async () => {
    renderPage()
    await userEvent.click(screen.getByLabelText('Seleccionar Pala'))
    await userEvent.click(screen.getByLabelText('Seleccionar Tractor'))
    expect(screen.getByText('2 seleccionados')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Eliminar 2 herramientas' }))
    expect(screen.getByRole('heading', { name: 'Eliminar 2 herramientas' })).toBeInTheDocument()
    // The confirmation is portaled last into the body, so its button is the last one.
    const confirm = screen.getAllByRole('button', { name: /^Eliminar$/ }).at(-1)!
    await userEvent.click(confirm)

    expect(bulkDelete).toHaveBeenCalledWith(['u1', 'u3'])
    expect(await screen.findByText('2 herramientas eliminadas')).toBeInTheDocument()
  })

  it('offers no selection without delete permission', () => {
    setRole(false)
    renderPage()
    expect(screen.queryByLabelText('Seleccionar Pala')).toBeNull()
  })

  it('shows the Fecha de creación column before Notas', () => {
    renderPage()
    const heads = within(screen.getByRole('table'))
      .getAllByRole('columnheader')
      .map((th) => th.textContent ?? '')
    const created = heads.findIndex((h) => h.includes('Fecha de creación'))
    const notas = heads.findIndex((h) => h.includes('Notas'))
    expect(created).toBeGreaterThan(-1)
    expect(created).toBe(notas - 1)
    expect(within(screen.getByRole('table')).getAllByText('15/03/2026').length).toBe(3)
  })

  it('has no "Costo adq." toolbar filter: the Costo de compra column filters instead', () => {
    renderPage()
    expect(screen.queryByRole('button', { name: /Costo adq/ })).toBeNull()
    expect(screen.getByLabelText('Filtrar Costo de compra')).toBeInTheDocument()
  })
})
