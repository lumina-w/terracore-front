import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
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
// The places of the facility, read from Dexie in the app.
vi.mock('@/hooks/useLocations', () => ({
  useLocations: () => ({
    locations: [{ id: 'l-1', facility: 'f-a', name: 'Sala' }],
    all: [{ id: 'l-1', facility: 'f-a', name: 'Sala' }],
    loading: false,
    ensure: vi.fn(),
    rename: vi.fn(),
    remove: vi.fn(),
  }),
}))
// The page must never move stock itself: the server does it with the batch.
vi.mock('@/features/insumos/insumosService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/insumos/insumosService')>()),
  adjustStock: vi.fn(),
  queueStockAdjustment: vi.fn(),
}))

import { useModuleAccess } from '@/hooks/useModuleAccess'
import type { ModuleAccess } from '@/hooks/useModuleAccess'
import { useRole } from '@/hooks/useRole'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { useProduccion } from '@/hooks/useProduccion'
import { useActiveFacility } from '@/context/facility-context'
import { getUsuarios } from '@/features/usuarios/usuariosService'
import { adjustStock, queueStockAdjustment } from '@/features/insumos/insumosService'
import { ApiError } from '@/lib/apiError'
import { ProduccionPage } from '@/features/produccion/produccion-page'
import type { LoteProd } from '@/features/produccion/types'
import type { Insumo } from '@/features/insumos/types'
import type { Usuario } from '@/features/usuarios/types'
import type { Facility } from '@/features/facilities/types'
import { openImportExport } from '@/test/importExportMenu'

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
  suppliers: true,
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
  nombre: 'Ordeño de la mañana',
  rama: 'pecuaria',
  tipo: 'leche',
  producto: 'Leche',
  productoNombre: 'Leche cruda de vaca',
  ubicacion: 'Sala',
  facility: 'f-a',
  animales: ['a-1'],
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
const remove = vi.fn()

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

/** Opens a select by its current text and picks an option by its label. */
function pick(trigger: string, option: string) {
  fireEvent.click(screen.getByText(trigger))
  const opt = screen.getAllByText(option).find((el) => el.closest('[data-cs-drop]'))
  if (!opt) throw new Error(`option ${option} not open`)
  fireEvent.mouseDown(opt.closest('button')!)
}

beforeEach(() => {
  create.mockReset()
  update.mockReset().mockResolvedValue(undefined)
  remove.mockReset().mockResolvedValue(undefined)
  vi.mocked(adjustStock).mockReset()
  vi.mocked(queueStockAdjustment).mockReset()
  vi.mocked(getUsuarios).mockResolvedValue([ANA])
  vi.mocked(useModuleAccess).mockReturnValue(ALL_ACCESS)
  vi.mocked(useTrialGuard).mockReturnValue({
    isBlocked: false,
    isReadOnly: false,
    isExportBlocked: false,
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
    remove,
    bulkDelete: vi.fn(),
    voidBatch: vi.fn(),
  })
  vi.mocked(useActiveFacility).mockReturnValue({
    facilityId: 'f-a',
    setFacilityId: vi.fn(),
    activeFacility: null,
    facilities: [{ id: 'f-a', name: 'Sede Norte', is_active: true } as unknown as Facility],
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
      voidBatch: vi.fn(),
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
    expect(screen.getAllByText('-').length).toBeGreaterThan(0)
  })
})

describe('editing a batch', () => {
  it('keeps cost and sale price, and lets a non-admin save without a responsible', async () => {
    mockRole(false)
    renderPage()

    fireEvent.click(screen.getAllByLabelText(/^Editar/)[0])
    await userEvent.type(screen.getByPlaceholderText('Observaciones del lote'), 'ok')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(update).toHaveBeenCalled())
    const [row, isAdmin] = update.mock.calls[0]
    expect(isAdmin).toBe(false)
    expect(row).toMatchObject({ costo: 1500, sale_price: 3.25, id: 'LCH-2026-05-03-001' })
    expect(adjustStock).not.toHaveBeenCalled()
  })

  it("saves a change of consumption through the batch alone: the stock is the server's", async () => {
    mockRole(false)
    renderPage()

    fireEvent.click(screen.getAllByLabelText(/^Editar/)[0])
    const cantidad = screen.getByLabelText('Cantidad de Concentrado')
    await userEvent.clear(cantidad)
    await userEvent.type(cantidad, '20')
    expect(
      screen.getByText(/se ajusta por la diferencia con lo que el lote ya tenía/),
    ).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    expect(update.mock.calls[0][0]).toMatchObject({
      suppliesUsed: [{ name: 'Concentrado', quantity: 20, unit: 'kg', supply_id: 's-a' }],
    })
    expect(await screen.findByText('Lote LCH-2026-05-03-001 actualizado')).toBeInTheDocument()
    // Neither a request per supply nor an adjustment queued for one.
    expect(adjustStock).not.toHaveBeenCalled()
    expect(queueStockAdjustment).not.toHaveBeenCalled()
  })

  it('only the increase has to fit in the stock that is left', async () => {
    mockRole(false)
    renderPage()

    fireEvent.click(screen.getAllByLabelText(/^Editar/)[0])
    const cantidad = screen.getByLabelText('Cantidad de Concentrado')
    // 12 already taken and 50 left: up to 62 fits, 63 does not.
    await userEvent.clear(cantidad)
    await userEvent.type(cantidad, '62')
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled()
    await userEvent.clear(cantidad)
    await userEvent.type(cantidad, '63')
    expect(screen.getByText(/Supera el stock/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
  })

  it('says how much more the server needed when it refuses for lack of stock', async () => {
    mockRole(false)
    update.mockRejectedValue(
      new ApiError(400, 'Stock insuficiente para uno o más insumos requeridos en el lote.', {
        detail: 'Stock insuficiente para uno o más insumos requeridos en el lote.',
        insufficient_supplies: [
          { supply_id: 's-a', supply_name: 'Concentrado', available: 3, requested: 8 },
        ],
      }),
    )
    renderPage()

    fireEvent.click(screen.getAllByLabelText(/^Editar/)[0])
    const cantidad = screen.getByLabelText('Cantidad de Concentrado')
    await userEvent.clear(cantidad)
    await userEvent.type(cantidad, '20')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(
      await screen.findByText('Stock insuficiente: Concentrado (hay 3, el cambio necesita 8 más).'),
    ).toBeInTheDocument()
    // The form stays open with what the user typed, and nothing was patched.
    expect(screen.getByLabelText('Cantidad de Concentrado')).toHaveValue('20')
    expect(adjustStock).not.toHaveBeenCalled()
  })

  it('leaves a line with no link to the inventory unlinked, even with a namesake supply', async () => {
    // Imported from CSV, or saved before lines were linked: it took no stock.
    // Linking it by name on edit would make the server consume it whole.
    mockRole(false)
    vi.mocked(useProduccion).mockReturnValue({
      lotes: [{ ...LOTE, suppliesUsed: [{ name: 'Concentrado', quantity: 12, unit: 'kg' }] }],
      insumos: [CONCENTRADO],
      crops: [],
      loading: false,
      error: null,
      refetch: vi.fn(),
      create,
      update,
      remove,
      bulkDelete: vi.fn(),
      voidBatch: vi.fn(),
    })
    renderPage()

    fireEvent.click(screen.getAllByLabelText(/^Editar/)[0])
    // The line shows its name with a "Sin vínculo" chip next to it.
    const chip = screen.getByText('Sin vínculo')
    expect(within(chip.parentElement!).getByText('Concentrado')).toBeInTheDocument()
    await userEvent.type(screen.getByPlaceholderText('Observaciones del lote'), 'ok')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(update).toHaveBeenCalled())
    const saved = update.mock.calls[0][0] as LoteProd
    expect(saved.suppliesUsed).toEqual([{ name: 'Concentrado', quantity: 12, unit: 'kg' }])
  })
})

describe('deleting a batch', () => {
  it('says the supplies go back to the stock and deletes through the hook alone', async () => {
    mockRole(true)
    renderPage()

    fireEvent.click(screen.getAllByLabelText(/^Eliminar/)[0])
    expect(screen.getByText(/los insumos que consumió vuelven al stock/i)).toBeInTheDocument()
    // The row has its own "Eliminar"; the one of the confirmation comes last.
    fireEvent.click(screen.getAllByRole('button', { name: 'Eliminar' }).at(-1)!)

    await waitFor(() => expect(remove).toHaveBeenCalledWith('b-1'))
    expect(adjustStock).not.toHaveBeenCalled()
    expect(queueStockAdjustment).not.toHaveBeenCalled()
  })
})

describe('creating a batch', () => {
  it('reads decimal commas, links the supply by id and shows what was discounted', async () => {
    mockRole(true)
    create.mockResolvedValue({
      batchCode: 'API-001',
      offline: false,
      discounts: [
        { supply_id: 's-a', supply_name: 'Concentrado', quantity_decreased: 1.5, remaining: 48.5 },
      ],
    })
    // No batch on the list: the type picker is the only "Leche" on screen.
    vi.mocked(useProduccion).mockReturnValue({
      ...vi.mocked(useProduccion)(),
      lotes: [],
    })
    renderPage()
    await waitFor(() => expect(getUsuarios).toHaveBeenCalled())

    fireEvent.click(screen.getByText('Agregar lote'))
    // Bee products need no animals of the herd.
    pick('Leche', 'Productos apícolas')
    await userEvent.type(screen.getByLabelText(/^Nombre/, { selector: '#lote-nombre' }), 'Cosecha')
    await userEvent.type(screen.getByLabelText(/^Producto/, { selector: '#lote-producto' }), 'Miel')
    pick('Seleccionar ubicación', 'Sala')
    pick('Seleccionar responsable', 'Ana Pérez')
    await userEvent.type(
      screen.getByLabelText(/^Cantidad producida/, { selector: '#lote-cantidad' }),
      '180,5',
    )
    await userEvent.type(
      screen.getByLabelText(/^Horas de trabajo/, { selector: '#lote-horas' }),
      '4,5',
    )
    pick('Seleccionar insumo…', 'Concentrado')
    await userEvent.type(screen.getByLabelText('Cantidad de Concentrado'), '1,5')
    await userEvent.type(screen.getByLabelText(/^Precio de venta por kg/), '3200')
    // The extra cost is required, and 0 is a value.
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/^Costo extra/), '0')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(create).toHaveBeenCalled())
    expect(create.mock.calls[0][0]).toMatchObject({
      rama: 'pecuaria',
      tipo: 'apicolas',
      productoNombre: 'Miel',
      ubicacion: 'Sala',
      facility: 'f-a',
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

  it('asks for the animals of a livestock batch before it can be saved', async () => {
    mockRole(true)
    renderPage()
    fireEvent.click(screen.getByText('Agregar lote'))
    pick('Seleccionar ubicación', 'Sala')
    expect(screen.getByText(/No hay animales compatibles en esta ubicación/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
  })

  it('reads dots as thousands separators, so 1.500 is fifteen hundred', async () => {
    mockRole(true)
    renderPage()

    fireEvent.click(screen.getByText('Agregar lote'))
    await userEvent.type(
      screen.getByLabelText(/^Cantidad producida/, { selector: '#lote-cantidad' }),
      '1.500',
    )
    expect(
      screen.getByLabelText(/^Cantidad producida/, { selector: '#lote-cantidad' }),
    ).toHaveValue('1.500')
    expect(screen.queryByText(/máximo 2 decimales/)).not.toBeInTheDocument()
  })
})

describe('quantity decimals', () => {
  it('takes up to three decimals in the batch quantity and rejects a fourth', async () => {
    mockRole(true)
    renderPage()
    fireEvent.click(screen.getByText('Agregar lote'))
    const cantidad = screen.getByLabelText(/^Cantidad producida/, { selector: '#lote-cantidad' })
    await userEvent.type(cantidad, '0,1259')
    expect(cantidad).toHaveValue('0,125')
    expect(screen.queryByText(/máximo 3 decimales/)).not.toBeInTheDocument()
  })
})

describe('import modal', () => {
  it('opens the shared import modal with the column table and the template download', async () => {
    mockRole(true)
    const user = userEvent.setup()
    renderPage()
    await openImportExport(user)
    await user.click(screen.getAllByRole('button', { name: /Importar CSV/ })[0])
    expect(await screen.findByText('Importar lotes desde CSV o Excel')).toBeInTheDocument()
    expect(screen.getByText(/Columnas requeridas: todas excepto/)).toBeInTheDocument()
    expect(screen.getByText('Ver especificaciones de columnas')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Descargar plantilla/ })).toBeInTheDocument()
    expect(screen.queryByText('Ejemplo de archivo')).not.toBeInTheDocument()
  })
})
