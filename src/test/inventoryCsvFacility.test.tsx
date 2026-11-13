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

const noop = vi.fn()

function renderPage(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>)
}

async function uploadCsv(csv: string) {
  await userEvent.click(await screen.findByText('Importar CSV o Excel'))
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

describe('Insumos: CSV import resolves the optional "Sede" column', () => {
  const CSV = [
    'ID,Nombre,Categoria,Cantidad,Minimo,Unidad,Proveedor,UltimaCompra,CostoUnitario,Nota,Sede',
    'INS-010,Sal mineralizada,Suplementos,100,20,kg,Solla,2025-01-01,5000,,bodega PRINCIPAL',
    'INS-011,Melaza,Suplementos,50,10,kg,Solla,2025-01-01,3000,,Sede Fantasma',
    'INS-012,Vacuna X,Vacuna,10,2,kg,Solla,2025-01-01,10000,,',
  ].join('\n')

  it('matches a facility name case-insensitively, flags an unknown one and stamps a blank cell with the facility on screen', async () => {
    renderPage(<InsumosPage />)
    await uploadCsv(CSV)

    // 2 of the 3 rows parse clean (the button text is one continuous string,
    // so this also proves the "Sede Fantasma" row was the only one rejected).
    expect(
      await screen.findByText('Columna Sede: "Sede Fantasma" no coincide con ninguna sede'),
    ).toBeInTheDocument()

    await userEvent.click(await screen.findByText('Importar 2 filas'))
    await waitFor(() => expect(importInsumos).toHaveBeenCalled())

    const rows = vi.mocked(importInsumos).mock.calls[0][0]
    const byId = new Map(rows.map((r) => [r.id, r]))
    // Case-insensitive match resolves to the facility's id.
    expect(byId.get('INS-010')?.facility).toBe('fac-1')
    // Blank cell: a facility is mandatory, so it takes the one on screen.
    expect(byId.get('INS-012')?.facility).toBe('fac-2')
  })

  it('refuses a blank cell when several facilities exist and the header is on "all"', async () => {
    screenFacility.id = null
    try {
      renderPage(<InsumosPage />)
      await uploadCsv(CSV)
      await userEvent.click(await screen.findByText('Importar 2 filas'))
      await new Promise((r) => setTimeout(r, 50))
      expect(importInsumos).not.toHaveBeenCalled()
    } finally {
      screenFacility.id = 'fac-2'
    }
  })
})

describe('Herramientas: CSV import resolves the optional "Sede" column', () => {
  const CSV = [
    'ID,Nombre,Condicion,UltimoMantenimiento,CostoCompra,CostoMantenimiento,Notas,Sede',
    'HER-020,Motosierra,Bueno,2026-01-01,0,0,,bodega PRINCIPAL',
    'HER-021,Guadaña,Bueno,2026-01-01,0,0,,Sede Fantasma',
    'HER-022,Pala,Bueno,2026-01-01,0,0,,',
  ].join('\n')

  it('matches a facility name case-insensitively, flags an unknown one and stamps a blank cell with the facility on screen', async () => {
    renderPage(<HerramientasPage />)
    await uploadCsv(CSV)

    expect(
      await screen.findByText('Columna Sede: "Sede Fantasma" no coincide con ninguna sede'),
    ).toBeInTheDocument()

    await userEvent.click(await screen.findByText('Importar 2 filas'))
    await waitFor(() => expect(importHerramientas).toHaveBeenCalled())

    const rows = vi.mocked(importHerramientas).mock.calls[0][0]
    const byId = new Map(rows.map((r) => [r.id, r]))
    expect(byId.get('HER-020')?.facility).toBe('fac-1')
    expect(byId.get('HER-022')?.facility).toBe('fac-2')
  })
})

describe('Herramientas: CSV costs are required, 0 is valid', () => {
  it('flags a missing cost and a negative one, and accepts 0', async () => {
    renderPage(<HerramientasPage />)
    await uploadCsv(
      [
        'ID,Nombre,Condicion,UltimoMantenimiento,CostoCompra,CostoMantenimiento,Notas',
        'HER-030,Azadón,Bueno,2026-01-01,0,0,',
        'HER-031,Rastrillo,Bueno,2026-01-01,,5,',
        'HER-032,Machete,Bueno,2026-01-01,-3,5,',
      ].join('\n'),
    )
    expect(await screen.findByText(/Columna CostoCompra: vacío/)).toBeInTheDocument()
    expect(await screen.findByText(/Columna CostoCompra: "-3"/)).toBeInTheDocument()
    expect(await screen.findByText('Importar 1 fila')).toBeInTheDocument()
  })
})
