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
vi.mock('@/hooks/useToolMaintenances', () => ({ useToolMaintenances: vi.fn() }))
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
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: null, facilities: [], loading: false }),
}))

import { useHerramientas } from '@/hooks/useHerramientas'
import { useToolMaintenances } from '@/hooks/useToolMaintenances'
import { HerramientasPage } from '@/features/herramientas/herramientas-page'

const create = vi.fn()
const remove = vi.fn()

beforeEach(() => {
  create.mockReset().mockResolvedValue(undefined)
  remove.mockReset().mockResolvedValue(undefined)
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
  vi.mocked(useToolMaintenances).mockReturnValue({
    maintenances: [
      {
        id: 'm2',
        date: '2026-03-01',
        cost: 80000,
        notes: 'Afilado',
        createdByName: null,
        pending: false,
      },
      {
        id: 'm1',
        date: '2026-01-10',
        cost: 50000,
        notes: '',
        createdByName: 'Ana',
        pending: false,
      },
    ],
    loading: false,
    create,
    remove,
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

  it('deletes one maintenance', async () => {
    const dialog = await openDetail()
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Eliminar mantenimiento del 10/01/2026' }),
    )
    expect(remove).toHaveBeenCalledWith('m1')
  })
})
