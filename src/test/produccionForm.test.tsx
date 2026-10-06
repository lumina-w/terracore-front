import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/shared/ScopeBadge', () => ({ ScopeBadge: () => null }))
vi.mock('@/hooks/useModuleAccess', () => ({ useModuleAccess: vi.fn() }))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
vi.mock('@/hooks/useTrialGuard', () => ({ useTrialGuard: vi.fn() }))
vi.mock('@/hooks/useProduccion', () => ({ useProduccion: vi.fn() }))
vi.mock('@/context/facility-context', () => ({ useActiveFacility: vi.fn() }))
vi.mock('@/features/usuarios/usuariosService', () => ({ getUsuarios: vi.fn() }))
vi.mock('@/features/insumos/insumosService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/insumos/insumosService')>()),
  adjustStock: vi.fn(),
}))

import { useModuleAccess } from '@/hooks/useModuleAccess'
import type { ModuleAccess } from '@/hooks/useModuleAccess'
import { useRole } from '@/hooks/useRole'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { useProduccion } from '@/hooks/useProduccion'
import { useActiveFacility } from '@/context/facility-context'
import { getUsuarios } from '@/features/usuarios/usuariosService'
import { adjustStock } from '@/features/insumos/insumosService'
import { ProduccionPage } from '@/features/produccion/produccion-page'
import type { LoteProd } from '@/features/produccion/types'
import type { Insumo } from '@/features/insumos/types'
import type { Usuario } from '@/features/usuarios/types'
import type { Facility } from '@/features/facilities/types'

const ALL_ACCESS: ModuleAccess = {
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
}

const ANA = {
  _uuid: 'u-ana',
  nombre: 'Ana Pérez',
  correo: 'ana@finca.co',
  position: '',
} as unknown as Usuario

const CONCENTRADO = {
  _uuid: 's-a',
  id: 'IN-1',
  nombre: 'Concentrado',
  cantidad: 50,
  unidad: 'kg',
} as unknown as Insumo

const LOTE: LoteProd = {
  _uuid: 'b-1',
  id: 'LCH-2026-05-03-001',
  fecha: '2026-05-03',
  producto: 'Leche',
  cantidad: 180,
  unidad: 'L',
  suppliesUsed: [{ name: 'Concentrado', quantity: 12, unit: 'kg', supply_id: 's-a' }],
  responsable: '',
  horas: 4,
  costo: 1500,
  sale_price: 3.25,
  notas: '',
}

const create = vi.fn()
const update = vi.fn()

function mockRole(isAdmin: boolean) {
  vi.mocked(useRole).mockReturnValue({
    role: isAdmin ? 'admin' : 'operator',
    currentUserName: 'ana',
    currentUserId: 'u-ana',
    isAdmin,
    canWrite: true,
    canDelete: isAdmin,
    canExport: true,
    canImport: isAdmin,
  })
}

function renderPage() {
  return render(
    <MemoryRouter>
      <ProduccionPage />
    </MemoryRouter>,
  )
}

/** Opens a CustomSelect by its current text and picks an option by its label. */
function pick(trigger: string, option: string) {
  fireEvent.click(screen.getByText(trigger))
  const opt = screen.getAllByText(option).find((el) => el.closest('[data-csel-drop]'))
  if (!opt) throw new Error(`option ${option} not open`)
  fireEvent.mouseDown(opt.closest('button')!)
}

beforeEach(() => {
  create.mockReset()
  update.mockReset().mockResolvedValue(undefined)
  vi.mocked(adjustStock).mockReset()
  vi.mocked(getUsuarios).mockResolvedValue([ANA])
  vi.mocked(useModuleAccess).mockReturnValue(ALL_ACCESS)
  vi.mocked(useTrialGuard).mockReturnValue({
    isBlocked: false,
    isReadOnly: false,
    needsCard: false,
    status: null,
  })
  vi.mocked(useProduccion).mockReturnValue({
    lotes: [LOTE],
    insumos: [CONCENTRADO],
    crops: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
    create,
    update,
    remove: vi.fn(),
    bulkDelete: vi.fn(),
  })
  vi.mocked(useActiveFacility).mockReturnValue({
    facilityId: null,
    setFacilityId: vi.fn(),
    activeFacility: null,
    facilities: [],
    loading: false,
  })
})

describe('facility column', () => {
  it('shows the facility name in the batches table', () => {
    mockRole(true)
    vi.mocked(useProduccion).mockReturnValue({
      lotes: [{ ...LOTE, facility: 'f-a' }],
      insumos: [CONCENTRADO],
      crops: [],
      loading: false,
      error: null,
      refetch: vi.fn(),
      create,
      update,
      remove: vi.fn(),
      bulkDelete: vi.fn(),
    })
    vi.mocked(useActiveFacility).mockReturnValue({
      facilityId: null,
      setFacilityId: vi.fn(),
      activeFacility: null,
      facilities: [{ id: 'f-a', name: 'Sede Norte' } as unknown as Facility],
      loading: false,
    })
    renderPage()
    expect(screen.getByText('Sede Norte')).toBeInTheDocument()
  })

  it('shows a dash when the batch has no facility', () => {
    mockRole(true)
    vi.mocked(useActiveFacility).mockReturnValue({
      facilityId: null,
      setFacilityId: vi.fn(),
      activeFacility: null,
      facilities: [],
      loading: false,
    })
    renderPage()
    expect(screen.getAllByText('—').length).toBeGreaterThan(0)
  })
})

describe('editing a batch', () => {
  it('keeps cost and sale price, and lets a non-admin save without a responsible', async () => {
    mockRole(false)
    renderPage()

    fireEvent.click(screen.getAllByTitle('Editar')[0])
    await userEvent.type(screen.getByPlaceholderText('Observaciones, lote, condiciones…'), 'ok')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(update).toHaveBeenCalled())
    const [row, isAdmin] = update.mock.calls[0]
    expect(isAdmin).toBe(false)
    expect(row).toMatchObject({ costo: 1500, sale_price: 3.25, id: 'LCH-2026-05-03-001' })
    // Same consumption as before: nothing to settle against the stock.
    expect(adjustStock).not.toHaveBeenCalled()
  })
})

describe('creating a batch', () => {
  it('reads decimal commas, links the supply by id and shows what was discounted', async () => {
    mockRole(true)
    create.mockResolvedValue({
      batchCode: 'LCH-2026-05-03-002',
      offline: false,
      discounts: [
        { supply_id: 's-a', supply_name: 'Concentrado', quantity_decreased: 1.5, remaining: 48.5 },
      ],
    })
    renderPage()
    await waitFor(() => expect(getUsuarios).toHaveBeenCalled())

    fireEvent.click(screen.getByText('Nuevo lote'))
    pick('— Sin asignar —', 'Ana Pérez')
    await userEvent.type(
      screen.getByLabelText(/^Cantidad/, { selector: '#lote-cantidad' }),
      '180,5',
    )
    await userEvent.type(
      screen.getByLabelText(/^Horas de trabajo/, { selector: '#lote-horas' }),
      '4,5',
    )
    pick('Seleccionar insumo…', 'Concentrado')
    await userEvent.type(screen.getByLabelText('Cantidad de Concentrado'), '1,5')
    await userEvent.type(screen.getByLabelText(/^Precio de venta por unidad/), '3200')
    // Cost is required, and 0 is a value.
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/^Costo de producción/), '0')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(create).toHaveBeenCalled())
    expect(create.mock.calls[0][0]).toMatchObject({
      cantidad: 180.5,
      horas: 4.5,
      responsable: 'u-ana',
      costo: 0,
      sale_price: 3200,
      suppliesUsed: [{ name: 'Concentrado', quantity: 1.5, unit: 'kg', supply_id: 's-a' }],
    })
    // The discount is the backend's, in the create: no separate stock call.
    expect(adjustStock).not.toHaveBeenCalled()
    expect(
      await screen.findByText(/Se descontó del stock: Concentrado 1,5 kg \(quedan 48,5\)/),
    ).toBeInTheDocument()
  })

  it('reads dots as thousands separators, so 1.500 is fifteen hundred', async () => {
    mockRole(true)
    renderPage()

    fireEvent.click(screen.getByText('Nuevo lote'))
    await userEvent.type(
      screen.getByLabelText(/^Cantidad/, { selector: '#lote-cantidad' }),
      '1.500',
    )
    expect(screen.getByLabelText(/^Cantidad/, { selector: '#lote-cantidad' })).toHaveValue('1.500')
    expect(screen.queryByText(/máximo 2 decimales/)).not.toBeInTheDocument()
  })
})

describe('quantity decimals', () => {
  it('takes up to three decimals in the batch quantity and rejects a fourth', async () => {
    mockRole(true)
    renderPage()
    fireEvent.click(screen.getByText('Nuevo lote'))
    const cantidad = screen.getByLabelText(/^Cantidad/, { selector: '#lote-cantidad' })
    await userEvent.type(cantidad, '0,1259')
    expect(cantidad).toHaveValue('0,125')
    expect(screen.queryByText(/máximo 3 decimales/)).not.toBeInTheDocument()
  })
})

describe('import modal', () => {
  it('keeps the column table and offers neither a sample file nor its download', async () => {
    mockRole(true)
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getAllByRole('button', { name: /Importar CSV/ })[0])
    expect(await screen.findByText('Importar lotes desde CSV o Excel')).toBeInTheDocument()
    expect(screen.getByText(/Columnas requeridas: Fecha/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Descargar plantilla/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Ejemplo de archivo')).not.toBeInTheDocument()
  })
})
