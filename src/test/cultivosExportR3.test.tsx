import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// Round 3 follow-up (audit 2.13, section 4 of the round 2 report): Cultivos'
// admin export used to skip the request/check/consume flow entirely
// (`if (!isAdmin) { ...flow... } else { triggerDownload straight away }`), so
// an admin's export never touched the backend at all: no plan gate, no
// ExportRequest audit trail. Every role, admin included, now takes the same
// checkExportApproval -> (if not approved) ExportRequestModal -> (once
// approved) download + consumeExportApproval path already used by Animales
// (#178) and Producción (#179).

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
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: null,
    setFacilityId: vi.fn(),
    activeFacility: null,
    facilities: [],
    loading: false,
  }),
}))
vi.mock('@/services/csvActivity', () => ({ logCsvActivity: vi.fn() }))
vi.mock('@/services/exportRequest', () => ({
  checkExportApproval: vi.fn(),
  consumeExportApproval: vi.fn(),
  requestExport: vi.fn(),
  approveExport: vi.fn(),
}))
vi.mock('@/hooks/useCultivos', () => ({ useCultivos: vi.fn() }))

import { useRole } from '@/hooks/useRole'
import { useCultivos } from '@/hooks/useCultivos'
import {
  checkExportApproval,
  consumeExportApproval,
  requestExport,
  approveExport,
} from '@/services/exportRequest'
import { CultivosPage } from '@/features/cultivos/cultivos-page'
import type { Crop } from '@/features/cultivos/types'
import { openImportExport } from '@/test/importExportMenu'

vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))

const noop = vi.fn()

function crop(overrides: Partial<Crop> = {}): Crop {
  return {
    id: 'c1',
    code: 'PLA-001',
    type: 'frutales',
    name: 'Plátano',
    location: 'Lote 1',
    variety: 'Hartón',
    area_hectares: '2.50',
    planting_date: '2026-01-15',
    status: 'activo',
    close_reason: null,
    closed_at: null,
    loss_cause: '',
    close_note: '',
    partial_losses: [],
    facility: null,
    note: '',
    ...overrides,
  }
}

function renderPage() {
  return render(
    <MemoryRouter>
      <CultivosPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.mocked(useCultivos).mockReturnValue({
    crops: [crop()],
    loading: false,
    error: null,
    refetch: noop,
    create: noop,
    update: noop,
    remove: noop,
    bulkRemove: noop,
    closeCycle: noop,
    reopenCycle: noop,
    savePartialLosses: noop,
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
    await waitFor(() => expect(checkExportApproval).toHaveBeenCalledWith('cultivos'))
    await waitFor(() => expect(screen.getByText('Solicitud de exportación')).toBeInTheDocument())
    expect(requestExport).not.toHaveBeenCalled()
    expect(approveExport).not.toHaveBeenCalled()
  })

  it('downloads and consumes the approval once the backend approved it, without self-approving', async () => {
    vi.mocked(checkExportApproval).mockResolvedValue({ approved: true, id: 'exp-1' })
    renderPage()
    await openImportExport()
    await userEvent.click(await screen.findByText('Exportar CSV'))
    await waitFor(() => expect(checkExportApproval).toHaveBeenCalledWith('cultivos'))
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
