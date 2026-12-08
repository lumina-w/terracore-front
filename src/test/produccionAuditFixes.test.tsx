import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// Producción against the rules the rest of the app already follows: a past-due
// account keeps the export (like Cultivos), the chart title follows its grouping,
// a voided batch offers no Editar (the server refuses it) and an exit or an
// adjustment is deleted from the batch detail after a confirmation.

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/shared/ScopeBadge', () => ({ ScopeBadge: () => null }))
vi.mock('@/hooks/useModuleAccess', () => ({
  useModuleAccess: () => ({ csvImport: true, csvExport: true }),
}))
const guard = vi.hoisted(() => ({
  isBlocked: false,
  isReadOnly: false,
  isExportBlocked: false,
}))
vi.mock('@/hooks/useTrialGuard', () => ({
  useTrialGuard: () => ({ ...guard, needsCard: false, status: null }),
}))
vi.mock('@/services/csvActivity', () => ({ logCsvActivity: vi.fn() }))
vi.mock('@/services/exportRequest', () => ({
  checkExportApproval: vi.fn(),
  consumeExportApproval: vi.fn(),
  requestExport: vi.fn(),
  approveExport: vi.fn(),
}))
vi.mock('@/hooks/useProduccion', () => ({ useProduccion: vi.fn() }))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))

import { useRole } from '@/hooks/useRole'
import { useProduccion } from '@/hooks/useProduccion'
import { checkExportApproval } from '@/services/exportRequest'
import { ProduccionPage } from '@/features/produccion/produccion-page'
import { BatchDetailModal, type StockLine } from '@/features/produccion/BatchDetailModal'
import type { LoteProd } from '@/features/produccion/types'
import type { BatchMovement } from '@/hooks/useBatchMovements'
import { openImportExport } from '@/test/importExportMenu'

const noop = vi.fn()

function lote(overrides: Partial<LoteProd> = {}): LoteProd {
  return {
    _uuid: 'u1',
    id: 'LCH-001',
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

beforeEach(() => {
  Object.assign(guard, { isBlocked: false, isReadOnly: false, isExportBlocked: false })
  mockLotes([lote()])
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
})

describe('Producción export on a past-due account', () => {
  it('keeps the export flow instead of opening Acceso de solo lectura', async () => {
    Object.assign(guard, { isReadOnly: true })
    vi.mocked(checkExportApproval).mockResolvedValue({ approved: false, id: null })
    renderPage()
    await openImportExport()
    await userEvent.click(await screen.findByText('Exportar CSV'))
    await waitFor(() => expect(checkExportApproval).toHaveBeenCalledWith('produccion'))
    expect(screen.queryByText('Acceso de solo lectura')).not.toBeInTheDocument()
  })

  it('still stops an ended trial', async () => {
    Object.assign(guard, { isBlocked: true, isExportBlocked: true })
    renderPage()
    await openImportExport()
    await userEvent.click(await screen.findByText('Exportar CSV'))
    expect(checkExportApproval).not.toHaveBeenCalled()
  })
})

describe('Producción chart title', () => {
  it('says semana for the weekly windows and mes once the window groups by month', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(screen.getByText('Producción por semana')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: '90 días' }))
    expect(await screen.findByText('Producción por mes')).toBeInTheDocument()
    expect(screen.queryByText('Producción por semana')).not.toBeInTheDocument()
  })
})

function expectOneCellPerHeader(table: HTMLElement) {
  const headers = within(table).getAllByRole('columnheader').length
  const rows = within(table).getAllByRole('row').slice(1)
  expect(rows.length).toBeGreaterThan(0)
  for (const row of rows) expect(within(row).getAllByRole('cell')).toHaveLength(headers)
}

describe('Producción table', () => {
  it('renders one cell per column header, Fecha de creación included', async () => {
    mockLotes([lote({})])
    renderPage()
    const tables = await screen.findAllByRole('table')
    const lots = tables.find((t) =>
      within(t).queryByRole('columnheader', { name: /Fecha de creación/ }),
    )
    expect(lots).toBeDefined()
    expectOneCellPerHeader(lots!)
  })
})

describe('Producción voided batch', () => {
  it('offers no Editar on the row or the card of a voided batch, only Eliminar', async () => {
    const user = userEvent.setup()
    mockLotes([lote({ estado: 'anulado', voidedAt: '2026-05-01' })])
    renderPage()
    await user.click(screen.getByRole('tab', { name: /Agotados y anulados/ }))
    // The mobile cards and the desktop table are both in the DOM.
    expect(screen.queryAllByRole('button', { name: /^Editar/ })).toHaveLength(0)
    expect(screen.getAllByRole('button', { name: /^Eliminar/ }).length).toBeGreaterThanOrEqual(2)
  })
})

describe('BatchDetailModal movement delete', () => {
  const exit: BatchMovement = {
    id: 'm1',
    batch: 'u1',
    kind: 'salida',
    reason: 'donacion',
    reasonDetail: '',
    quantity: 5,
    date: '2026-05-02',
    note: '',
  }
  const lines: StockLine[] = [
    { id: 's1', date: '2026-05-03', label: 'Venta a Juan', quantity: -10 },
    { id: 'm1', date: '2026-05-02', label: 'Donación', quantity: -5, movement: exit },
  ]
  // Exits and adjustments live in the Movimientos tab of the modal.
  const renderDetail = (props: Partial<React.ComponentProps<typeof BatchDetailModal>> = {}) => {
    const view = render(
      <MemoryRouter>
        <BatchDetailModal
          batch={lote()}
          isOpen
          onClose={vi.fn()}
          available={85}
          stockLines={lines}
          {...props}
        />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('tab', { name: /^Movimientos/ }))
    return view
  }

  it('deletes an exit after the shared confirmation, and never offers it for a sale', async () => {
    const user = userEvent.setup()
    const onDeleteMovement = vi.fn().mockResolvedValue(undefined)
    renderDetail({ onDeleteMovement })
    const buttons = screen.getAllByRole('button', { name: /^Eliminar salida/ })
    expect(buttons).toHaveLength(1)
    await user.click(buttons[0])
    expect(screen.getByRole('heading', { name: 'Eliminar salida' })).toBeInTheDocument()
    expect(onDeleteMovement).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))
    await waitFor(() => expect(onDeleteMovement).toHaveBeenCalledWith(exit))
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Eliminar salida' })).not.toBeInTheDocument(),
    )
  })

  it('cancels without deleting', async () => {
    const user = userEvent.setup()
    const onDeleteMovement = vi.fn()
    renderDetail({ onDeleteMovement })
    await user.click(screen.getByRole('button', { name: /^Eliminar salida/ }))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onDeleteMovement).not.toHaveBeenCalled()
  })

  it('offers no delete without the handler (not an admin) or on a voided batch', () => {
    const { unmount } = renderDetail()
    expect(screen.queryByRole('button', { name: /^Eliminar salida/ })).not.toBeInTheDocument()
    unmount()
    renderDetail({ batch: lote({ estado: 'anulado' }), onDeleteMovement: vi.fn() })
    expect(screen.queryByRole('button', { name: /^Eliminar salida/ })).not.toBeInTheDocument()
  })
})
