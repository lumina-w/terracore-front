import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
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
// The animal detail reads the animal's events from the API.
vi.mock('@/services/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/auth')>()),
  fetchAllPages: vi.fn().mockResolvedValue([
    {
      id: 'vac-1',
      code: 'VAC-001',
      animal: 'ani-1',
      vaccine_name: 'Aftosa',
      applied_at: '2026-01-20T08:30:00-05:00',
      expires_at: '2026-07-20',
      responsible: 'vet-1',
      result: 'exitoso',
      dose: '2',
      unit: 'ml',
    },
  ]),
}))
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
    team: [],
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
    const at = headers.findIndex((h) => h?.startsWith('Fecha de creación'))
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
      team: [],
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

  it('lists the animal before its health status', async () => {
    renderPage('/salud-animal?tab=por-animal')
    await screen.findAllByText('Lucera')
    const heads = within(desktopTable())
      .getAllByRole('columnheader')
      .map((th) => th.textContent ?? '')
    const animal = heads.findIndex((h) => h.includes('Animal'))
    const estado = heads.findIndex((h) => h.includes('Estado de salud'))
    expect(animal).toBeGreaterThanOrEqual(0)
    expect(animal).toBeLessThan(estado)
  })

  it('Ver historial opens Historial with only that animal, matched exactly', async () => {
    const other = { ...ANIMAL, _uuid: 'ani-2', id: 'BOV-0011', nombre: 'Canela' }
    vi.mocked(useAnimales).mockReturnValue({
      ...vi.mocked(useAnimales)(),
      animals: [ANIMAL, other],
      total: 2,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any)
    vi.mocked(useSaludAnimal).mockReturnValue({
      ...vi.mocked(useSaludAnimal)(),
      vacunas: [
        RECORD,
        { ...RECORD, _uuid: 'vac-2', id: 'VAC-002', animalId: 'ani-2', vacuna: 'Rabia' },
      ],
    })
    renderPage('/salud-animal?tab=por-animal')
    await screen.findAllByText('Canela')
    const row = within(desktopTable())
      .getAllByRole('row')
      .find((r) => r.textContent?.includes('Lucera'))!
    await userEvent.click(within(row).getByRole('button', { name: 'Más acciones' }))
    const menu = within(screen.getByRole('dialog', { name: 'Más acciones' }))
    await userEvent.click(menu.getByRole('button', { name: /Ver historial/ }))

    expect(await screen.findByDisplayValue('BOV-001')).toBeInTheDocument()
    expect(screen.getAllByText('Aftosa').length).toBeGreaterThan(0)
    expect(screen.queryByText('Rabia')).not.toBeInTheDocument()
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
    // Historial is read only: an event is corrected from its animal.
    renderPage('/salud-animal?tab=historial')
    await screen.findAllByText('Lucera')
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Eliminar' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: /Por animal/ }))
    await userEvent.click(screen.getAllByRole('button', { name: 'Lucera' })[0])
    const history =
      (await screen.findByText(/Historial sanitario/)).closest('section') ?? document.body
    await userEvent.click(
      within(history as HTMLElement).getAllByRole('button', { name: 'Editar' })[0],
    )
    expect(await screen.findByText('Código')).toBeInTheDocument()
    expect(screen.getByDisplayValue('VAC-001')).toBeDisabled()
    expect(screen.queryByText('Movimiento de dosis')).not.toBeInTheDocument()
    expect(screen.queryByText('Próxima dosis vencida')).not.toBeInTheDocument()
  })
})

describe('Salud animal: applying a pending next dose', () => {
  const supply = (uuid: string, nombre: string, categoria: string) => ({
    _uuid: uuid,
    id: uuid.toUpperCase(),
    nombre,
    categoria,
    cantidad: 50,
    unidad: 'ml',
    facility: null,
  })

  beforeEach(() => {
    vi.mocked(useSaludAnimal).mockReturnValue({
      vacunas: [{ ...RECORD, proxima: '2026-01-01' }],
      vets: [VET],
      team: [VET, { ...VET, _uuid: 'usr-2', nombre: 'Luis Gómez', position: 'Operario' }],
      vetsLoaded: true,
      loading: false,
      error: null,
      refetch: noop,
      create: noop,
      update: noop,
      remove: noop,
    })
    vi.mocked(useInsumos).mockReturnValue({
      insumos: [
        supply('s-vac', 'Aftosa', 'Vacuna'),
        supply('s-med', 'Ivermectina', 'Medicamento'),
        supply('s-sal', 'Sal mineral', 'Alimento'),
      ],
      loading: false,
      error: null,
      refetch: noop,
      create: noop,
      update: noop,
      remove: noop,
      bulkDelete: noop,
      patchNote: noop,
      adjust: noop,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any)
  })

  it('opens a new event with the animal, type and vaccine locked', async () => {
    renderPage('/salud-animal?tab=alertas')
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar como aplicada' }))

    expect(await screen.findByText('Aplicar próxima dosis')).toBeInTheDocument()
    // A new record, not an edit of the old one: no code field.
    expect(screen.queryByText('Código')).not.toBeInTheDocument()
    expect(screen.getAllByText('Lucera').length).toBeGreaterThan(0)
    expect(screen.queryByText('Seleccionar animal')).not.toBeInTheDocument()
    expect(screen.getByText('Vacunación').closest('button')).toBeDisabled()
    const vaccineTriggers = screen
      .getAllByText('Aftosa')
      .map((el) => el.closest('button'))
      .filter((b): b is HTMLButtonElement => b !== null)
    expect(vaccineTriggers.length).toBeGreaterThan(0)
    expect(vaccineTriggers.every((b) => b.disabled)).toBe(true)
  })

  it('offers neither vaccines nor medications as the extra supply, and the team as Aplicada por', async () => {
    renderPage('/salud-animal?tab=alertas')
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar como aplicada' }))
    await screen.findByText('Aplicar próxima dosis')

    await userEvent.click(screen.getAllByText('Sin descuento de insumo')[0].closest('button')!)
    expect(await screen.findByText('Sal mineral')).toBeInTheDocument()
    expect(screen.queryByText('Ivermectina')).not.toBeInTheDocument()
    await userEvent.keyboard('{Escape}')

    await userEvent.click(screen.getByText('Sin indicar').closest('button')!)
    expect(await screen.findByText('Luis Gómez')).toBeInTheDocument()
  })
})
