import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// Round 2 follow-up (audit 2.13): Producción's admin export used to skip the
// request/check/consume flow entirely (`if (!isAdmin) { ...flow... } else {
// downloadFile straight away }`), so an admin's export never touched the
// backend at all: no plan gate, no ExportRequest audit trail. Every role,
// admin included, now takes the same checkExportApproval -> (if not
// approved) ExportRequestModal -> (once approved) download +
// consumeExportApproval path, the same one Animales R2 (#178) uses.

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
vi.mock('@/hooks/useProduccion', () => ({ useProduccion: vi.fn() }))

import { useRole } from '@/hooks/useRole'
import { useProduccion } from '@/hooks/useProduccion'
import {
  checkExportApproval,
  consumeExportApproval,
  requestExport,
  approveExport,
} from '@/services/exportRequest'
import { ProduccionPage } from '@/features/produccion/produccion-page'
import type { LoteProd } from '@/features/produccion/types'
import { openImportExport } from '@/test/importExportMenu'

vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))

const noop = vi.fn()

function lote(overrides: Partial<LoteProd> = {}): LoteProd {
  return {
    _uuid: 'u1',
    id: 'LCH-2026-01-01-001',
    fecha: '2026-01-01',
    producto: 'Leche',
    cantidad: 100,
    unidad: 'L',
    suppliesUsed: [],
    responsable: 'ana',
    horas: null,
    costo: null,
    notas: '',
    sale_price: null,
    ...overrides,
  }
}

function renderPage() {
  return render(
    <MemoryRouter>
      <ProduccionPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.mocked(useProduccion).mockReturnValue({
    lotes: [lote()],
    insumos: [],
    crops: [],
    loading: false,
    error: null,
    refetch: noop,
    create: noop,
    update: noop,
    remove: noop,
    bulkDelete: noop,
    voidBatch: noop,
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

describe('Admin export goes through the request/check/consume flow (Audit 2.13)', () => {
  it('opens the export-request modal when not yet approved, instead of downloading straight away', async () => {
    vi.mocked(checkExportApproval).mockResolvedValue({ approved: false, id: null })
    renderPage()
    await openImportExport()
    await userEvent.click(await screen.findByText('Exportar CSV'))
    await waitFor(() => expect(checkExportApproval).toHaveBeenCalledWith('produccion'))
    await waitFor(() => expect(screen.getByText('Solicitud de exportación')).toBeInTheDocument())
    expect(requestExport).not.toHaveBeenCalled()
    expect(approveExport).not.toHaveBeenCalled()
  })

  it('downloads and consumes the approval once the backend approved it, without self-approving', async () => {
    vi.mocked(checkExportApproval).mockResolvedValue({ approved: true, id: 'exp-1' })
    renderPage()
    await openImportExport()
    await userEvent.click(await screen.findByText('Exportar CSV'))
    await waitFor(() => expect(checkExportApproval).toHaveBeenCalledWith('produccion'))
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: 'Confirmar exportación' })).getByText(
        'Exportar CSV',
      ),
    )
    await waitFor(() => expect(consumeExportApproval).toHaveBeenCalledWith('exp-1'))
    expect(requestExport).not.toHaveBeenCalled()
    expect(approveExport).not.toHaveBeenCalled()
  })
})
