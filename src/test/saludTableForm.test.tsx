import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// Salud animal tables and event form: every header has its cell, the user id
// of the vet never reaches the screen and system-only fields stay out of the form.

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/shared/ScopeBadge', () => ({ ScopeBadge: () => null }))
let mockFacilityId: string | null = null
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: mockFacilityId }),
}))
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
vi.mock('@/hooks/useSaludAnimal', () => ({ useSaludAnimal: vi.fn() }))
vi.mock('@/hooks/useAnimales', () => ({ useAnimales: vi.fn() }))
vi.mock('@/hooks/useInsumos', () => ({ useInsumos: vi.fn() }))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))

import { useRole } from '@/hooks/useRole'
import { useSaludAnimal } from '@/hooks/useSaludAnimal'
import { useAnimales } from '@/hooks/useAnimales'
import { useInsumos } from '@/hooks/useInsumos'
import { SaludAnimalPage } from '@/features/salud-animal/salud-animal-page'
import type { VacunaRecord } from '@/features/salud-animal/types'
import type { Usuario } from '@/features/usuarios/types'

const noop = vi.fn()

const RECORD: VacunaRecord = {
  _uuid: 'vac-1',
  id: 'VAC-001',
  animalId: 'ani-1',
  vacuna: 'Aftosa',
  aplicada: '2026-01-20T08:30:00-05:00',
  dosis: 2,
  unidad: 'ml',
  veterinario: 'vet-1',
  proxima: '2026-07-20',
  proximaAplicada: false,
  resultado: 'exitoso',
  treatment_cost: 25000,
  createdAt: '2026-01-20T08:30:00-05:00',
  is_expired: false,
  is_due_soon: false,
}

const ANIMAL = {
  _uuid: 'ani-1',
  id: 'BOV-001',
  nombre: 'Lucera',
  tipo: 'Bovino',
  raza: 'Holstein',
  salud: 'Saludable',
}

const VET: Usuario = {
  _uuid: 'vet-1',
  id: 'USR-001',
  nombre: 'Dra. Ana Pérez',
  rol: 'Operario',
  correo: 'ana@finca.co',
  telefono: '',
  position: 'Veterinario',
  documento: '',
  company_direction: '',
  farm_name: '',
  nit: '',
  avatar: null,
  activo: true,
  ultimoAcceso: '',
  ingreso: '',
}

function renderPage(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <SaludAnimalPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  mockFacilityId = null
  vi.mocked(useSaludAnimal).mockReturnValue({
    vacunas: [RECORD],
    vets: [VET],
    vetsLoaded: true,
    loading: false,
    error: null,
    refetch: noop,
    create: noop,
    update: noop,
    remove: noop,
  })
  vi.mocked(useAnimales).mockReturnValue({
    animals: [ANIMAL],
    total: 1,
    loading: false,
    error: null,
    load: noop,
    refetch: noop,
    create: noop,
    update: noop,
    remove: noop,
    bulkDelete: noop,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any)
  vi.mocked(useInsumos).mockReturnValue({
    insumos: [],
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

function desktopTable(): HTMLTableElement {
  const table = document.querySelector('table')
  if (!table) throw new Error('no table rendered')
  return table
}

describe('Salud animal Historial table', () => {
  it('renders one cell per header, with the creation date before Notas', async () => {
    renderPage('/salud-animal?tab=historial')
    await screen.findAllByText('Lucera')
    const table = desktopTable()
    const headers = [...table.querySelectorAll('thead th')].map((th) => th.textContent?.trim())
    const cells = [...table.querySelectorAll('tbody tr:first-child td')]
    expect(cells).toHaveLength(headers.length)
    const at = headers.findIndex((h) => h?.startsWith('Fecha creación'))
    expect(at).toBeGreaterThan(-1)
    expect(headers[at + 1]).toMatch(/^Notas/)
    expect(cells[at].textContent).toBe('20/01/2026')
  })

  it('shows no system-only columns', async () => {
    renderPage('/salud-animal?tab=historial')
    await screen.findAllByText('Lucera')
    const headers = [...desktopTable().querySelectorAll('thead th')].map((th) => th.textContent)
    for (const label of [
      'Movimiento dosis',
      'Costo producto',
      'Próxima vencida',
      'Estado anterior',
    ]) {
      expect(headers.some((h) => h?.includes(label))).toBe(false)
    }
  })

  it('keeps historical events in the facility where they occurred when an animal rotates facilities', async () => {
    const rotatedEvents: VacunaRecord[] = [
      { ...RECORD, _uuid: 'vac-norte', id: 'VAC-001', vacuna: 'Aftosa Norte', sede: 'f-north' },
      { ...RECORD, _uuid: 'vac-sur', id: 'VAC-002', vacuna: 'Brucelosis Sur', sede: 'f-south' },
    ]
    vi.mocked(useSaludAnimal).mockReturnValue({
      vacunas: rotatedEvents,
      vets: [VET],
      vetsLoaded: true,
      loading: false,
      error: null,
      refetch: noop,
      create: noop,
      update: noop,
      remove: noop,
    })

    mockFacilityId = 'f-north'
    const { unmount } = renderPage('/salud-animal?tab=historial')
    await screen.findAllByText('Aftosa Norte')
    expect(screen.queryByText('Brucelosis Sur')).not.toBeInTheDocument()
    unmount()

    mockFacilityId = 'f-south'
    renderPage('/salud-animal?tab=historial')
    await screen.findAllByText('Brucelosis Sur')
    expect(screen.queryByText('Aftosa Norte')).not.toBeInTheDocument()
  })
})

describe('Salud animal Por animal tab', () => {
  it('shows the name of the responsible vet, not the user id', async () => {
    renderPage('/salud-animal?tab=por-animal')
    await screen.findAllByText('Lucera')
    expect(screen.getAllByText('Dra. Ana Pérez').length).toBeGreaterThan(0)
    expect(screen.queryByText('vet-1')).not.toBeInTheDocument()
  })
})

describe('Salud animal event form', () => {
  it('a new event shows no system fields', async () => {
    renderPage('/salud-animal?tab=por-animal')
    await userEvent.click((await screen.findAllByRole('button', { name: /Agregar vacuna/ }))[0])
    await screen.findByText('Nuevo evento de salud')
    expect(screen.queryByText('Código')).not.toBeInTheDocument()
    expect(screen.queryByText('Movimiento de dosis')).not.toBeInTheDocument()
    expect(screen.queryByText('Costo de producto')).not.toBeInTheDocument()
  })

  it('an edit shows the code read-only and still no system-only fields', async () => {
    renderPage('/salud-animal?tab=historial')
    await screen.findAllByText('Lucera')
    await userEvent.click(screen.getAllByRole('button', { name: 'Editar' })[0])
    expect(await screen.findByText('Código')).toBeInTheDocument()
    expect(screen.getByDisplayValue('VAC-001')).toBeDisabled()
    expect(screen.queryByText('Movimiento de dosis')).not.toBeInTheDocument()
    expect(screen.queryByText('Próxima dosis vencida')).not.toBeInTheDocument()
  })
})
