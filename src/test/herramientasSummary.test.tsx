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
    facilities: [],
    loading: false,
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

describe('Herramientas summary', () => {
  it('opens with the shared KPI cards: bar, chips and the overdue list', async () => {
    render(
      <MemoryRouter>
        <HerramientasPage />
      </MemoryRouter>,
    )
    expect(screen.getAllByText('Herramientas').length).toBeGreaterThan(0)
    expect(screen.getByRole('img', { name: 'Distribución por condición' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Valor por condición' })).toBeInTheDocument()
    expect(screen.getByText('Mantenimiento vencido')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Ver resumen/ }))
    // The condition chip and the tool past six months without maintenance.
    expect(screen.getAllByText('Bueno').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Pala vieja').length).toBeGreaterThan(1)
  })
})
