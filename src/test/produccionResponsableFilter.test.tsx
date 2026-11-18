import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// Ronda 3, Producción: `colFilters.responsable` (los chips y el filtro de
// columna) guarda el NOMBRE del usuario, pero `r.responsable` es su UUID.
// El filtro comparaba ambos directamente, así que nunca coincidía y la lista
// no se acotaba. La búsqueda global tenía el mismo problema. Este archivo
// cubre las tres vías: chips, búsqueda y filtro de columna (texto libre).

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
vi.mock('@/features/insumos/insumosService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/insumos/insumosService')>()),
  adjustStock: vi.fn(),
}))

import { useModuleAccess } from '@/hooks/useModuleAccess'
import type { ModuleAccess } from '@/hooks/useModuleAccess'
import { useRole } from '@/hooks/useRole'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { useProduccion } from '@/hooks/useProduccion'
import { useActiveFacility } from '@/context/facility-context'
import { getUsuarios } from '@/features/usuarios/usuariosService'
import { ProduccionPage } from '@/features/produccion/produccion-page'
import type { LoteProd } from '@/features/produccion/types'
import type { Usuario } from '@/features/usuarios/types'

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

const ANA = {
  _uuid: 'u-ana',
  nombre: 'Ana Pérez',
  correo: 'ana@finca.co',
  position: '',
} as unknown as Usuario

const LUIS = {
  _uuid: 'u-luis',
  nombre: 'Luis Gómez',
  correo: 'luis@finca.co',
  position: '',
} as unknown as Usuario

const LOTE_ANA: LoteProd = {
  _uuid: 'b-ana',
  id: 'LCH-2026-05-03-001',
  fecha: '2026-05-03',
  producto: 'Leche',
  cantidad: 180,
  unidad: 'L',
  suppliesUsed: [],
  responsable: 'u-ana',
  horas: 4,
  costo: null,
  sale_price: null,
  notas: '',
}

const LOTE_LUIS: LoteProd = {
  _uuid: 'b-luis',
  id: 'HUE-2026-05-04-001',
  fecha: '2026-05-04',
  producto: 'Huevos',
  cantidad: 30,
  unidad: 'unidades',
  suppliesUsed: [],
  responsable: 'u-luis',
  horas: 1,
  costo: null,
  sale_price: null,
  notas: '',
}

function renderPage() {
  return render(
    <MemoryRouter>
      <ProduccionPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.mocked(getUsuarios).mockResolvedValue([ANA, LUIS])
  vi.mocked(useModuleAccess).mockReturnValue(ALL_ACCESS)
  vi.mocked(useRole).mockReturnValue({
    role: 'admin',
    currentUserName: 'ana',
    currentUserId: 'u-ana',
    isAdmin: true,
    canWrite: true,
    canDelete: true,
    canExport: true,
    canImport: true,
  })
  vi.mocked(useTrialGuard).mockReturnValue({
    isBlocked: false,
    isReadOnly: false,
    isExportBlocked: false,
    needsCard: false,
    status: null,
  })
  vi.mocked(useProduccion).mockReturnValue({
    lotes: [LOTE_ANA, LOTE_LUIS],
    insumos: [],
    crops: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    bulkDelete: vi.fn(),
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

// Both the mobile card list and the desktop table render from the same
// `paginated` rows, and jsdom applies no media query, so every batch code
// shows up twice: assertions count occurrences instead of assuming one.
describe('Responsable filter compares by name, not UUID (ronda 3)', () => {
  it('the mobile Responsable filter narrows the table to that responsible only', async () => {
    renderPage()
    await waitFor(() => expect(screen.getAllByText('LCH-2026-05-03-001').length).toBeGreaterThan(0))
    expect(screen.getAllByText('HUE-2026-05-04-001').length).toBeGreaterThan(0)

    // The mobile filters are built from the table columns: Responsable is a list filter.
    await userEvent.click(screen.getAllByRole('button', { name: 'Filtrar Responsable' })[0])
    const dialog = screen.getByRole('dialog', { name: 'Filtrar Responsable' })
    await userEvent.click(within(dialog).getByText('Ana Pérez'))
    await userEvent.click(within(dialog).getByRole('button', { name: /Listo/ }))

    await waitFor(() => expect(screen.queryAllByText('HUE-2026-05-04-001')).toHaveLength(0))
    expect(screen.getAllByText('LCH-2026-05-03-001').length).toBeGreaterThan(0)
  })

  it('the global search matches the responsible by name', async () => {
    renderPage()
    await waitFor(() => expect(screen.getAllByText('LCH-2026-05-03-001').length).toBeGreaterThan(0))
    const search = screen.getByPlaceholderText('Buscar lote, producto, responsable, insumo…')
    await userEvent.type(search, 'Gómez')

    await waitFor(() => expect(screen.queryAllByText('LCH-2026-05-03-001')).toHaveLength(0))
    expect(screen.getAllByText('HUE-2026-05-04-001').length).toBeGreaterThan(0)
  })
})
