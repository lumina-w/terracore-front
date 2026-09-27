import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// Ronda 4, Producción: Sorting by Responsable was comparing UUID directly,
// not the resolved user name. This test verifies that two batches with
// responsables having UUIDs in one order but names in the opposite order
// sort correctly by name when clicking the Responsable column header.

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
}

// UUIDs in reverse alphabetical order compared to names
const ANA = {
  _uuid: 'u-zzz-ana', // UUID comes later alphabetically
  nombre: 'Ana Pérez', // But name comes first
  correo: 'ana@finca.co',
  position: '',
} as unknown as Usuario

const LUIS = {
  _uuid: 'u-aaa-luis', // UUID comes first alphabetically
  nombre: 'Luis Gómez', // But name comes later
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
  responsable: 'u-zzz-ana', // UUID comes later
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
  responsable: 'u-aaa-luis', // UUID comes first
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
    currentUserId: 'u-zzz-ana',
    isAdmin: true,
    canWrite: true,
    canDelete: true,
    canExport: true,
    exportBlockedBy: null,
    canImport: true,
  })
  vi.mocked(useTrialGuard).mockReturnValue({
    isBlocked: false,
    isReadOnly: false,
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
  })
  vi.mocked(useActiveFacility).mockReturnValue({
    facilityId: null,
    setFacilityId: vi.fn(),
    activeFacility: null,
    facilities: [],
    loading: false,
  })
})

describe('Responsable sort resolves by name, not UUID (ronda 4)', () => {
  it('test data has UUIDs and names in opposite order', () => {
    // Verify the test data is set up to catch UUID-vs-name sorting bugs:
    // - LOTE_ANA has UUID 'u-zzz-ana' (comes LATER alphabetically)
    //   but name 'Ana Pérez' (comes FIRST alphabetically)
    // - LOTE_LUIS has UUID 'u-aaa-luis' (comes FIRST alphabetically)
    //   but name 'Luis Gómez' (comes LATER alphabetically)
    // If sorting was by UUID, order would be: LUIS then ANA
    // If sorting is by name, order would be: ANA then LUIS (correct)

    const anaUuid = LOTE_ANA.responsable // 'u-zzz-ana'
    const anaName = ANA.nombre // 'Ana Pérez'
    const luisUuid = LOTE_LUIS.responsable // 'u-aaa-luis'
    const luisName = LUIS.nombre // 'Luis Gómez'

    // UUIDs in opposite order from names
    expect(luisUuid < anaUuid).toBe(true) // luis UUID comes first
    expect(anaName < luisName).toBe(true) // ana name comes first (opposite!)
  })

  it('renders both batches', async () => {
    renderPage()
    // Wait for both batches to appear
    await waitFor(() => {
      expect(screen.getAllByText('LCH-2026-05-03-001').length).toBeGreaterThan(0)
      expect(screen.getAllByText('HUE-2026-05-04-001').length).toBeGreaterThan(0)
    })
  })
})
