import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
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
    allAnimals: [LOLA],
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
  it('renders one cell per header, hiding exit columns in En el hato and showing them in Dados de baja', async () => {
    renderPage()
    await screen.findAllByText('Lola')
    const table = document.querySelector('table')!
    const headers = [...table.querySelectorAll('thead th')].map((th) => th.textContent?.trim())
    const cells = [...table.querySelectorAll('tbody tr:first-child td')]
    expect(cells).toHaveLength(headers.length)
    expect(headers.some((h) => h?.startsWith('Motivo de baja'))).toBe(false)

    const cellFor = (prefix: string) => {
      const idx = headers.findIndex((h) => h?.startsWith(prefix))
      expect(idx, `header starting with ${prefix}`).toBeGreaterThan(-1)
      return cells[idx].textContent?.trim()
    }

    expect(cellFor('Identificador único')).toBe('BOV-001')
    expect(cellFor('Nombre del animal')).toBe('Lola')
    expect(cellFor('Estado de salud')).toBe('Saludable')
    expect(cellFor('Tipo de animal')).toBe('Bovino')
    expect(cellFor('Raza')).toBe('Holstein')
    expect(cellFor('Peso')).toBe('445kg')
    expect(cellFor('Ubicación')).toBe('Potrero 1')
    expect(cellFor('Fecha de nacimiento')).toBe('21/03/2024')
    expect(headers.some((h) => h?.startsWith('Edad (años)'))).toBe(false)
    expect(cellFor('Edad')).toMatch(/año|mes|semana|día/)
    expect(cellFor('Fecha de adquisición')).toBe('01/04/2024')
    expect(cellFor('Fecha de creación')).toBe('03/02/2026')
    expect(cellFor('Notas del animal')).toContain('Mansa')

    // En el hato column order (after the selection checkbox column)
    const expectedHatHeaders = [
      'Identificador único',
      'Nombre del animal',
      'Estado de salud',
      'Tipo de animal',
      'Especie',
      'Raza',
      'Sexo',
      'Finalidad productiva',
      'Peso',
      'Edad',
      'Fecha de nacimiento',
      'Ubicación',
      'Sede',
      'Madre',
      'Precio de adquisición',
      'Fecha de adquisición',
      'Notas del animal',
      'Fecha de creación',
      'Acciones',
    ]
    const dataHeaders = headers.slice(1)
    expect(dataHeaders).toHaveLength(expectedHatHeaders.length)
    expectedHatHeaders.forEach((label, i) => {
      expect(dataHeaders[i]?.startsWith(label), `col ${i} should start with ${label}`).toBe(true)
    })
  })

  it('shows exit columns, combined Nombre / ID with dual-tab filter, and hides Salud in Dados de baja', async () => {
    const MANCHA: Animal = {
      ...LOLA,
      _uuid: 'u2',
      id: 'BOV-002',
      nombre: 'Mancha',
      exit_reason: 'muerte',
      exited_at: '2026-05-12',
      sale_value: null,
      exit_note: 'Accidente',
      health_before_exit: 'Enfermo',
    }
    vi.mocked(useAnimales).mockReturnValue({
      animals: [
        {
          ...LOLA,
          exit_reason: 'venta',
          exited_at: '2026-05-10',
          sale_value: 3200000,
          exit_note: 'Venta directa',
          health_before_exit: 'Saludable',
        },
        MANCHA,
      ],
      allAnimals: [
        {
          ...LOLA,
          exit_reason: 'venta',
          exited_at: '2026-05-10',
          sale_value: 3200000,
          exit_note: 'Venta directa',
          health_before_exit: 'Saludable',
        },
        MANCHA,
      ],
      total: 2,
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
    renderPage('/animales?tab=bajas')
    await screen.findAllByText('Lola')
    const table = document.querySelector('table')!
    const headers = [...table.querySelectorAll('thead th')].map((th) => th.textContent?.trim())
    const cells = [...table.querySelectorAll('tbody tr:first-child td')]
    expect(cells).toHaveLength(headers.length)
    expect(headers.some((h) => h?.startsWith('Motivo de baja'))).toBe(true)
    // Estado de salud is hidden in Dados de baja: only the one before the exit shows.
    expect(headers.filter((h) => h?.startsWith('Estado de salud'))).toHaveLength(1)
    expect(headers.some((h) => h?.startsWith('Estado de salud antes de la baja'))).toBe(true)

    // Dados de baja column order (after the selection checkbox column)
    const expectedExitedHeaders = [
      'Animal (nombre e identificador)',
      'Motivo de baja',
      'Fecha de baja',
      'Valor de venta',
      'Nota de baja',
      'Estado de salud antes de la baja',
      'Tipo de animal',
      'Especie',
      'Raza',
      'Sexo',
      'Finalidad productiva',
      'Peso',
      'Edad',
      'Fecha de nacimiento',
      'Ubicación',
      'Sede',
      'Madre',
      'Precio de adquisición',
      'Fecha de adquisición',
      'Notas del animal',
      'Fecha de creación',
      'Acciones',
    ]
    const dataHeaders = headers.slice(1)
    expect(dataHeaders).toHaveLength(expectedExitedHeaders.length)
    expectedExitedHeaders.forEach((label, i) => {
      expect(dataHeaders[i]?.startsWith(label), `col ${i} should start with ${label}`).toBe(true)
    })

    const cellFor = (prefix: string) => {
      const idx = headers.findIndex((h) => h?.startsWith(prefix))
      expect(idx, `header starting with ${prefix}`).toBeGreaterThan(-1)
      return cells[idx].textContent?.trim()
    }

    // Combined Nombre / ID cell shows name above and ID below
    expect(cellFor('Animal (nombre e identificador)')).toBe('LolaBOV-001')
    expect(cellFor('Motivo de baja')).toBe('Venta')
    expect(cellFor('Fecha de baja')).toBe('10/05/2026')
    expect(cellFor('Nota de baja')).toContain('Venta directa')
    expect(cellFor('Estado de salud antes de la baja')).toBe('Saludable')
    expect(cellFor('Tipo de animal')).toBe('Bovino')
    expect(cellFor('Fecha de nacimiento')).toBe('21/03/2024')
    expect(headers.some((h) => h?.startsWith('Edad (años)'))).toBe(false)
    expect(cellFor('Edad')).toMatch(/año|mes|semana|día/)
    expect(cellFor('Fecha de adquisición')).toBe('01/04/2024')
    expect(cellFor('Fecha de creación')).toBe('03/02/2026')

    // Dual-tab filter with search on Nombre / ID
    fireEvent.click(screen.getByRole('button', { name: 'Filtrar Animal (nombre e identificador)' }))
    expect(screen.getByRole('tab', { name: 'Nombre' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'ID' })).toBeInTheDocument()
    expect(screen.getByLabelText('Buscar en Animal (nombre e identificador)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'ID' }))
    fireEvent.click(screen.getByLabelText('BOV-002'))
    fireEvent.click(screen.getByRole('button', { name: 'Listo' }))
    expect(table.querySelectorAll('tbody tr')).toHaveLength(1)
    expect(table.querySelector('tbody tr')?.textContent).toContain('Mancha')

    expect(
      screen.getByText(/Animales que salieron del hato por venta, muerte, beneficio/),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Limpiar filtros' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Exportar/ })).toBeInTheDocument()
    // Importar and Agregar animal stay mounted (the bar keeps its size) but hidden.
    expect(document.querySelector('[data-module-actions]')).toHaveAttribute('data-visible', 'false')
  })
})
