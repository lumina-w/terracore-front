import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// Each Estado view of Producción shows only the columns that mean something
// there, the way Hato and Bajas do in Animales, and the batch form only shows
// the computed fields once the batch exists.

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/shared/ScopeBadge', () => ({ ScopeBadge: () => null }))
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
vi.mock('@/hooks/useProduccion', () => ({ useProduccion: vi.fn() }))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
const sales = vi.hoisted(() => ({ rows: [] as unknown[] }))
vi.mock('@/hooks/useMoneyRecords', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useMoneyRecords')>()),
  useSales: () => ({ sales: sales.rows }),
}))

import { useRole } from '@/hooks/useRole'
import { useProduccion } from '@/hooks/useProduccion'
import { ProduccionPage } from '@/features/produccion/produccion-page'
import { BatchForm } from '@/features/produccion/BatchForm'
import type { LoteProd } from '@/features/produccion/types'

const noop = vi.fn()

function lote(overrides: Partial<LoteProd> = {}): LoteProd {
  return {
    _uuid: 'u1',
    id: 'LCH-001',
    nombre: 'Ordeño mañana',
    fecha: new Date().toISOString().slice(0, 10),
    producto: 'Leche',
    cantidad: 100,
    unidad: 'L',
    suppliesUsed: [],
    responsable: 'ana',
    horas: null,
    costo: null,
    notas: '',
    sale_price: null,
    ...overrides,
  }
}

function mockLotes(lotes: LoteProd[]) {
  vi.mocked(useProduccion).mockReturnValue({
    lotes,
    insumos: [],
    crops: [],
    loading: false,
    error: null,
    refetch: noop,
    create: noop,
    update: noop,
    remove: noop,
    bulkDelete: noop,
    voidBatch: noop,
  })
}

function renderPage() {
  return render(
    <MemoryRouter>
      <ProduccionPage />
    </MemoryRouter>,
  )
}

async function showView(label: RegExp) {
  await userEvent.setup().click(screen.getByRole('tab', { name: label }))
}

function lotsTable(): HTMLElement {
  const table = screen
    .getAllByRole('table')
    .find((t) => within(t).queryByRole('columnheader', { name: /Fecha de creación/ }))
  expect(table).toBeDefined()
  return table!
}

function headers(): string[] {
  return within(lotsTable())
    .getAllByRole('columnheader')
    .map((h) => h.textContent?.trim() ?? '')
}

function expectOneCellPerHeader() {
  const table = lotsTable()
  const count = within(table).getAllByRole('columnheader').length
  const rows = within(table).getAllByRole('row').slice(1)
  expect(rows.length).toBeGreaterThan(0)
  for (const row of rows) expect(within(row).getAllByRole('cell')).toHaveLength(count)
}

const has = (label: string | RegExp) =>
  headers().some((h) => (typeof label === 'string' ? h.startsWith(label) : label.test(h)))

beforeEach(() => {
  sales.rows = []
  mockLotes([
    lote(),
    lote({
      _uuid: 'u2',
      id: 'LCH-002',
      nombre: 'Ordeño tarde',
      estado: 'anulado',
      voidedAt: '2026-05-01',
      voidReason: 'Error de registro',
    }),
  ])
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

describe('Producción table per Estado view', () => {
  it('opens on Disponibles, in its own order', () => {
    renderPage()
    expect(screen.getByRole('tab', { name: /Disponibles/ })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(
      headers()
        .filter(Boolean)
        .map((h) => h.replace(/▲▼$/, '')),
    ).toEqual([
      'Identificador único',
      'Nombre del lote',
      'Rama productiva',
      'Tipo de producto',
      'Nombre del producto',
      'Fecha de producción',
      'Cantidad producida',
      'Cantidad disponible',
      'Área producida',
      'Origen del lote',
      'Insumos consumidos',
      'Horas de trabajo',
      'Costo extra',
      'Costo total',
      'Costo por unidad',
      'Precio de venta',
      'Responsable',
      'Ubicación',
      'Sede',
      'Notas del lote',
      'Fecha de creación',
      'Acciones',
    ])
    expect(within(lotsTable()).queryByText('Ordeño tarde')).toBeNull()
    expectOneCellPerHeader()
  })

  it('splits batches and movements into three tabs, with no Todos', () => {
    renderPage()
    const tabs = within(screen.getByRole('tablist', { name: 'Existencias' }))
      .getAllByRole('tab')
      .map((t) => t.textContent?.trim())
    expect(tabs).toEqual(['Disponibles', 'Agotados y anulados', 'Historial'])
    expect(screen.queryByRole('button', { name: 'Estado de producción' })).toBeNull()
  })

  it('leaves Estado and the void data out of Disponibles', async () => {
    renderPage()
    await showView(/^Disponibles/)
    expect(has('Estado de producción')).toBe(false)
    expect(has('Fecha de anulación')).toBe(false)
    expect(has('Motivo de anulación')).toBe(false)
    expect(has('Cantidad disponible')).toBe(true)
    expectOneCellPerHeader()
  })

  it('keeps ID and Nombre apart in Agotados y anulados, then the void data, without Disponible', async () => {
    renderPage()
    await showView(/Agotados y anulados/)
    expect(
      headers()
        .filter(Boolean)
        .map((h) => h.replace(/▲▼$/, '')),
    ).toEqual([
      'Identificador único',
      'Nombre del lote',
      'Estado de producción',
      'Fecha de anulación',
      'Motivo de anulación',
      'Rama productiva',
      'Tipo de producto',
      'Nombre del producto',
      'Fecha de producción',
      'Cantidad producida',
      'Área producida',
      'Origen del lote',
      'Insumos consumidos',
      'Horas de trabajo',
      'Costo extra',
      'Costo total',
      'Costo por unidad',
      'Precio de venta',
      'Responsable',
      'Ubicación',
      'Sede',
      'Notas del lote',
      'Fecha de creación',
      'Acciones',
    ])
    expect(within(lotsTable()).getByText('Error de registro')).toBeInTheDocument()
    expectOneCellPerHeader()
  })

  it('draws Rama as plain text in every view and Estado as a chip', async () => {
    renderPage()
    // Only status columns carry a chip; Rama is plain text.
    expect(within(lotsTable()).getByText('Pecuaria')).not.toHaveClass('rounded-pill')
    await showView(/Agotados y anulados/)
    expect(within(lotsTable()).getByText('Anulado').className).toMatch(/bg-destructive-100/)
    expect(within(lotsTable()).getByText('Pecuaria')).not.toHaveClass('rounded-pill')
  })
})

describe('Producción filter dropdown per view', () => {
  const dropdown = (name: string) => screen.queryByRole('button', { name })

  it('names the dropdown after the chip column of each view and opens on Todos', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(dropdown('Rama productiva')).not.toBeNull()
    expect(dropdown('Estado de producción')).toBeNull()

    await showView(/Agotados y anulados/)
    expect(dropdown('Rama productiva')).toBeNull()
    await user.click(dropdown('Estado de producción')!)
    const estado = within(screen.getByRole('listbox', { name: 'Estado de producción' }))
      .getAllByRole('button')
      .map((o) => o.textContent?.replace(/\d+$/, '').trim())
    expect(estado).toEqual(['Todos', 'Agotado', 'Anulado'])
    await user.keyboard('{Escape}')

    await showView(/Historial/)
    expect(dropdown('Estado de producción')).toBeNull()
    await user.click(dropdown('Tipo de movimiento')!)
    const kinds = within(screen.getByRole('listbox', { name: 'Tipo de movimiento' }))
      .getAllByRole('button')
      .map((o) => o.textContent?.replace(/\d+$/, '').trim())
    expect(kinds).toEqual(['Todos', 'Entrada', 'Salida', 'Ajuste'])
  })

  it('filters the closed batches by Estado', async () => {
    const user = userEvent.setup()
    renderPage()
    await showView(/Agotados y anulados/)
    expect(screen.queryAllByText('Ordeño tarde').length).toBeGreaterThan(0)
    await user.click(dropdown('Estado de producción')!)
    await user.click(
      within(screen.getByRole('listbox', { name: 'Estado de producción' })).getByRole('button', {
        name: /^Agotado/,
      }),
    )
    // The only closed batch is voided, so Agotado leaves nothing.
    expect(screen.queryAllByText('Ordeño tarde')).toHaveLength(0)
  })

  it('opens Historial on the batch and puts the date right after Existencia nueva', async () => {
    renderPage()
    await showView(/Historial/)
    const table = screen
      .getAllByRole('table')
      .find((t) => within(t).queryByRole('columnheader', { name: /Tipo de movimiento/ }))!
    const heads = within(table)
      .getAllByRole('columnheader')
      .map((h) => h.textContent?.replace(/▲▼$/, '').trim())
      .filter(Boolean)
    expect(heads.slice(0, 3)).toEqual([
      'Lote (nombre e identificador)',
      'Tipo de movimiento',
      'Tipo de producto',
    ])
    expect(heads.slice(4, 7)).toEqual([
      'Existencia anterior',
      'Existencia nueva',
      'Fecha del movimiento',
    ])
  })
})

describe('Producción Historial is a record', () => {
  it('opens the batch without edit, delete or stock actions', async () => {
    const user = userEvent.setup()
    renderPage()
    await showView(/Historial/)
    await user.click((await screen.findAllByRole('button', { name: /^Ver lote/ }))[0])
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Eliminar' })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Más acciones' })).not.toBeInTheDocument()
    expect(
      within(dialog).queryByRole('button', { name: 'Registrar salida' }),
    ).not.toBeInTheDocument()
  })
})

describe('Producción row actions', () => {
  it('puts the stock actions of an available batch in its menu, next to Editar and Eliminar', async () => {
    const user = userEvent.setup()
    renderPage()
    const row = within(lotsTable()).getByText('Ordeño mañana').closest('tr')!
    expect(within(row).getByRole('button', { name: 'Editar LCH-001' })).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: 'Eliminar LCH-001' })).toBeInTheDocument()
    await user.click(within(row).getByRole('button', { name: 'Más acciones' }))
    const menu = within(screen.getByRole('dialog', { name: 'Más acciones' }))
    // Same order as "Más acciones" of the batch detail: least to most important.
    expect(menu.getAllByRole('button').map((b) => b.textContent?.trim())).toEqual([
      'Anular lote',
      'Ajustar stock',
      'Registrar salida',
    ])
  })

  it('leaves a voided batch with Eliminar alone', async () => {
    renderPage()
    await showView(/Agotados y anulados/)
    const row = within(lotsTable()).getByText('Ordeño tarde').closest('tr')!
    const names = within(row)
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label'))
      .filter(Boolean)
    expect(names).toContain('Eliminar LCH-002')
    expect(names).not.toContain('Más acciones')
    expect(names).not.toContain('Editar LCH-002')
  })
})

describe('Producción sort across Estado views', () => {
  it('drops a sort on a column the new view hides', async () => {
    const user = userEvent.setup()
    renderPage()
    const clear = () => screen.getByRole('button', { name: /Limpiar filtros/ })
    expect(clear()).toBeDisabled()
    await user.click(within(lotsTable()).getByRole('button', { name: /^Cantidad disponible/ }))
    expect(clear()).toBeEnabled()
    await showView(/Agotados y anulados/)
    expect(clear()).toBeDisabled()
  })
})

describe('Producción batch form', () => {
  it('shows no computed status fields while creating a batch', () => {
    const { container } = render(
      <MemoryRouter>
        <BatchForm
          title="Nuevo lote"
          subtitle=""
          teamUsers={[]}
          insumos={[]}
          crops={[]}
          facilities={[{ id: 'f-a', name: 'Finca' }]}
          defaultFacility="f-a"
          isAdmin
          currentUserId="1"
          onCancel={noop}
          onSave={noop}
        />
      </MemoryRouter>,
    )
    expect(container.ownerDocument.querySelector('#lote-cantidad')).not.toBeNull()
    for (const id of ['lote-disponible', 'lote-estado', 'lote-voided-at', 'lote-void-reason'])
      expect(container.ownerDocument.querySelector(`#${id}`)).toBeNull()
  })

  it('shows what is left of the batch after its sales, not the quantity produced', async () => {
    sales.rows = [{ id: 's1', batch: 'u1', quantity: 30, date: '2026-05-02', customer: '' }]
    mockLotes([lote()])
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getAllByRole('button', { name: /^Editar$/ })[0])
    // The column filter of Cantidad producida has the same name: take the form field.
    const field = (await screen.findAllByLabelText(/Cantidad producida/)).find((el) =>
      el.closest('form'),
    )
    const form = field?.closest('form') ?? document.body
    expect(form.querySelector('#lote-disponible')).toHaveValue('70 L')
    expect(form.querySelector('#lote-estado')).toHaveValue('Disponible')
    expect(form.querySelector('#lote-voided-at')).toBeNull()
  })
})
