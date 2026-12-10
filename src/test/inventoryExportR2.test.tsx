import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// ── Admin export goes through the request/check/consume flow, same as every
// other role (audit 2.13 follow-up: Insumos and Herramientas had the admin
// call requestExport + approveExport, auto-approving their own request and
// skipping the backend's real approval gate). ─────────────────────────────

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

import { useRole } from '@/hooks/useRole'
import { useInsumos } from '@/hooks/useInsumos'
import { useHerramientas } from '@/hooks/useHerramientas'
import {
  checkExportApproval,
  consumeExportApproval,
  requestExport,
  approveExport,
} from '@/services/exportRequest'
import { InsumosPage } from '@/features/insumos/insumos-page'
import { HerramientasPage } from '@/features/herramientas/herramientas-page'
import type { Insumo } from '@/features/insumos/types'
import type { Herramienta } from '@/features/herramientas/types'
import { openImportExport } from '@/test/importExportMenu'

vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))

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
  vi.mocked(useInsumos).mockReturnValue({
    insumos: [insumo()],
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
    herramientas: [herramienta()],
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
  vi.mocked(checkExportApproval).mockReset()
  vi.mocked(consumeExportApproval).mockReset()
  vi.mocked(requestExport).mockReset()
  vi.mocked(approveExport).mockReset()
})

const PAGES = [
  { name: 'Insumos', module: 'insumos', render: () => <InsumosPage /> },
  { name: 'Herramientas', module: 'herramientas', render: () => <HerramientasPage /> },
] as const

describe('Admin export goes through the request/check/consume flow (Audit 2.13)', () => {
  for (const page of PAGES) {
    it(`${page.name}: opens the export-request modal when not yet approved, no auto-approval`, async () => {
      vi.mocked(checkExportApproval).mockResolvedValue({ approved: false, id: null })
      renderPage(page.render())
      await openImportExport()
      await userEvent.click(await screen.findByText('Exportar CSV'))
      await waitFor(() => expect(checkExportApproval).toHaveBeenCalledWith(page.module))
      await waitFor(() => expect(screen.getByText('Solicitud de exportación')).toBeInTheDocument())
      expect(requestExport).not.toHaveBeenCalled()
      expect(approveExport).not.toHaveBeenCalled()
    })

    it(`${page.name}: downloads and consumes the approval once the backend approved it, without self-approving`, async () => {
      vi.mocked(checkExportApproval).mockResolvedValue({ approved: true, id: 'exp-1' })
      renderPage(page.render())
      await openImportExport()
      await userEvent.click(await screen.findByText('Exportar CSV'))
      await waitFor(() => expect(checkExportApproval).toHaveBeenCalledWith(page.module))
      await userEvent.click(
        within(await screen.findByRole('dialog', { name: 'Confirmar exportación' })).getByText(
          'Exportar CSV',
        ),
      )
      await waitFor(() => expect(consumeExportApproval).toHaveBeenCalledWith('exp-1'))
      expect(requestExport).not.toHaveBeenCalled()
      expect(approveExport).not.toHaveBeenCalled()
    })
  }
})
