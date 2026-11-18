import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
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
vi.mock('@/hooks/useInsumos', () => ({ useInsumos: vi.fn() }))
vi.mock('@/hooks/useHerramientas', () => ({ useHerramientas: vi.fn() }))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: null,
    setFacilityId: vi.fn(),
    activeFacility: null,
    // One active facility: with none the page disables "Agregar herramienta".
    facilities: [{ id: 'f-1', name: 'Finca norte', is_active: true }],
    loading: false,
  }),
}))
vi.mock('@/hooks/useLocations', () => ({
  useLocations: () => ({
    locations: [{ id: 'l-1', facility: 'f-1', name: 'Bodega' }],
    all: [{ id: 'l-1', facility: 'f-1', name: 'Bodega' }],
    loading: false,
    ensure: vi.fn(),
    rename: vi.fn(),
    remove: vi.fn(),
  }),
}))

import { useRole } from '@/hooks/useRole'
import { useHerramientas } from '@/hooks/useHerramientas'
import { HerramientasPage } from '@/features/herramientas/herramientas-page'
import type { Herramienta } from '@/features/herramientas/types'

const noop = vi.fn()

const old: Herramienta = {
  _uuid: 'u1',
  id: 'PALA1',
  nombre: 'Pala vieja',
  condicion: 'Bueno',
  ultimoMantenimiento: '2026-01-01',
  notas: '',
  purchase_cost: 50000,
  maintenance_cost: 0,
}

beforeEach(() => {
  vi.mocked(useRole).mockReturnValue({
    role: 'admin',
    currentUserName: 'ana',
    currentUserId: '1',
    isAdmin: true,
    canWrite: true,
    canDelete: true,
    canExport: true,
    canImport: true,
  })
  vi.mocked(useHerramientas).mockReturnValue({
    herramientas: [old],
    loading: false,
    error: null,
    refetch: noop,
    create: noop,
    update: noop,
    remove: noop,
    bulkDelete: noop,
  })
})

describe('Herramientas form: the ID is HER-NNN', () => {
  it('refuses another format on create and accepts HER-NNN', async () => {
    render(
      <MemoryRouter>
        <HerramientasPage />
      </MemoryRouter>,
    )
    await userEvent.click(
      (await screen.findAllByRole('button', { name: /Agregar herramienta/ }))[0],
    )
    const id = screen.getByPlaceholderText('HER-016')
    await userEvent.type(id, 'pala-1')
    expect(screen.getByText('Usa el formato HER-NNN (ej: HER-016)')).toBeInTheDocument()
    await userEvent.clear(id)
    await userEvent.type(id, 'her-017')
    expect(id).toHaveValue('HER-017')
    expect(screen.queryByText('Usa el formato HER-NNN (ej: HER-016)')).not.toBeInTheDocument()
  })
})
