import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'
import { fireEvent } from '@testing-library/react'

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
vi.mock('@/hooks/useTakenCodes', () => ({ useTakenCodes: () => ['HER-001', 'PALA1'] }))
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

const DUPLICATE = 'Ya existe una herramienta con este código.'

async function openCreate() {
  render(
    <MemoryRouter>
      <HerramientasPage />
    </MemoryRouter>,
  )
  await userEvent.click((await screen.findAllByRole('button', { name: /Agregar herramienta/ }))[0])
}

describe('Herramientas form: code taken and Notas cap', () => {
  it('says the code is taken before saving, like the server does', async () => {
    await openCreate()
    const id = screen.getByPlaceholderText('HER-016')
    await userEvent.type(id, 'her-001')
    expect(screen.getByText(DUPLICATE)).toBeInTheDocument()
    await userEvent.clear(id)
    await userEvent.type(id, 'her-002')
    expect(screen.queryByText(DUPLICATE)).not.toBeInTheDocument()
  })

  it('lets an edit keep its own code', async () => {
    render(
      <MemoryRouter>
        <HerramientasPage />
      </MemoryRouter>,
    )
    await userEvent.click((await screen.findAllByRole('button', { name: /Editar/ }))[0])
    expect(await screen.findByDisplayValue('PALA1')).toBeInTheDocument()
    expect(screen.queryByText(DUPLICATE)).not.toBeInTheDocument()
  })

  it('caps Notas at 500 characters, the import and backend limit', async () => {
    await openCreate()
    const notas = screen.getByPlaceholderText('Observaciones opcionales…')
    expect(notas).toHaveAttribute('maxLength', '500')
    fireEvent.change(notas, { target: { value: 'abc' } })
    expect(screen.getByText('3/500')).toBeInTheDocument()
  })
})
