import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// ── Audit (ronda 2 seguimiento): la plantilla CSV de insumos y herramientas
// no tenía columna "Sede", solo se usaba la sede activa al importar. Igual
// que en Animales (R2, #178): columna opcional, nombre sin distinguir
// mayúsculas, error de fila si no coincide con ninguna sede, sede activa si
// viene vacía o si la columna no existe. ────────────────────────────────────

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
  checkExportApproval: vi.fn().mockResolvedValue({ approved: true, id: 'exp-1' }),
  consumeExportApproval: vi.fn(),
  requestExport: vi.fn(),
  approveExport: vi.fn(),
}))
vi.mock('@/hooks/useInsumos', () => ({ useInsumos: vi.fn() }))
vi.mock('@/hooks/useHerramientas', () => ({ useHerramientas: vi.fn() }))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))

const FACILITIES = [
  {
    id: 'fac-1',
    name: 'Bodega Principal',
    type: 'farm',
    address: '',
    is_active: true,
    created_at: '',
  },
  { id: 'fac-2', name: 'Corral 2', type: 'pen', address: '', is_active: true, created_at: '' },
]

const screenFacility = vi.hoisted(() => ({ id: 'fac-2' as string | null }))

vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: screenFacility.id,
    setFacilityId: vi.fn(),
    activeFacility: null,
    facilities: FACILITIES,
    loading: false,
  }),
}))

vi.mock('@/features/insumos/insumosService', async () => {
  const actual = await vi.importActual<object>('@/features/insumos/insumosService')
  return { ...actual, importInsumos: vi.fn() }
})
vi.mock('@/features/herramientas/herramientasService', () => ({
  importHerramientas: vi.fn(),
}))

import { useRole } from '@/hooks/useRole'
import { useInsumos } from '@/hooks/useInsumos'
import { useHerramientas } from '@/hooks/useHerramientas'
import { importInsumos } from '@/features/insumos/insumosService'
import { importHerramientas } from '@/features/herramientas/herramientasService'
import { InsumosPage } from '@/features/insumos/insumos-page'
import { HerramientasPage } from '@/features/herramientas/herramientas-page'
import { openImportExport } from '@/test/importExportMenu'

const noop = vi.fn()

function renderPage(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>)
}

async function uploadCsv(csv: string) {
  await openImportExport()
  await userEvent.click(await screen.findByText('Importar CSV'))
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  const file = new File([csv], 'plantilla.csv', { type: 'text/csv' })
  await userEvent.upload(input, file)
}

beforeEach(() => {
  vi.mocked(useInsumos).mockReturnValue({
    insumos: [],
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
  vi.mocked(useHerramientas).mockReturnValue({
    herramientas: [],
    loading: false,
    error: null,
    refetch: noop,
    create: noop,
    update: noop,
    remove: noop,
    bulkDelete: noop,
  })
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
  vi.mocked(importInsumos).mockReset().mockResolvedValue({ created: 0, errors: [], total: 0 })
  vi.mocked(importHerramientas).mockReset().mockResolvedValue({ created: 0, errors: [], total: 0 })
})

describe('Insumos: CSV import resolves the "Sede" column', () => {
  const CSV = [
    'ID,Nombre,Categoria,Cantidad,Unidad,Minimo,Proveedor,Ubicación,UltimaCompra,CostoUnitario,Notas,Sede',
    'SUP-010,Sal mineralizada,Suplementos,100,kg,20,Solla,Bodega 1,2025-01-01,5000,,bodega PRINCIPAL',
    'SUP-011,Melaza,Suplementos,50,kg,10,Solla,Bodega 1,2025-01-01,3000,,Sede Fantasma',
    'VAC-012,Vacuna X,Vacuna,10,kg,2,Solla,Bodega 1,2025-01-01,10000,,',
    'FER-013,Urea,Fertilizante,10,kg,2,Solla,Bodega 1,2025-01-01,0,,Corral 2',
  ].join('\n')

  it('matches a facility name case-insensitively and refuses an unknown or, with several facilities, a blank one', async () => {
    renderPage(<InsumosPage />)
    await uploadCsv(CSV)

    expect(
      await screen.findByText(/Columna Sede: "Sede Fantasma" no es una sede registrada/),
    ).toBeInTheDocument()
    expect(screen.getByText(/Columna Sede: vacía/)).toBeInTheDocument()

    await userEvent.click(await screen.findByText('Importar 2 filas'))
    await waitFor(() => expect(importInsumos).toHaveBeenCalled())

    const rows = vi.mocked(importInsumos).mock.calls[0][0]
    const byId = new Map(rows.map((r) => [r.id, r]))
    expect([...byId.keys()]).toEqual(['SUP-010', 'FER-013'])
    expect(byId.get('SUP-010')?.facility).toBe('fac-1')
    expect(byId.get('FER-013')?.facility).toBe('fac-2')
    // The stock travels with the row: the server records it as the initial
    // inventory when it creates the supply, no follow-up adjustment.
    expect(byId.get('SUP-010')?.cantidad).toBe(100)
    expect(byId.get('FER-013')?.cantidad).toBe(10)
  })
})

describe('Herramientas: CSV import resolves the optional "Sede" column', () => {
  const CSV = [
    'ID,Nombre,Condicion,UltimoMantenimiento,CostoCompra,CostoMantenimiento,Notas,Sede',
    'HER-020,Motosierra,Bueno,2026-01-01,0,0,,bodega PRINCIPAL',
    'HER-021,Guadaña,Bueno,2026-01-01,0,0,,Sede Fantasma',
    'HER-022,Pala,Bueno,2026-01-01,0,0,,',
  ].join('\n')

  it('matches a facility name case-insensitively, flags an unknown one and, with two facilities, a blank one', async () => {
    renderPage(<HerramientasPage />)
    await uploadCsv(CSV)

    expect(
      await screen.findByText(/Columna Sede: "Sede Fantasma" no es una sede registrada/),
    ).toBeInTheDocument()
    expect(
      await screen.findByText(/Columna Sede: vacía. Con más de una sede debes indicar/),
    ).toBeInTheDocument()

    await userEvent.click(await screen.findByText('Importar 1 fila'))
    await waitFor(() => expect(importHerramientas).toHaveBeenCalled())

    const rows = vi.mocked(importHerramientas).mock.calls[0][0]
    expect(rows.map((r) => [r.id, r.facility])).toEqual([['HER-020', 'fac-1']])
  })
})

describe('Herramientas: CSV costs are required, 0 is valid', () => {
  it('flags a missing cost and a negative one, and accepts 0', async () => {
    renderPage(<HerramientasPage />)
    await uploadCsv(
      [
        'ID,Nombre,Condicion,UltimoMantenimiento,CostoCompra,CostoMantenimiento,Notas,Sede',
        'HER-030,Azadón,Bueno,2026-01-01,0,0,,Corral 2',
        'HER-031,Rastrillo,Bueno,2026-01-01,,5,,Corral 2',
        'HER-032,Machete,Bueno,2026-01-01,-3,5,,Corral 2',
      ].join('\n'),
    )
    expect(await screen.findByText(/Columna Costo de compra: vacío/)).toBeInTheDocument()
    expect(await screen.findByText(/Columna Costo de compra: "-3"/)).toBeInTheDocument()
    expect(await screen.findByText('Importar 1 fila')).toBeInTheDocument()
  })
})
