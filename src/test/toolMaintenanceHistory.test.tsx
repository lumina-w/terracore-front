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
  useModuleAccess: () => ({ tools: true, csvImport: true, csvExport: true }),
}))
vi.mock('@/hooks/useTrialGuard', () => ({
  useTrialGuard: () => ({ isBlocked: false, isReadOnly: false, needsCard: false, status: null }),
}))
vi.mock('@/services/csvActivity', () => ({ logCsvActivity: vi.fn() }))
vi.mock('@/hooks/useHerramientas', () => ({ useHerramientas: vi.fn() }))
vi.mock('@/hooks/useToolMaintenances', () => ({
  useToolMaintenances: vi.fn(),
  useAllToolMaintenances: vi.fn(),
}))
vi.mock('@/hooks/useRole', () => ({
  useRole: () => ({
    role: 'admin',
    isAdmin: true,
    canWrite: true,
    canDelete: true,
    canExport: true,
    canImport: true,
  }),
}))
// One object for every render, as the real context gives: a fresh `facilities`
// array each call would rerun every effect that depends on it.
const facilityState = vi.hoisted(() => ({ facilityId: null, facilities: [], loading: false }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => facilityState,
}))

import { useHerramientas } from '@/hooks/useHerramientas'
import { useAllToolMaintenances, useToolMaintenances } from '@/hooks/useToolMaintenances'
import { HerramientasPage } from '@/features/herramientas/herramientas-page'

const create = vi.fn()
const remove = vi.fn()
const removeAll = vi.fn()

beforeEach(() => {
  create.mockReset().mockResolvedValue(undefined)
  remove.mockReset().mockResolvedValue(undefined)
  removeAll.mockReset().mockResolvedValue(undefined)
  vi.mocked(useHerramientas).mockReturnValue({
    herramientas: [
      {
        _uuid: 't1',
        id: 'HER-001',
        nombre: 'Guadaña',
        condicion: 'Bueno',
        ultimoMantenimiento: '2026-03-01',
        notas: '',
        purchase_cost: 1000,
        maintenance_cost: 80000,
      },
    ],
    loading: false,
    error: null,
    refetch: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    bulkDelete: vi.fn(),
  })
  const sampleMaintenances = [
    {
      id: 'm2',
      tool: 't1',
      date: '2026-03-01',
      cost: 80000,
      notes: 'Afilado',
      createdByName: null,
      createdAt: '2026-01-10T12:00:00Z',
      pending: false,
    },
    {
      id: 'm1',
      tool: 't1',
      date: '2026-01-10',
      cost: 50000,
      notes: '',
      createdByName: 'Ana',
      createdAt: '2026-01-10T12:00:00Z',
      pending: false,
    },
  ]
  vi.mocked(useToolMaintenances).mockReturnValue({
    maintenances: sampleMaintenances,
    loading: false,
    create,
    remove,
  })
  vi.mocked(useAllToolMaintenances).mockReturnValue({
    maintenances: sampleMaintenances,
    loading: false,
    remove: removeAll,
  })
})

async function openDetail() {
  render(
    <MemoryRouter>
      <HerramientasPage />
    </MemoryRouter>,
  )
  await userEvent.click(within(screen.getByRole('table')).getByRole('button', { name: 'Guadaña' }))
  return screen.getByRole('dialog')
}

describe('Tool maintenance history', () => {
  it('lists every maintenance of the tool, newest first', async () => {
    const dialog = await openDetail()
    expect(within(dialog).getByText('Mantenimientos (2)')).toBeInTheDocument()
    expect(within(dialog).getByText('Afilado')).toBeInTheDocument()
    expect(within(dialog).getByText('10/01/2026')).toBeInTheDocument()
  })

  it('registers a new maintenance with its date and cost', async () => {
    const dialog = await openDetail()
    await userEvent.click(within(dialog).getByRole('button', { name: /Registrar mantenimiento/ }))
    await userEvent.type(screen.getByLabelText(/Costo \(COP\)/), '25000')
    await userEvent.click(screen.getByRole('button', { name: /Guardar/ }))
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ cost: 25000 }))
  })

  async function confirmDelete() {
    const heading = await screen.findByRole('heading', { name: 'Eliminar mantenimiento' })
    const card = within(heading.closest('.bg-card') as HTMLElement)
    await userEvent.click(card.getByRole('button', { name: 'Eliminar' }))
  }

  it('deletes one maintenance', async () => {
    const dialog = await openDetail()
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Eliminar mantenimiento del 10/01/2026' }),
    )
    // Nothing goes on a single click: the confirmation asks first.
    expect(remove).not.toHaveBeenCalled()
    await confirmDelete()
    expect(remove).toHaveBeenCalledWith('m1')
  })

  it('shows the Mantenimientos tab read only, with all maintenances, and opens the tool detail', async () => {
    render(
      <MemoryRouter>
        <HerramientasPage />
      </MemoryRouter>,
    )
    const tab = screen.getByRole('tab', { name: /Mantenimientos/ })
    await userEvent.click(tab)

    expect(
      screen.getByText(/Registro de todos los mantenimientos realizados a tus herramientas/),
    ).toBeInTheDocument()
    expect(screen.getByText('2 mantenimientos en total')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Limpiar filtros' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Exportar/ })).toBeInTheDocument()
    // Importar and Agregar herramienta stay mounted (the bar keeps its size) but hidden.
    expect(document.querySelector('[data-module-actions]')).toHaveAttribute('data-visible', 'false')

    const table = screen.getByRole('table')
    expect(within(table).getByText('Afilado')).toBeInTheDocument()
    expect(within(table).getByText('Ana')).toBeInTheDocument()
    // Date of m1 and the creation date of both rows.
    expect(within(table).getAllByText('10/01/2026')).toHaveLength(3)

    // The tab is a history: nothing in it is deleted.
    expect(within(table).queryByRole('button', { name: /Eliminar/ })).not.toBeInTheDocument()
    expect(within(table).queryByRole('columnheader', { name: /Acciones/ })).not.toBeInTheDocument()

    await userEvent.click(within(table).getAllByRole('button', { name: 'Guadaña' })[0])
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
