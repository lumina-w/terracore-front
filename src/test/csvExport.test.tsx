import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/shared/ScopeBadge', () => ({ ScopeBadge: () => null }))

vi.mock('@/hooks/useModuleAccess', () => ({ useModuleAccess: vi.fn() }))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
vi.mock('@/hooks/useTrialGuard', () => ({ useTrialGuard: vi.fn() }))
vi.mock('@/hooks/useHerramientas', () => ({ useHerramientas: vi.fn() }))
vi.mock('@/hooks/useInsumos', () => ({ useInsumos: vi.fn() }))
vi.mock('@/hooks/useProduccion', () => ({ useProduccion: vi.fn() }))
vi.mock('@/hooks/useAnimales', () => ({ useAnimales: vi.fn() }))

import { useModuleAccess } from '@/hooks/useModuleAccess'
import type { ModuleAccess } from '@/hooks/useModuleAccess'
import { useRole } from '@/hooks/useRole'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { useHerramientas } from '@/hooks/useHerramientas'
import { useInsumos } from '@/hooks/useInsumos'
import { useProduccion } from '@/hooks/useProduccion'
import { useAnimales } from '@/hooks/useAnimales'

import { HerramientasPage } from '@/features/herramientas/herramientas-page'
import { InsumosPage } from '@/features/insumos/insumos-page'
import { ProduccionPage } from '@/features/produccion/produccion-page'
import { AnimalesPage } from '@/features/animales/animales-page'
import { openImportExport } from '@/test/importExportMenu'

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

/**
 * The four offline-first inventory pages that carry an "Exportar CSV" button.
 * They are listed together because the gate has to hold on all of them: an
 * export left open on one page sells Semilla the feature the other three hide.
 */
const PAGES = [
  { name: 'Herramientas', render: () => <HerramientasPage /> },
  { name: 'Insumos', render: () => <InsumosPage /> },
  { name: 'Producción', render: () => <ProduccionPage /> },
  { name: 'Animales', render: () => <AnimalesPage /> },
] as const

const noop = vi.fn()

function renderPage(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>)
}

beforeEach(() => {
  vi.mocked(useTrialGuard).mockReturnValue({
    isBlocked: false,
    isReadOnly: false,
    isExportBlocked: false,
    needsCard: false,
    status: null,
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
  const crud = { refetch: noop, create: noop, update: noop, remove: noop }
  vi.mocked(useHerramientas).mockReturnValue({
    herramientas: [],
    loading: false,
    error: null,
    ...crud,
    bulkDelete: noop,
  })
  vi.mocked(useInsumos).mockReturnValue({
    insumos: [],
    loading: false,
    error: null,
    ...crud,
    bulkDelete: noop,
    patchNote: noop,
    adjust: noop,
  })
  vi.mocked(useProduccion).mockReturnValue({
    lotes: [],
    insumos: [],
    crops: [],
    loading: false,
    error: null,
    ...crud,
    bulkDelete: noop,
    voidBatch: noop,
  })
  vi.mocked(useAnimales).mockReturnValue({
    animals: [],
    allAnimals: [],
    total: 0,
    loading: false,
    error: null,
    load: noop,
    ...crud,
    registerExit: noop,
    revertExit: noop,
    bulkDelete: noop,
  })
})

describe('CSV export button follows the plan: Semilla does not see it', () => {
  for (const page of PAGES) {
    it(`${page.name}: the export button is hidden when the plan does not sell it`, () => {
      vi.mocked(useModuleAccess).mockReturnValue({ ...ALL_ACCESS, csvExport: false })
      renderPage(page.render())
      expect(screen.queryByText('Exportar CSV')).not.toBeInTheDocument()
    })

    it(`${page.name}: with no rows the export button is disabled`, async () => {
      vi.mocked(useModuleAccess).mockReturnValue(ALL_ACCESS)
      renderPage(page.render())
      await openImportExport()
      expect(screen.getByRole('button', { name: /Exportar CSV/ })).toBeDisabled()
    })

    it(`${page.name}: Semilla still imports, without the export button`, async () => {
      vi.mocked(useModuleAccess).mockReturnValue({ ...ALL_ACCESS, csvExport: false })
      renderPage(page.render())
      await openImportExport()
      expect(screen.getByText('Importar CSV o Excel')).toBeInTheDocument()
      expect(screen.queryByText('Exportar CSV')).not.toBeInTheDocument()
    })
  }
})
