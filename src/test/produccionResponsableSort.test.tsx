import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
  suppliers: true,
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

// Order in which the two batch codes first appear on screen. The mobile card
// list and the desktop table both render from the same sorted rows, so the
// first occurrence of each code gives the sort order either way.
function renderedOrder(): string[] {
  const text = document.body.textContent ?? ''
  return [LOTE_ANA.id, LOTE_LUIS.id].sort((x, y) => text.indexOf(x) - text.indexOf(y))
}

function responsableHeader(): HTMLElement {
  const btn = screen
    .getAllByRole('button')
    .find((b) => b.textContent?.startsWith('Responsable') && b.textContent.includes('▲'))
  if (!btn) throw new Error('Responsable sort header not found')
  return btn
}

describe('Responsable sort resolves by name, not UUID (ronda 4)', () => {
  it('sorts by the resolved name in both directions', async () => {
    // UUIDs sort Luis first ('u-aaa' < 'u-zzz'); names sort Ana first.
    expect(LOTE_LUIS.responsable < LOTE_ANA.responsable).toBe(true)
    expect(ANA.nombre < LUIS.nombre).toBe(true)

    renderPage()
    await waitFor(() => expect(screen.getAllByText('Ana Pérez').length).toBeGreaterThan(0))

    await userEvent.click(responsableHeader())
    expect(renderedOrder()).toEqual([LOTE_ANA.id, LOTE_LUIS.id])

    await userEvent.click(responsableHeader())
    expect(renderedOrder()).toEqual([LOTE_LUIS.id, LOTE_ANA.id])
  })
})
