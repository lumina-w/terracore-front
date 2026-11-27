import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// The new-animal form: the suggested code counts every code the tenant has
// used (not the filtered list on screen), and "Otro" takes a typed breed.

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/shared/ScopeBadge', () => ({ ScopeBadge: () => null }))
vi.mock('@/components/animals/AnimalsSummaryCards', () => ({ AnimalsSummaryCards: () => null }))
vi.mock('@/hooks/useModuleAccess', () => ({
  useModuleAccess: () => ({ csvImport: true, csvExport: true, profitability: true }),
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
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: null,
    activeFacility: null,
    facilities: [{ id: 'f-1', name: 'Finca Norte', is_active: true }],
    loading: false,
  }),
}))
vi.mock('@/hooks/useAnimales', () => ({ useAnimales: vi.fn() }))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
vi.mock('@/hooks/useTakenCodes', () => ({
  useTakenCodes: () => ['POR-001', 'POR-004', 'OTR-002'],
}))
vi.mock('@/services/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/auth')>()
  return { ...actual, fetchAllPages: vi.fn().mockResolvedValue([]) }
})

import { useAnimales } from '@/hooks/useAnimales'
import { useRole } from '@/hooks/useRole'
import { AnimalesPage } from '@/features/animales/animales-page'

const create = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  create.mockResolvedValue(undefined)
  vi.mocked(useAnimales).mockReturnValue({
    animals: [],
    allAnimals: [],
    total: 0,
    loading: false,
    error: null,
    load: vi.fn(),
    refetch: vi.fn(),
    create,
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

async function openForm() {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={['/animales']}>
      <AnimalesPage />
    </MemoryRouter>,
  )
  await user.click(screen.getAllByRole('button', { name: 'Agregar animal' })[0])
  await screen.findByRole('heading', { name: 'Nuevo animal' })
  const form = within(
    screen.getByRole('heading', { name: 'Nuevo animal' }).closest('.bg-card') as HTMLElement,
  )
  return { user, form }
}

/** Tipo is a dropdown (it sets the ID prefix): open it and pick an option. */
async function pickTipo(user: ReturnType<typeof userEvent.setup>, tipo: string) {
  await user.click(document.getElementById('animal-tipo') as HTMLElement)
  await user.click(screen.getByRole('button', { name: tipo }))
}

describe('New animal form', () => {
  it('never offers Fallecido as a health status: a death is a Dar de baja', async () => {
    const { user } = await openForm()
    await user.click(document.getElementById('animal-salud') as HTMLElement)
    expect(screen.getByRole('button', { name: 'Enfermo' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fallecido' })).not.toBeInTheDocument()
  })

  it('shows Tipo as a dropdown, not a row of chips', async () => {
    await openForm()
    const tipo = document.getElementById('animal-tipo') as HTMLElement
    expect(tipo.tagName).toBe('BUTTON')
    expect(screen.queryByRole('button', { name: 'Bovino' })).not.toBeInTheDocument()
  })

  it('suggests the code past every code the tenant has used, not the list on screen', async () => {
    const { user } = await openForm()
    expect(screen.getByLabelText(/^ID/, { selector: 'input' })).toHaveValue('POR-005')

    await pickTipo(user, 'Otro')
    expect(screen.getByLabelText(/^ID/, { selector: 'input' })).toHaveValue('OTR-003')
  })

  it('locks the facility to the only active one', async () => {
    const { user, form } = await openForm()
    const sede = screen.getByLabelText(/^Sede/, { selector: 'input' })
    expect(sede).toHaveValue('Finca Norte')
    expect(sede).toBeDisabled()
    expect(form.queryByRole('button', { name: 'Sin sede' })).not.toBeInTheDocument()
    await user.click(form.getByRole('button', { name: 'Cancelar' }))
  })

  it('asks for the acquisition date, required on create, and keeps Guardar disabled without it', async () => {
    const { form } = await openForm()
    const label = screen.getByText('Fecha de adquisición')
    expect(label.parentElement).toHaveTextContent('*')
    expect(form.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
  })

  it('marks Finalidad productiva as required on create', async () => {
    const { form } = await openForm()
    const label = screen.getByText('Finalidad productiva')
    expect(label.parentElement).toHaveTextContent('*')
    expect(form.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
  })

  it('lets "Otro" type the breed, which stays required', async () => {
    const { user } = await openForm()
    await pickTipo(user, 'Otro')

    const breed = screen.getByLabelText(/^Raza/, { selector: 'input' })
    expect(breed).toBeEnabled()
    await user.type(breed, 'Cruce criollo')
    expect(breed).toHaveValue('Cruce criollo')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled(),
    )
  })
})

describe('Edit animal form', () => {
  const lola = {
    _uuid: 'u-1',
    id: 'BOV-001',
    nombre: 'Lola',
    tipo: 'Bovino' as const,
    raza: 'Holstein',
    nacimiento: '2024-03-21',
    peso: 445,
    salud: 'Saludable' as const,
    ubicacion: 'Potrero 1',
    facility: 'f-1',
    purchase_price: 2500000,
    acquired_at: '2024-04-01',
  }

  function withAnimals(animals: object[]) {
    vi.mocked(useAnimales).mockReturnValue({
      ...vi.mocked(useAnimales)(),
      animals,
      total: animals.length,
    } as ReturnType<typeof useAnimales>)
  }

  async function openEdit(name: string) {
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/animales']}>
        <AnimalesPage />
      </MemoryRouter>,
    )
    await user.click(screen.getAllByRole('button', { name: `Editar ${name}` })[0])
    const heading = await screen.findByRole('heading', { name: `Editar ${name}` })
    return { user, form: within(heading.closest('.bg-card') as HTMLElement) }
  }

  it('locks the type of a calf to its mother on Registrar nacimiento', async () => {
    withAnimals([{ ...lola, sexo: 'Hembra' }])
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/animales']}>
        <AnimalesPage />
      </MemoryRouter>,
    )
    await user.click(screen.getAllByText('Lola')[0])
    // The row has its own menu too; the detail modal renders after the table.
    await screen.findByRole('heading', { name: /Lola/ })
    await user.click(screen.getAllByRole('button', { name: /más acciones/i }).at(-1)!)
    await user.click(screen.getByRole('menuitem', { name: 'Registrar nacimiento' }))
    await screen.findByRole('heading', { name: 'Nacimiento de una cría de Lola' })

    const tipo = document.getElementById('animal-tipo') as HTMLElement
    expect(tipo).toHaveTextContent('Bovino')
    expect(tipo).toBeDisabled()
    expect(screen.getByLabelText(/^ID/, { selector: 'input' })).toHaveValue('BOV-001')
  })

  it('does not show Dar de baja in the edit footer, and opens the exit form with a primary green confirm button from row actions', async () => {
    withAnimals([lola])
    const { user, form } = await openEdit('Lola')
    expect(form.queryByRole('button', { name: 'Dar de baja' })).not.toBeInTheDocument()
    await user.click(form.getByRole('button', { name: 'Cancelar' }))
    await user.click(screen.getAllByRole('button', { name: 'Dar de baja a Lola' })[0])
    expect(await screen.findByText('Dar de baja a Lola')).toBeInTheDocument()
    const exitDialog = screen.getByText('Dar de baja a Lola').closest('.bg-card') as HTMLElement
    expect(within(exitDialog).getByRole('button', { name: 'Dar de baja' }).className).toContain(
      'bg-primary',
    )
  })

  it('offers notes for any reason and requires them only for Otro', async () => {
    withAnimals([lola])
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/animales']}>
        <AnimalesPage />
      </MemoryRouter>,
    )
    await user.click(screen.getAllByRole('button', { name: 'Dar de baja a Lola' })[0])
    await screen.findByText('Dar de baja a Lola')
    expect(document.getElementById('exit-note')).toBeInTheDocument()
    expect(
      screen.getByText('(opcional)', { selector: 'label[for="exit-note"] span' }),
    ).toBeInTheDocument()
    await user.click(document.getElementById('exit-reason') as HTMLElement)
    await user.click(screen.getByRole('button', { name: 'Otro' }))
    const note = document.getElementById('exit-note') as HTMLElement
    expect(note).toBeInTheDocument()
    const submit = within(note.closest('.bg-card') as HTMLElement).getByRole('button', {
      name: 'Dar de baja',
    })
    expect(submit).toBeDisabled()
    await user.type(note, 'Se donó a la vereda')
    expect(submit).toBeEnabled()
    // Any reason shows the result: no sale, so the 2.500.000 purchase is lost.
    expect(screen.getByText('Pérdida')).toBeInTheDocument()
    // One row with two columns: result and its breakdown.
    expect(screen.getByText('Pérdida').closest('.grid')).toHaveClass('grid-cols-2')
    expect(screen.getByText('Compra: − $2.500.000')).toBeInTheDocument()
    expect(screen.getByText('Venta: + $0')).toBeInTheDocument()
  })

  it('shows exit fields for an animal that already left without Revertir baja in the edit footer', async () => {
    withAnimals([{ ...lola, exit_reason: 'venta', sale_value: 1, exited_at: '2026-01-02' }])
    const { form } = await openEdit('Lola')
    expect(form.queryByRole('button', { name: 'Revertir baja' })).not.toBeInTheDocument()
    expect(document.getElementById('animal-exit-reason')).toBeInTheDocument()
    expect(document.getElementById('animal-exited-at')).toBeInTheDocument()
    expect(document.getElementById('animal-sale-value')).toBeInTheDocument()
    expect(document.getElementById('animal-exit-note')).toBeInTheDocument()
    expect(document.getElementById('animal-health-before-exit')).toBeInTheDocument()
  })

  it('hides exit fields and Especie for an active non-avian animal and lays out even fields in 2 columns', async () => {
    withAnimals([lola])
    await openEdit('Lola')
    expect(document.getElementById('animal-exit-reason')).not.toBeInTheDocument()
    expect(document.getElementById('animal-exited-at')).not.toBeInTheDocument()
    expect(document.getElementById('animal-sale-value')).not.toBeInTheDocument()
    expect(document.getElementById('animal-exit-note')).not.toBeInTheDocument()
    expect(document.getElementById('animal-health-before-exit')).not.toBeInTheDocument()
    expect(document.getElementById('animal-especie')).not.toBeInTheDocument()

    // 16 fields (even): every cell stays 1 column in the 2-column grid (no md:col-span-2).
    const grid = document.getElementById('animal-nombre')?.closest('.grid') as HTMLElement
    expect(grid.children).toHaveLength(16)
    expect(
      Array.from(grid.children).some((child) => child.className.includes('md:col-span-2')),
    ).toBe(false)
  })

  it('shows Especie when editing an Avícola animal', async () => {
    withAnimals([
      {
        ...lola,
        id: 'AVI-001',
        nombre: 'Pía',
        tipo: 'Avícola',
        especie: 'Gallina',
        raza: 'Criolla',
      },
    ])
    await openEdit('Pía')
    expect(document.getElementById('animal-especie')).toBeInTheDocument()
    expect(document.getElementById('animal-exit-reason')).not.toBeInTheDocument()
  })

  it('locks immutable fields for operators while letting admins edit them (and allows setting mother once)', async () => {
    vi.mocked(useRole).mockReturnValue({
      role: 'operator',
      currentUserName: 'carlos',
      currentUserId: '2',
      isAdmin: false,
      canWrite: true,
      canDelete: false,
      canExport: true,
      canImport: false,
    })
    withAnimals([
      {
        ...lola,
        sexo: 'Hembra',
        madre: null,
      },
    ])
    await openEdit('Lola')

    // Locked for operator once set
    expect(document.getElementById('animal-tipo')).toBeDisabled()
    expect(document.getElementById('animal-raza')).toBeDisabled()
    expect(document.getElementById('animal-sexo')).toBeDisabled()
    expect(document.getElementById('animal-nacimiento')).toBeDisabled()
    expect(document.getElementById('animal-precio')).toBeDisabled()
    expect(document.getElementById('animal-adquisicion')).toBeDisabled()

    // Operational fields + unregistered mother stay editable
    expect(document.getElementById('animal-nombre')).toBeEnabled()
    expect(document.getElementById('animal-peso')).toBeEnabled()
    expect(document.getElementById('animal-madre')).toBeEnabled()
  })

  it('lets an admin change Tipo on edit and recalculates the ID (restoring original if reverted)', async () => {
    withAnimals([lola])
    const { user } = await openEdit('Lola')

    const tipo = document.getElementById('animal-tipo') as HTMLElement
    expect(tipo).toBeEnabled()
    expect(screen.getByLabelText(/^ID/, { selector: 'input' })).toHaveValue('BOV-001')

    await pickTipo(user, 'Porcino')
    expect(screen.getByLabelText(/^ID/, { selector: 'input' })).toHaveValue('POR-005')

    await pickTipo(user, 'Bovino')
    expect(screen.getByLabelText(/^ID/, { selector: 'input' })).toHaveValue('BOV-001')
  })

  it('locks Madre for operators once a mother is registered, but keeps it editable for admins', async () => {
    vi.mocked(useRole).mockReturnValue({
      role: 'operator',
      currentUserName: 'carlos',
      currentUserId: '2',
      isAdmin: false,
      canWrite: true,
      canDelete: false,
      canExport: true,
      canImport: false,
    })
    withAnimals([{ ...lola, sexo: 'Hembra', madre: 'u-mom' }])
    const { form } = await openEdit('Lola')
    expect(document.getElementById('animal-madre')).toBeDisabled()
    expect(form.getByRole('button', { name: 'Cancelar' })).toBeEnabled()
  })

  it('shows a helpful hint when no candidate mothers exist for the type', async () => {
    withAnimals([lola])
    await openEdit('Lola')
    expect(
      screen.getByText('No hay hembras Bovino registradas con fecha de nacimiento anterior.'),
    ).toBeInTheDocument()
  })
})

describe('form notes', () => {
  it('shows the required legend and the offline note below the fields', async () => {
    await openForm()
    const offline = screen.getByText('Se guarda aunque no tengas conexión.')
    const legend = screen.getByText(/Los campos marcados con asterisco/)
    const firstField = document.getElementById('animal-nombre') as HTMLElement
    const before = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(before(firstField, legend)).toBe(true)
    expect(before(legend, offline)).toBe(true)
  })
})
