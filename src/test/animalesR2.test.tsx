import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// ── Pure CSV-import helpers (Audit 2.2: purchase_price 0 -> null bug) ──────

import { parsePrecioAdqCSV, resolveFacilityIdCSV } from '@/features/animales/animalesService'

describe('parsePrecioAdqCSV', () => {
  it('keeps a literal 0 as 0, not null', () => {
    expect(parsePrecioAdqCSV('0')).toBe(0)
  })

  it('returns null for an empty cell (required)', () => {
    expect(parsePrecioAdqCSV('')).toBeNull()
  })

  it('returns null for non-numeric text', () => {
    expect(parsePrecioAdqCSV('abc')).toBeNull()
  })

  it('parses a normal price', () => {
    expect(parsePrecioAdqCSV('2500000')).toBe(2500000)
  })
})

describe('resolveFacilityIdCSV', () => {
  const facilities = [
    { id: 'f1', name: 'Establo norte' },
    { id: 'f2', name: 'Corral 2' },
  ]

  it('matches a facility name case-insensitively', () => {
    expect(resolveFacilityIdCSV('establo NORTE', facilities)).toBe('f1')
  })

  it('returns null for a blank cell', () => {
    expect(resolveFacilityIdCSV('', facilities)).toBeNull()
  })

  it('returns null when nothing matches', () => {
    expect(resolveFacilityIdCSV('Sede inexistente', facilities)).toBeNull()
  })
})

// ── animalesService: facility mapping (Audit 2.1/2.2) ──────────────────────

import { fromBackend, toBackend } from '@/features/animales/animalesService'
import type { BackendAnimal } from '@/features/animales/types'

function backendAnimal(overrides: Partial<BackendAnimal> = {}): BackendAnimal {
  return {
    id: 'id-1',
    code: 'A1',
    name: 'Lola',
    type: 'bovino',
    breed: 'Holstein',
    birth_date: '2020-01-15',
    weight_kg: '500.00',
    health_status: 'sano',
    location: 'Establo Norte',
    purchase_price: '2000000.00',
    note: '',
    ...overrides,
  }
}

describe('animalesService facility mapping', () => {
  it('fromBackend maps facility through', () => {
    const a = fromBackend(backendAnimal({ facility: 'fac-1' }))
    expect(a.facility).toBe('fac-1')
  })

  it('fromBackend maps a missing facility to null', () => {
    const a = fromBackend(backendAnimal())
    expect(a.facility).toBeNull()
  })

  it('toBackend forwards an explicit facility', () => {
    const payload = toBackend({ facility: 'fac-2' })
    expect(payload.facility).toBe('fac-2')
  })

  it('toBackend omits facility when the caller never set it', () => {
    const payload = toBackend({ nombre: 'Lola' })
    expect(payload.facility).toBeUndefined()
  })

  it('toBackend forwards an explicit null (unassign)', () => {
    const payload = toBackend({ facility: null })
    expect(payload.facility).toBeNull()
  })
})

// ── AnimalesPage: table + export flow ──────────────────────────────────────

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
}))

const FACILITIES = [
  {
    id: 'fac-1',
    name: 'Establo norte',
    type: 'farm',
    address: '',
    is_active: true,
    created_at: '',
  },
  { id: 'fac-2', name: 'Corral 2', type: 'pen', address: '', is_active: true, created_at: '' },
]

vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: null,
    activeFacility: null,
    facilities: FACILITIES,
    loading: false,
  }),
}))

const noop = vi.fn()
vi.mock('@/hooks/useAnimales', () => ({ useAnimales: vi.fn() }))

import { useAnimales } from '@/hooks/useAnimales'
import { useRole } from '@/hooks/useRole'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { AnimalesPage } from '@/features/animales/animales-page'
import type { Animal } from '@/features/animales/types'
import { openImportExport } from '@/test/importExportMenu'

vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))

function animal(overrides: Partial<Animal> = {}): Animal {
  return {
    _uuid: 'u1',
    id: 'BOV-001',
    nombre: 'Lola',
    tipo: 'Bovino',
    raza: 'Holstein',
    nacimiento: '2020-01-15',
    peso: 500,
    salud: 'Saludable',
    ubicacion: 'Establo Norte',
    purchase_price: 2000000,
    note: null,
    ...overrides,
  }
}

function renderPage() {
  return render(
    <MemoryRouter>
      <AnimalesPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.mocked(useAnimales).mockReturnValue({
    animals: [animal({ facility: 'fac-1' })],
    allAnimals: [animal({ facility: 'fac-1' })],
    total: 1,
    loading: false,
    error: null,
    load: noop,
    refetch: noop,
    create: noop,
    update: noop,
    registerExit: noop,
    revertExit: noop,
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
})

describe('Animales table shows the facility name (Audit 2.1/2.2)', () => {
  it('renders the facility name for a scoped row', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('Establo norte')).toBeInTheDocument())
  })
})

describe('Edit form offers a facility selector to reassign the animal (Audit 2.1/2.2)', () => {
  it('shows the Sede selector pre-filled with the row facility', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: /^Editar / }))
    // The table header also reads "Sede" (Audit 2.1/2.2, the table column);
    // scope to the form's <label> to find the selector specifically.
    expect(await screen.findByText('Sede', { selector: 'label' })).toBeInTheDocument()
    // "Establo norte" shows twice now: once in the table cell (behind the
    // modal) and once as the selector's current value.
    expect(screen.getAllByText('Establo norte').length).toBeGreaterThanOrEqual(2)
  })
})

describe('Admin export goes through the request/check/consume flow (Audit 2.13)', () => {
  it('opens the export-request modal when not yet approved, instead of downloading straight from Dexie', async () => {
    vi.mocked(checkExportApproval).mockResolvedValue({ approved: false, id: null })
    renderPage()
    await openImportExport()
    await userEvent.click(await screen.findByText('Exportar CSV'))
    await waitFor(() => expect(checkExportApproval).toHaveBeenCalledWith('animales'))
    await waitFor(() => expect(screen.getByText('Solicitud de exportación')).toBeInTheDocument())
  })

  it('downloads and consumes the approval once the backend approved it', async () => {
    vi.mocked(checkExportApproval).mockResolvedValue({ approved: true, id: 'exp-1' })
    renderPage()
    await openImportExport()
    await userEvent.click(await screen.findByText('Exportar CSV'))
    await waitFor(() => expect(checkExportApproval).toHaveBeenCalledWith('animales'))
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: 'Confirmar exportación' })).getByText(
        'Exportar CSV',
      ),
    )
    await waitFor(() => expect(consumeExportApproval).toHaveBeenCalledWith('exp-1'))
  })
})

// ── CSV Template validation (Audit R3: example row prices) ──────────────────
describe('CSV template example rows', () => {
  it('parses BOV-001 example price correctly', () => {
    // BOV-001,Lola,Bovino,Holstein,2024-03-21,445,Saludable,Establo norte,2500000,...
    expect(parsePrecioAdqCSV('2500000')).toBe(2500000)
  })

  it('parses POR-001 example price correctly', () => {
    // POR-001,Manchas,Porcino,Duroc,2023-08-10,120,Saludable,Corral 2,800000,...
    expect(parsePrecioAdqCSV('800000')).toBe(800000)
  })

  it('still correctly handles zero price', () => {
    // Validate that 0 is accepted as a valid price (not converted to null)
    expect(parsePrecioAdqCSV('0')).toBe(0)
  })
})
