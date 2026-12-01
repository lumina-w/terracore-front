import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// ── Audit (ronda 2 seguimiento): the "Cantidad"/"Mínimo"/"Costo unitario" range
// filters (Insumos) and the "Costo de compra" column filter (Herramientas) stripped
// every non-digit character while typing, so a decimal boundary (the backend
// stores DecimalField(decimal_places=2) quantities and costs) could never be
// entered, and rows just above/below a decimal threshold could not be told
// apart. ─────────────────────────────────────────────────────────────────────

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
import { useInsumos } from '@/hooks/useInsumos'
import { useHerramientas } from '@/hooks/useHerramientas'
import { InsumosPage } from '@/features/insumos/insumos-page'
import { HerramientasPage } from '@/features/herramientas/herramientas-page'
import type { Insumo } from '@/features/insumos/types'
import type { Herramienta } from '@/features/herramientas/types'

const noop = vi.fn()

function insumo(overrides: Partial<Insumo> = {}): Insumo {
  return {
    _uuid: 'u1',
    id: 'INS-001',
    nombre: 'Concentrado',
    categoria: 'Alimento',
    cantidad: 100,
    minimo: 10,
    unidad: 'kg',
    proveedor: 'Proveedor X',
    ultimaCompra: '2026-01-01',
    unit_cost: 5000,
    nota: null,
    ...overrides,
  }
}

function herramienta(overrides: Partial<Herramienta> = {}): Herramienta {
  return {
    _uuid: 'u1',
    id: 'HER-001',
    nombre: 'Pala',
    condicion: 'Bueno',
    ultimoMantenimiento: '2026-01-01',
    notas: '',
    purchase_cost: 50000,
    maintenance_cost: null,
    ...overrides,
  }
}

function renderPage(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>)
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
})

describe('Insumos: the "Cantidad" range filter keeps decimals', () => {
  beforeEach(() => {
    vi.mocked(useInsumos).mockReturnValue({
      insumos: [
        insumo({ _uuid: 'u1', id: 'INS-001', nombre: 'Bajo el corte', cantidad: 10.4 }),
        insumo({ _uuid: 'u2', id: 'INS-002', nombre: 'Sobre el corte', cantidad: 10.6 }),
      ],
      loading: false,
      error: null,
      refetch: noop,
      create: noop,
      update: noop,
      remove: noop,
      bulkDelete: noop,
      patchNote: noop,
      adjust: noop,
    })
  })

  it('renders one cell per column header, Fecha de creación included', async () => {
    renderPage(<InsumosPage />)
    await screen.findAllByRole('button', { name: 'Bajo el corte' })
    const table = screen
      .getAllByRole('table')
      .find((t) => within(t).queryByRole('columnheader', { name: /Fecha de creación/ }))
    expect(table).toBeDefined()
    const headers = within(table!).getAllByRole('columnheader').length
    const rows = within(table!).getAllByRole('row').slice(1)
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) expect(within(row).getAllByRole('cell')).toHaveLength(headers)
  })

  it('a decimal minimum (comma separator) excludes the row just below it', async () => {
    renderPage(<InsumosPage />)
    // Mobile cards and the desktop table both mount at once (only CSS hides
    // one), and the low-stock summary card lists every row regardless of the
    // column filter, so scope to the row's name button (table + mobile card).
    await screen.findAllByRole('button', { name: 'Bajo el corte' })
    expect(screen.getAllByRole('button', { name: 'Sobre el corte' }).length).toBeGreaterThan(0)

    await userEvent.click(screen.getByLabelText('Filtrar Cantidad en stock'))
    const min = screen.getByPlaceholderText('Mín')
    await userEvent.type(min, '10,5')
    expect(min).toHaveValue('10,5')
    await userEvent.click(screen.getByText('Listo'))

    expect(screen.queryAllByRole('button', { name: 'Bajo el corte' })).toHaveLength(0)
    expect(screen.getAllByRole('button', { name: 'Sobre el corte' }).length).toBeGreaterThan(0)
  })
})

describe('Herramientas: the "Costo de compra" column filter keeps decimals', () => {
  beforeEach(() => {
    vi.mocked(useHerramientas).mockReturnValue({
      herramientas: [
        herramienta({ _uuid: 'u1', id: 'HER-001', nombre: 'Bajo el corte', purchase_cost: 100.4 }),
        herramienta({ _uuid: 'u2', id: 'HER-002', nombre: 'Sobre el corte', purchase_cost: 100.6 }),
      ],
      loading: false,
      error: null,
      refetch: noop,
      create: noop,
      update: noop,
      remove: noop,
      bulkDelete: noop,
    })
  })

  it('a decimal minimum (comma separator) excludes the row just below it', async () => {
    renderPage(<HerramientasPage />)
    await screen.findAllByText('Bajo el corte')
    expect(screen.getAllByText('Sobre el corte').length).toBeGreaterThan(0)

    await userEvent.click(screen.getByLabelText('Filtrar Costo de compra'))
    const min = screen.getByPlaceholderText('Mín')
    await userEvent.type(min, '100,5')
    expect(min).toHaveValue('100,5')
    await userEvent.click(screen.getByRole('button', { name: /Listo/ }))

    expect(screen.queryAllByText('Bajo el corte')).toHaveLength(0)
    expect(screen.getAllByText('Sobre el corte').length).toBeGreaterThan(0)
  })
})
