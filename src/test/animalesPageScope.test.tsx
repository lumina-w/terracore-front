import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// Page-level tests for the facility scope of the filter-options fetch and for
// the Bogota date of the "new this month" filter (round 5, F4).

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/shared/ScopeBadge', () => ({ ScopeBadge: () => null }))
vi.mock('@/components/animals/AnimalsSummaryCards', () => ({ AnimalsSummaryCards: () => null }))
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
}))

const facilityState: { facilityId: string | null } = { facilityId: null }
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: facilityState.facilityId,
    activeFacility: null,
    facilities: [],
    loading: false,
  }),
}))

vi.mock('@/hooks/useAnimales', () => ({ useAnimales: vi.fn() }))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))

// Keep the real module (the page imports several helpers from it) and only
// replace the paginated fetch that loads the filter options.
vi.mock('@/services/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/auth')>()
  return { ...actual, fetchAllPages: vi.fn() }
})

import { useAnimales } from '@/hooks/useAnimales'
import { useRole } from '@/hooks/useRole'
import { fetchAllPages } from '@/services/auth'
import { AnimalesPage } from '@/features/animales/animales-page'

const load = vi.fn()

function renderPage(url = '/animales') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <AnimalesPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  facilityState.facilityId = null
  vi.mocked(fetchAllPages).mockResolvedValue([])
  vi.mocked(useAnimales).mockReturnValue({
    animals: [],
    allAnimals: [],
    total: 0,
    loading: false,
    error: null,
    load,
    refetch: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    registerExit: vi.fn(),
    revertExit: vi.fn(),
    remove: vi.fn(),
    bulkDelete: vi.fn(),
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
})

afterEach(() => {
  vi.useRealTimers()
})

describe('Animales filter options are scoped to the active facility', () => {
  it('asks for the animals of the active facility', async () => {
    facilityState.facilityId = 'fac-9'
    renderPage()
    await waitFor(() =>
      expect(fetchAllPages).toHaveBeenCalledWith('/api/v1/animals/?page_size=500&facility=fac-9'),
    )
  })

  it('asks for every facility when nothing is selected (consolidated)', async () => {
    renderPage()
    await waitFor(() =>
      expect(fetchAllPages).toHaveBeenCalledWith('/api/v1/animals/?page_size=500'),
    )
  })
})

describe('Animales "new this month" filter uses the Bogota month', () => {
  it('sends the Bogota month, not the browser (UTC) month, in created_month', async () => {
    // 2026-10-01 03:00 UTC is 2026-09-30 22:00 in Bogota: still September.
    // Only Date is faked, so the debounce timer in the page keeps running.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-01T03:00:00Z'))
    // The browser clock of the machine running the test can be in any zone:
    // in UTC (CI) its month would be October, which is what the old code sent.
    renderPage('/animales?new_month=true')
    await waitFor(() =>
      expect(load).toHaveBeenCalledWith(expect.stringContaining('created_month=2026-09')),
    )
    expect(load).not.toHaveBeenCalledWith(expect.stringContaining('created_month=2026-10'))
  })
})
