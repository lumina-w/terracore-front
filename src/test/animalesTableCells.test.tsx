import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// Every header of the Animales table has its cell in the same position.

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
import type { Animal } from '@/features/animales/types'
import { AnimalesPage } from '@/features/animales/animales-page'

const load = vi.fn()

const LOLA: Animal = {
  _uuid: 'u1',
  id: 'BOV-001',
  nombre: 'Lola',
  tipo: 'Bovino',
  raza: 'Holstein',
  nacimiento: '2024-03-21',
  peso: 445,
  salud: 'Saludable',
  ubicacion: 'Potrero 1',
  facility: null,
  purchase_price: 2500000,
  acquired_at: '2024-04-01',
  note: 'Mansa',
  created_at: '2026-02-03T10:00:00-05:00',
}

function renderPage(url = '/animales') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <AnimalesPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(fetchAllPages).mockResolvedValue([])
  vi.mocked(useAnimales).mockReturnValue({
    animals: [LOLA],
    total: 1,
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

describe('Animales table', () => {
  it('renders one cell per header, with the creation date right before Notas', async () => {
    renderPage()
    await screen.findAllByText('Lola')
    const table = document.querySelector('table')!
    const headers = [...table.querySelectorAll('thead th')].map((th) => th.textContent?.trim())
    const cells = [...table.querySelectorAll('tbody tr:first-child td')]
    expect(cells).toHaveLength(headers.length)
    const at = headers.findIndex((h) => h?.startsWith('Fecha creación'))
    expect(at).toBeGreaterThan(-1)
    expect(headers[at + 1]).toMatch(/^Notas/)
    expect(cells[at].textContent).toBe('03/02/2026')
    expect(cells[at + 1].textContent).toContain('Mansa')
  })
})
