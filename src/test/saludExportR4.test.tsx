import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// Round 4 (audit ronda 3, section 5): Salud Animal had no CSV export at all,
// unlike every other module. It now follows the same checkExportApproval ->
// (if not approved) ExportRequestModal -> (once approved) download +
// consumeExportApproval path as Animales (#178), Producción (#179) and
// Cultivos (#182), with no bypass for admin either.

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
vi.mock('@/hooks/useSaludAnimal', () => ({ useSaludAnimal: vi.fn() }))
vi.mock('@/hooks/useAnimales', () => ({ useAnimales: vi.fn() }))
vi.mock('@/hooks/useInsumos', () => ({ useInsumos: vi.fn() }))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))

import { useRole } from '@/hooks/useRole'
import { useSaludAnimal } from '@/hooks/useSaludAnimal'
import { useAnimales } from '@/hooks/useAnimales'
import { useInsumos } from '@/hooks/useInsumos'
import {
  checkExportApproval,
  consumeExportApproval,
  requestExport,
  approveExport,
} from '@/services/exportRequest'
import { SaludAnimalPage } from '@/features/salud-animal/salud-animal-page'
import { VAC_EXPORT_HEADERS, vacunasToCSV } from '@/features/salud-animal/saludService'
import type { VacunaRecord, AnimalSimple } from '@/features/salud-animal/types'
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
  horas: 2,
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

function renderPage() {
  return render(
    <MemoryRouter>
      <SaludAnimalPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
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
  vi.mocked(checkExportApproval).mockReset()
  vi.mocked(consumeExportApproval).mockReset()
  vi.mocked(requestExport).mockReset()
  vi.mocked(approveExport).mockReset()
})

async function openHistorial() {
  renderPage()
  await userEvent.click(await screen.findByText('Historial'))
  await screen.findByText('Exportar CSV')
}

describe('Salud Animal export follows the request/check/consume flow (round 4)', () => {
  it('opens the export-request modal when not yet approved, instead of downloading straight away', async () => {
    vi.mocked(checkExportApproval).mockResolvedValue({ approved: false, id: null })
    await openHistorial()

    await userEvent.click(screen.getByText('Exportar CSV'))

    await waitFor(() => expect(checkExportApproval).toHaveBeenCalledWith('salud'))
    await waitFor(() => expect(screen.getByText('Solicitud de exportación')).toBeInTheDocument())
    expect(
      within(screen.getByRole('dialog', { name: 'Solicitud de exportación' })).getByText(
        /Salud animal/,
      ),
    ).toBeInTheDocument()
    expect(requestExport).not.toHaveBeenCalled()
    expect(approveExport).not.toHaveBeenCalled()
  })

  it('downloads and consumes the approval once the backend approved it, without self-approving', async () => {
    vi.mocked(checkExportApproval).mockResolvedValue({ approved: true, id: 'exp-1' })
    await openHistorial()

    await userEvent.click(screen.getByText('Exportar CSV'))

    await waitFor(() => expect(checkExportApproval).toHaveBeenCalledWith('salud'))
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: 'Confirmar exportación' })).getByText(
        'Exportar CSV',
      ),
    )
    await waitFor(() => expect(consumeExportApproval).toHaveBeenCalledWith('exp-1'))
    await screen.findByText(/1 registro exportado a CSV/)
    expect(requestExport).not.toHaveBeenCalled()
    expect(approveExport).not.toHaveBeenCalled()
  })

  it('sends an admin through the same modal instead of skipping the approval (no bypass)', async () => {
    // useRole above already reports role 'admin'/isAdmin true; the assertion
    // that matters is that the click still calls checkExportApproval and
    // opens the modal instead of downloading straight away.
    vi.mocked(checkExportApproval).mockResolvedValue({ approved: false, id: null })
    await openHistorial()

    await userEvent.click(screen.getByText('Exportar CSV'))

    await waitFor(() => expect(checkExportApproval).toHaveBeenCalledWith('salud'))
    await waitFor(() => expect(screen.getByText('Solicitud de exportación')).toBeInTheDocument())
  })
})

describe('vacunasToCSV', () => {
  const animals: AnimalSimple[] = [
    {
      _uuid: 'ani-1',
      id: 'BOV-001',
      nombre: 'Lucera',
      especie: 'Bovino',
      raza: 'Holstein',
      estado: 'Saludable',
    },
  ]
  const vets: Usuario[] = [VET]

  it('has the import template columns, then the reading-only animal name', () => {
    const csv = vacunasToCSV([], animals, vets)
    expect(csv.split('\n')[0].split(',')).toHaveLength(38)
  })

  it('shows the animal by its code and legible name, never its UUID', () => {
    const csv = vacunasToCSV([RECORD], animals, vets)
    const row = csv.split('\n')[1]
    expect(row).not.toContain('ani-1')
    expect(row.startsWith('BOV-001,')).toBe(true)
    expect(row.endsWith(',Lucera')).toBe(true)
  })

  it('resolves the veterinarian UUID to their legible name', () => {
    const csv = vacunasToCSV([RECORD], animals, vets)
    const row = csv.split('\n')[1]
    expect(row).not.toContain('vet-1')
    expect(row).toContain('Dra. Ana Pérez')
  })

  it('keeps only the calendar date, dropping the time and offset applied_at carries', () => {
    const csv = vacunasToCSV([RECORD], animals, vets)
    const row = csv.split('\n')[1]
    expect(row).toContain('2026-01-20')
    expect(row).not.toContain('T08:30')
    expect(row).toContain('2026-07-20')
  })

  it('exports the system creation date and leaves notes as the final editable column', () => {
    const cells = vacunasToCSV([RECORD], animals, vets).split('\n')[1].split(',')
    expect(cells[VAC_EXPORT_HEADERS.indexOf('Fecha de creación')]).toBe('2026-01-20')
    expect(VAC_EXPORT_HEADERS.indexOf('Notas del evento')).toBe(VAC_EXPORT_HEADERS.length - 2)
  })

  it('falls back to the raw id when the animal or vet is unknown', () => {
    const csv = vacunasToCSV([RECORD], [], [])
    const row = csv.split('\n')[1]
    expect(row.startsWith('ani-1,')).toBe(true)
    expect(row).toContain('vet-1')
  })

  it('leaves a legacy pendiente result empty, a value the import does not take', () => {
    const csv = vacunasToCSV([{ ...RECORD, resultado: 'pendiente' }], animals, vets)
    const cells = csv.split('\n')[1].split(',')
    expect(cells[VAC_EXPORT_HEADERS.indexOf('Resultado del tratamiento')]).toBe('')
  })
})

describe('the exported vaccine CSV imports back', () => {
  it('parses with the import parser, row for row', async () => {
    const { parseVacunasCsv } = await import('@/features/salud-animal/saludImport')
    const csv = vacunasToCSV(
      [{ ...RECORD, treatment_cost: 15000, notas: 'Tras el ordeño', proximaAplicada: false }],
      [
        {
          _uuid: 'ani-1',
          id: 'BOV-001',
          nombre: 'Lucera',
          especie: 'Bovino',
          raza: 'Holstein',
          estado: 'Saludable',
        },
      ],
      [VET],
    )
    const res = parseVacunasCsv(csv, {
      animals: [{ code: 'BOV-001', facility: 'f1' }],
      insumos: [
        {
          _uuid: 's1',
          id: 'INS-001',
          nombre: RECORD.vacuna,
          categoria: 'Vacuna',
          cantidad: 100,
          minimo: 0,
          unidad: 'ml',
          proveedor: '',
          ultimaCompra: '',
        },
      ],
      vets: [{ id: VET._uuid, name: VET.nombre }],
      today: '2026-01-25',
    })
    expect(res.errors).toEqual([])
    expect(res.rows.map((r) => r.error)).toEqual([''])
    expect(res.rows[0].ok).toBe(true)
    expect(res.rows[0].data?.responsible).toBe(VET._uuid)
  })
})
