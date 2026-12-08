import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// An overdue or cancelled account is read-only so that it stops using the
// service without paying, not so that its data is kept from it: the backend
// leaves the export flow open for both, and only a trial that ended (which
// never had a subscription) loses it. The export button therefore follows
// `isExportBlocked` of `useTrialGuard`, never the write guard.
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
vi.mock('@/hooks/useTrialGuard', () => ({ useTrialGuard: vi.fn() }))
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
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))

import { useRole } from '@/hooks/useRole'
import { useCultivos } from '@/hooks/useCultivos'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { checkExportApproval } from '@/services/exportRequest'
import { CultivosPage } from '@/features/cultivos/cultivos-page'
import type { Crop } from '@/features/cultivos/types'
import { openImportExport } from '@/test/importExportMenu'

const noop = vi.fn()

const CROP: Crop = {
  id: 'c1',
  code: 'PLA-001',
  type: 'frutales',
  name: 'Plátano',
  variety: 'Hartón',
  area_hectares: '2.50',
  planting_date: '2026-01-15',
  status: 'activo',
  close_reason: null,
  closed_at: null,
  loss_cause: '',
  close_note: '',
  partial_losses: [],
  location: '',
  facility: null,
  note: '',
}

/** What `useTrialGuard` answers for each billing state (see `useTrialGuard.test.ts`). */
const GUARD = {
  pastDue: { isBlocked: false, isReadOnly: true, isExportBlocked: false },
  cancelled: { isBlocked: true, isReadOnly: false, isExportBlocked: false },
  trialOver: { isBlocked: true, isReadOnly: false, isExportBlocked: true },
} as const

function renderAs(state: keyof typeof GUARD) {
  vi.mocked(useTrialGuard).mockReturnValue({ ...GUARD[state], needsCard: false, status: null })
  return render(
    <MemoryRouter>
      <CultivosPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.mocked(useCultivos).mockReturnValue({
    crops: [CROP],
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
  vi.mocked(checkExportApproval).mockResolvedValue({ approved: false, id: null })
})

describe('exporting from a read-only account', () => {
  for (const state of ['pastDue', 'cancelled'] as const) {
    it(`${state}: the export goes on to its request flow, with no billing modal`, async () => {
      renderAs(state)
      await openImportExport()
      await userEvent.click(await screen.findByText('Exportar CSV'))

      await waitFor(() => expect(checkExportApproval).toHaveBeenCalledWith('cultivos'))
      await waitFor(() => expect(screen.getByText('Solicitud de exportación')).toBeInTheDocument())
      expect(screen.queryByText('Plan requerido')).toBeNull()
      expect(screen.queryByText('Acceso de solo lectura')).toBeNull()
    })
  }

  it('trialOver: the export is stopped and the plan modal opens', async () => {
    renderAs('trialOver')
    await openImportExport()
    await userEvent.click(await screen.findByText('Exportar CSV'))

    expect(await screen.findByText('Plan requerido')).toBeInTheDocument()
    expect(checkExportApproval).not.toHaveBeenCalled()
  })
})
