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
  useModuleAccess: () => ({ csvImport: true, csvExport: true }),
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

  it('offers Dar de baja, which opens the exit form instead of deleting', async () => {
    withAnimals([lola])
    const { user, form } = await openEdit('Lola')
    await user.click(form.getByRole('button', { name: 'Dar de baja' }))
    expect(await screen.findByText('Dar de baja a Lola')).toBeInTheDocument()
  })

  it('puts Cancelar before Dar de baja in the edit footer', async () => {
    withAnimals([lola])
    const { form } = await openEdit('Lola')
    const cancel = form.getByRole('button', { name: 'Cancelar' })
    const exit = form.getByRole('button', { name: 'Dar de baja' })
    expect(cancel.compareDocumentPosition(exit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('offers notes for any reason and requires them only for Otro', async () => {
    withAnimals([lola])
    const { user, form } = await openEdit('Lola')
    await user.click(form.getByRole('button', { name: 'Dar de baja' }))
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

  it('offers Revertir baja for an animal that already left', async () => {
    withAnimals([{ ...lola, exit_reason: 'venta', sale_value: 1, exited_at: '2026-01-02' }])
    const { form } = await openEdit('Lola')
    expect(form.getByRole('button', { name: 'Revertir baja' })).toBeInTheDocument()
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
