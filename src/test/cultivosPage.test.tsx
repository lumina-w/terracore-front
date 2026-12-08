import { buildXlsx } from '@/test/xlsxFixture'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

// Cultivos is laid out like Animales: header with Importar / Exportar / Nuevo,
// summary cards, state chips with counts, a sortable table with selection and
// bulk delete, pagination, a detail sheet, the shared form and the shared CSV
// import flow (pick a file, preview every row, import the valid ones).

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
const facilityState = vi.hoisted(() => ({
  facilities: [{ id: 'f-1', name: 'Finca Norte', is_active: true }],
}))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: null,
    activeFacility: null,
    facilities: facilityState.facilities,
    loading: false,
  }),
}))
vi.mock('@/services/csvActivity', () => ({ logCsvActivity: vi.fn(), logCsvImport: vi.fn() }))
vi.mock('@/services/exportRequest', () => ({
  checkExportApproval: vi.fn(),
  consumeExportApproval: vi.fn(),
}))
vi.mock('@/hooks/useCultivos', () => ({ useCultivos: vi.fn() }))
// The places of each facility, read from Dexie in the app.
vi.mock('@/hooks/useLocations', () => ({
  useLocations: () => ({
    locations: [{ id: 'l-1', facility: 'f-1', name: 'Lote 1' }],
    all: [{ id: 'l-1', facility: 'f-1', name: 'Lote 1' }],
    loading: false,
    ensure: vi.fn(),
    rename: vi.fn(),
    remove: vi.fn(),
  }),
}))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
const taken = vi.hoisted(() => ({ codes: ['FRU-001', 'BEB-001'] as string[] }))
vi.mock('@/hooks/useTakenCodes', () => ({ useTakenCodes: () => taken.codes }))
vi.mock('@/features/cultivos/cultivosService', () => ({ importCrops: vi.fn() }))
vi.mock('@/lib/afterImport', () => ({ syncAfterImport: vi.fn() }))
vi.mock('@/lib/csv', async (orig) => ({
  ...(await orig<typeof import('@/lib/csv')>()),
  triggerDownload: vi.fn(),
}))

import { useRole } from '@/hooks/useRole'
import { useCultivos } from '@/hooks/useCultivos'
import { importCrops } from '@/features/cultivos/cultivosService'
import { CultivosPage } from '@/features/cultivos/cultivos-page'
import type { Crop } from '@/features/cultivos/types'
import { logCsvImport } from '@/services/csvActivity'
import { checkExportApproval } from '@/services/exportRequest'
import { syncAfterImport } from '@/lib/afterImport'
import { parseCsvText, triggerDownload } from '@/lib/csv'
import { CSV_HEADERS, CSV_REQUIRED_HEADERS, parseCropsCsv } from '@/features/cultivos/cultivosCsv'
import { openImportExport } from '@/test/importExportMenu'

function crop(over: Partial<Crop> = {}): Crop {
  return {
    id: 'c1',
    code: 'FRU-001',
    type: 'frutales',
    name: 'Plátano',
    location: 'Lote 1',
    variety: 'Hartón',
    area_hectares: '2.50',
    planting_date: '2026-01-15',
    status: 'activo',
    close_reason: null,
    closed_at: null,
    loss_cause: '',
    close_note: '',
    partial_losses: [],
    facility: null,
    note: '',
    ...over,
  }
}

const CROPS = [
  crop(),
  crop({
    id: 'c2',
    code: 'BEB-001',
    type: 'bebidas',
    name: 'Cacao',
    location: 'Lote 1',
    variety: 'CCN-51',
    area_hectares: '10',
    status: 'activo',
    close_reason: null,
    closed_at: null,
    loss_cause: '',
    close_note: '',
    partial_losses: [],
    facility: 'f-1',
    note: 'Plaga',
  }),
]

/** A maize lost to a pest: a closed cycle, out of the default list. */
const CLOSED = crop({
  id: 'c3',
  code: 'CER-001',
  type: 'cereales',
  name: 'Maíz',
  variety: 'ICA',
  area_hectares: '3',
  status: 'perdido',
  close_reason: 'perdida_total',
  closed_at: '2026-04-01',
  loss_cause: 'plaga_enfermedad',
})

const create = vi.fn()
const update = vi.fn()
const remove = vi.fn()
const bulkRemove = vi.fn()
// Parsing a workbook is far slower than a CSV; on a loaded CI runner it outlasts
// findBy's default one-second wait.
const XLSX_PARSE_TIMEOUT = 10_000

const closeCycle = vi.fn()
const reopenCycle = vi.fn()
const savePartialLosses = vi.fn()
const refetch = vi.fn()

function mockRole(role: 'admin' | 'operator' | 'readonly') {
  vi.mocked(useRole).mockReturnValue({
    role,
    currentUserName: 'ana',
    currentUserId: '1',
    isAdmin: role === 'admin',
    canWrite: role !== 'readonly',
    canDelete: role === 'admin',
    canExport: true,
    canImport: role === 'admin',
  })
}

function renderPage() {
  return render(
    <MemoryRouter>
      <CultivosPage />
    </MemoryRouter>,
  )
}

function mockCrops(crops: Crop[]) {
  vi.mocked(useCultivos).mockReturnValue({
    crops,
    loading: false,
    error: null,
    refetch,
    create,
    update,
    remove,
    bulkRemove,
    closeCycle,
    reopenCycle,
    savePartialLosses,
  })
}

beforeEach(() => {
  facilityState.facilities = [{ id: 'f-1', name: 'Finca Norte', is_active: true }]
  for (const fn of [
    create,
    update,
    remove,
    bulkRemove,
    closeCycle,
    reopenCycle,
    savePartialLosses,
    refetch,
  ])
    fn.mockReset()
  vi.mocked(importCrops).mockReset()
  vi.mocked(logCsvImport).mockReset()
  vi.mocked(checkExportApproval).mockReset()
  vi.mocked(triggerDownload).mockReset()
  vi.mocked(useCultivos).mockReturnValue({
    crops: CROPS,
    loading: false,
    error: null,
    refetch,
    create,
    update,
    remove,
    bulkRemove,
    closeCycle,
    reopenCycle,
    savePartialLosses,
  })
  mockRole('admin')
})

function expectOneCellPerHeader(table: HTMLElement) {
  const headers = within(table).getAllByRole('columnheader').length
  const rows = within(table).getAllByRole('row').slice(1)
  expect(rows.length).toBeGreaterThan(0)
  for (const row of rows) expect(within(row).getAllByRole('cell')).toHaveLength(headers)
}

describe('Cultivos layout matches Animales', () => {
  it('renders one cell per column header, Fecha de creación included', () => {
    renderPage()
    expectOneCellPerHeader(screen.getByRole('table'))
  })

  it('shows the title, subtitle and the Importar / Exportar / Nuevo buttons of the other modules', async () => {
    renderPage()
    expect(screen.getByRole('heading', { name: 'Cultivos y lotes sembrados' })).toBeInTheDocument()
    expect(
      screen.getByText(/Cada lote con su tipo, variedad, área, sede y fecha de siembra/),
    ).toBeInTheDocument()
    await openImportExport()
    expect(screen.getByRole('button', { name: /Importar CSV/ })).toBeInTheDocument()
    await openImportExport()
    expect(screen.getByRole('button', { name: /Exportar CSV/ })).toBeEnabled()
    // One button, in the header next to Importar on every width (no mobile FAB).
    const nuevo = screen.getAllByRole('button', { name: 'Agregar cultivo' })
    expect(nuevo).toHaveLength(1)
    expect(nuevo[0]).not.toHaveClass('max-md:hidden')
  })

  it('disables Exportar instead of hiding it when there is nothing to export', async () => {
    vi.mocked(useCultivos).mockReturnValue({
      crops: [],
      loading: false,
      error: null,
      refetch,
      create,
      update,
      remove,
      bulkRemove,
      closeCycle,
      reopenCycle,
      savePartialLosses,
    })
    renderPage()
    await openImportExport()
    expect(screen.getByRole('button', { name: /Exportar CSV/ })).toBeDisabled()
    // With no records the shared empty state replaces the table: no column headers.
    expect(screen.getByText('Sin cultivos registrados')).toBeInTheDocument()
    expect(
      screen.getByText('Agrega tu primer cultivo o impórtalos desde una plantilla.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
    // The empty table offers no second create button: it lives in the header only.
    expect(screen.getAllByRole('button', { name: 'Agregar cultivo' })).toHaveLength(1)
  })

  it('exports the Sede names so the CSV reimports with several facilities', async () => {
    const user = userEvent.setup()
    facilityState.facilities = [
      { id: 'f-1', name: 'Finca Norte', is_active: true },
      { id: 'f-2', name: 'Finca Sur', is_active: true },
    ]
    mockCrops([
      crop({ facility: 'f-1', planting_cost: '0', maintenance_cost: '0' }),
      crop({
        id: 'c2',
        code: 'BEB-001',
        type: 'bebidas',
        name: 'Cacao',
        facility: 'f-2',
        planting_cost: '0',
        maintenance_cost: '0',
      }),
    ])
    vi.mocked(checkExportApproval).mockResolvedValue({ approved: true, id: null })

    renderPage()
    await openImportExport(user)
    await user.click(screen.getByText('Exportar CSV'))
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Confirmar exportación' })).getByText(
        'Exportar CSV',
      ),
    )

    const [, content] = vi.mocked(triggerDownload).mock.calls[0]
    expect(
      parseCsvText(content)
        .slice(1)
        .map((row) => row[9]),
    ).toEqual(['Finca Norte', 'Finca Sur'])
    const imported = parseCropsCsv(content, { facilities: facilityState.facilities })
    expect(imported.errors).toEqual([])
    expect(imported.rows.every((row) => row.ok)).toBe(true)
    expect(imported.rows.map((row) => row.data?.facility)).toEqual(['f-1', 'f-2'])
  })

  it('shows the summary cards with the totals and a collapsible toggle', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(screen.getByText('Cultivos en curso')).toBeInTheDocument()
    expect(screen.getByText('Ciclos de los cultivos')).toBeInTheDocument()
    expect(screen.getByText('Área en producción')).toBeInTheDocument()
    expect(screen.getAllByText('12,5').length).toBeGreaterThan(0)
    // Closed by default, like every collapsible card.
    await user.click(screen.getByRole('button', { name: 'Ver resumen' }))
    await user.click(screen.getByRole('button', { name: 'Colapsar resumen' }))
    expect(screen.getByRole('button', { name: 'Ver resumen' })).toBeInTheDocument()
  })

  it('orders the columns of each tab like Animales: the closing first among closed cycles', async () => {
    const user = userEvent.setup()
    mockCrops([...CROPS, CLOSED])
    renderPage()
    const heads = () =>
      within(screen.getByRole('table'))
        .getAllByRole('columnheader')
        .map((h) => (h.textContent ?? '').replace(/[▲▼]/g, '').trim())
        .filter(Boolean)
    const open = heads()
    expect(open.slice(0, 7)).toEqual([
      'Identificador único',
      'Nombre del cultivo',
      'Tipo de cultivo',
      'Variedad',
      'Fecha de siembra',
      'Área sembrada',
      'Área perdida',
    ])
    expect(open).not.toContain('Estado')
    expect(open).not.toContain('Motivo de cierre')

    await user.click(screen.getByRole('tab', { name: /Ciclos cerrados/ }))
    const closed = heads()
    expect(closed.slice(0, 5)).toEqual([
      'Cultivo (nombre e identificador)',
      'Motivo de cierre',
      'Fecha de cierre',
      'Causa de pérdida',
      'Nota de cierre',
    ])
    expect(closed).not.toContain('Estado')
    expect(closed).not.toContain('Identificador único')
    expectOneCellPerHeader(screen.getByRole('table'))
  })

  it('lists open cycles in the En curso tab and closed ones in the Ciclos cerrados tab', async () => {
    const user = userEvent.setup()
    mockCrops([...CROPS, CLOSED])
    renderPage()
    const table = screen.getByRole('table')
    expect(screen.getByRole('tab', { name: /En curso/ })).toHaveAttribute('aria-selected', 'true')
    expect(within(table).getByText('FRU-001')).toBeInTheDocument()
    expect(within(table).queryByText('CER-001')).not.toBeInTheDocument()
    // Closed-only columns are hidden on the active tab.
    expect(within(table).queryByRole('columnheader', { name: /Causa de pérdida/ })).toBeNull()
    expect(screen.getAllByText('12,5').length).toBeGreaterThan(0)

    await user.click(screen.getByRole('tab', { name: /Ciclos cerrados/ }))
    expect(screen.getByRole('tab', { name: /Ciclos cerrados/ })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Limpiar filtros' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Importar\/Exportar/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /Agregar cultivo/ })).toBeDisabled()
    expect(document.querySelector('[data-module-actions]')).toHaveAttribute('data-visible', 'false')
    expect(within(table).getByText('CER-001')).toBeInTheDocument()
    expect(within(table).queryByText('FRU-001')).not.toBeInTheDocument()
    expect(within(table).getByText('01/04/2026')).toBeInTheDocument()
    expect(
      within(table).getByRole('columnheader', { name: /Causa de pérdida/ }),
    ).toBeInTheDocument()
    expectOneCellPerHeader(table)
    // Tipo is plain text among closed cycles, so its dropdown gives way to Motivo de cierre.
    expect(document.querySelector('button[aria-haspopup="listbox"][aria-label="Tipo"]')).toBeNull()
    // Closed-cycle reasons are available in their shared filter menu.
    await user.click(screen.getByRole('button', { name: 'Motivo de cierre' }))
    expect(screen.getByRole('button', { name: /^Pérdida total/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Pérdida total/ }))
    expect(within(table).getByText('CER-001')).toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'Limpiar filtros' })[0])
    expect(within(table).getByText('CER-001')).toBeInTheDocument()
  })

  it('shows the name with the icon of its category, Tipo as plain text and Ubicación as columns', () => {
    renderPage()
    const table = screen.getByRole('table')
    expect(within(table).getAllByRole('img', { name: 'Frutales' }).length).toBeGreaterThan(0)
    expect(within(table).getByRole('button', { name: 'Plátano' })).toBeInTheDocument()
    expect(within(table).getByText('Cultivos para bebidas')).not.toHaveClass('rounded-pill')
    expect(within(table).getAllByText('Lote 1').length).toBe(2)
  })

  it('draws Tipo as plain text among closed cycles', async () => {
    const user = userEvent.setup()
    mockCrops([...CROPS, CLOSED])
    renderPage()
    await user.click(screen.getByRole('tab', { name: /Ciclos cerrados/ }))
    const table = screen.getByRole('table')
    expect(within(table).getByText('Cereales')).not.toHaveClass('rounded-pill')
  })

  it('searches and explains an empty result with a way out', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.type(screen.getByPlaceholderText('Buscar ID, nombre, variedad o ubicación…'), 'zzz')
    expect(screen.getAllByText('Sin resultados').length).toBeGreaterThan(0)
    // One Limpiar filtros only, next to Importar and Agregar cultivo in the header.
    expect(screen.getAllByRole('button', { name: 'Limpiar filtros' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Agregar cultivo' })).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(within(screen.getByRole('table')).getByText('FRU-001')).toBeInTheDocument()
  })

  it('paginates with the shared Pagination', () => {
    renderPage()
    expect(screen.getByText('Mostrando 1–2 de 2')).toBeInTheDocument()
    expect(screen.getByText('por página')).toBeInTheDocument()
  })

  it('gives a read-only user no selection and no write actions', () => {
    mockRole('readonly')
    renderPage()
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Agregar cultivo' })).not.toBeInTheDocument()
    expect(screen.queryAllByRole('button', { name: /Editar FRU-001/ })).toHaveLength(0)
    expect(screen.queryByRole('button', { name: /Importar CSV/ })).not.toBeInTheDocument()
  })
})

describe('Cultivos detail, edit and delete', () => {
  it('opens the detail sheet from the type of a row', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(within(screen.getByRole('table')).getByRole('button', { name: 'Cacao' }))
    expect((await screen.findAllByText('Cacao · CCN-51')).length).toBeGreaterThan(1)
    const sheet = within(screen.getByRole('complementary'))
    expect(sheet.getByText('Finca Norte')).toBeInTheDocument()
    expect(sheet.getByText('Plaga')).toBeInTheDocument()
    expect(sheet.getByRole('button', { name: 'Editar' })).toBeInTheDocument()
    expect(sheet.getByRole('button', { name: 'Eliminar' })).toBeInTheDocument()
  })

  it('comes back to the detail sheet after cancelling an edit opened from it', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(within(screen.getByRole('table')).getByRole('button', { name: 'Cacao' }))
    await user.click(
      within(screen.getByRole('complementary')).getByRole('button', { name: 'Editar' }),
    )
    expect(await screen.findByRole('heading', { name: /^Editar / })).toBeInTheDocument()
    expect(screen.queryByRole('complementary')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('heading', { name: /^Editar / })).toBeNull()
    expect(within(screen.getByRole('complementary')).getByText('Plaga')).toBeInTheDocument()
  })

  it('does not come back to the detail sheet of a crop deleted from it', async () => {
    const user = userEvent.setup()
    remove.mockResolvedValue(undefined)
    renderPage()
    await user.click(within(screen.getByRole('table')).getByRole('button', { name: 'Cacao' }))
    await user.click(
      within(screen.getByRole('complementary')).getByRole('button', { name: 'Eliminar' }),
    )
    const heading = await screen.findByRole('heading', { name: 'Eliminar cultivo' })
    await user.click(
      within(heading.closest('.bg-card') as HTMLElement).getByRole('button', { name: 'Eliminar' }),
    )
    await waitFor(() => expect(remove).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('complementary')).toBeNull())
  })

  it('asks for confirmation before deleting and tells which crop went', async () => {
    const user = userEvent.setup()
    remove.mockResolvedValue(undefined)
    renderPage()
    await user.click(screen.getAllByRole('button', { name: 'Eliminar BEB-001' })[0])
    const heading = await screen.findByRole('heading', { name: 'Eliminar cultivo' })
    const dialog = within(heading.closest('.bg-card') as HTMLElement)
    expect(dialog.getByText(/¿Seguro que quieres eliminar/)).toBeInTheDocument()
    // Like Animales: delete is for a record loaded by mistake, the end of a crop is a closure.
    expect(dialog.getByText(/Úsalo solo si lo cargaste por error/)).toBeInTheDocument()
    expect(dialog.getByText(/usa «Cerrar ciclo»/)).toBeInTheDocument()
    await user.click(dialog.getByRole('button', { name: 'Eliminar' }))
    await waitFor(() => expect(remove).toHaveBeenCalledWith('c2'))
    expect(await screen.findByText('Cultivo BEB-001 eliminado')).toBeInTheDocument()
  })

  it('closes a cycle from the row and says how it ended', async () => {
    const user = userEvent.setup()
    closeCycle.mockResolvedValue(undefined)
    renderPage()
    await user.click(screen.getAllByRole('button', { name: 'Cerrar ciclo de FRU-001' })[0])
    await screen.findByRole('heading', { name: 'Cerrar el ciclo de Plátano' })
    // The modal's own confirm, not the row action.
    const confirm = screen
      .getAllByRole('button', { name: 'Cerrar ciclo' })
      .find((b) => !b.getAttribute('aria-label'))!
    await user.click(confirm)
    await waitFor(() =>
      expect(closeCycle).toHaveBeenCalledWith(
        'c1',
        expect.objectContaining({ reason: 'cosecha_final', lossCause: '', note: '' }),
      ),
    )
    expect(await screen.findByText('Ciclo de FRU-001 cerrado: Cosecha final')).toBeInTheDocument()
  })

  it('reopens a closed cycle after asking', async () => {
    const user = userEvent.setup()
    reopenCycle.mockResolvedValue(undefined)
    mockCrops([...CROPS, CLOSED])
    renderPage()
    await user.click(screen.getByRole('tab', { name: /Ciclos cerrados/ }))
    await user.click(screen.getAllByRole('button', { name: 'Reabrir ciclo de CER-001' })[0])
    expect(await screen.findByText(/Pérdida total, 01\/04\/2026/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reabrir ciclo' }))
    await waitFor(() => expect(reopenCycle).toHaveBeenCalledWith('c3'))
  })

  it('adds a partial loss to the ones the crop already has', async () => {
    const user = userEvent.setup()
    savePartialLosses.mockResolvedValue(undefined)
    const earlier = { date: '2026-03-01', area_hectares: '0.50', cause: 'clima' as const, note: '' }
    mockCrops([crop({ partial_losses: [earlier] })])
    renderPage()
    expect(screen.getAllByText('0,5 ha perdidas').length).toBeGreaterThan(0)
    await user.click(screen.getAllByRole('button', { name: 'Más acciones' })[0])
    await user.click(screen.getByRole('button', { name: 'Registrar pérdida parcial' }))
    await user.type(screen.getByLabelText(/Hectáreas perdidas/), '1')
    await user.click(document.getElementById('loss-cause') as HTMLElement)
    await user.click(screen.getByRole('button', { name: 'Plaga o enfermedad' }))
    await user.click(screen.getByRole('button', { name: 'Registrar pérdida' }))
    await waitFor(() =>
      expect(savePartialLosses).toHaveBeenCalledWith('c1', [
        earlier,
        expect.objectContaining({ area_hectares: '1.00', cause: 'plaga_enfermedad' }),
      ]),
    )
  })

  it('registers a partial loss from the detail sheet, which is how a phone reaches it', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(within(screen.getByRole('table')).getByRole('button', { name: 'Cacao' }))
    const sheet = within(screen.getByRole('complementary'))
    await user.click(sheet.getByRole('button', { name: 'Más acciones' }))
    await user.click(screen.getByRole('menuitem', { name: /Registrar pérdida parcial/ }))
    expect(await screen.findByLabelText(/Hectáreas perdidas/)).toBeInTheDocument()
  })

  it('leaves Estado and the closing out of the form of an open crop', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getAllByRole('button', { name: 'Editar FRU-001' })[0])
    await screen.findByRole('heading', { name: 'Editar FRU-001' })
    expect(document.getElementById('crop-status')).toBeNull()
    expect(document.getElementById('crop-close-reason')).toBeNull()
    expect(document.getElementById('crop-closed-at')).toBeNull()
    expect(document.getElementById('crop-partial-losses')).toBeNull()
  })

  it('shows the closing in the form of a closed crop', async () => {
    const user = userEvent.setup()
    mockCrops([...CROPS, CLOSED])
    renderPage()
    await user.click(screen.getByRole('tab', { name: /Ciclos cerrados/ }))
    await user.click(screen.getAllByRole('button', { name: `Editar ${CLOSED.code}` })[0])
    await screen.findByRole('heading', { name: `Editar ${CLOSED.code}` })
    expect(document.getElementById('crop-status')).toBeNull()
    expect(document.getElementById('crop-close-reason')).toBeInTheDocument()
    expect(document.getElementById('crop-closed-at')).toBeInTheDocument()
  })

  it('shows the partial losses in the form only when the crop has some', async () => {
    const user = userEvent.setup()
    const loss = { date: '2026-03-01', area_hectares: '0.50', cause: 'clima' as const, note: '' }
    mockCrops([crop({ partial_losses: [loss] })])
    renderPage()
    await user.click(screen.getAllByRole('button', { name: 'Editar FRU-001' })[0])
    await screen.findByRole('heading', { name: 'Editar FRU-001' })
    expect(document.getElementById('crop-partial-losses')).toBeInTheDocument()
  })

  it('edits a crop through the shared form and keeps Guardar off until something changed', async () => {
    const user = userEvent.setup()
    update.mockResolvedValue(undefined)
    // A record with no facility takes the tenant's only one on open, which is a change:
    // start from one already in it so nothing differs until the user edits.
    mockCrops([crop({ facility: 'f-1' }), CROPS[1]])
    renderPage()
    await user.click(screen.getAllByRole('button', { name: 'Editar FRU-001' })[0])
    expect(await screen.findByRole('heading', { name: 'Editar FRU-001' })).toBeInTheDocument()
    const save = screen.getByRole('button', { name: 'Guardar cambios' })
    expect(save).toBeDisabled()
    await user.clear(screen.getByLabelText(/^Variedad/, { selector: 'input' }))
    await user.type(screen.getByLabelText(/^Variedad/, { selector: 'input' }), 'Dominico')
    expect(save).toBeEnabled()
    await user.click(save)
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        'c1',
        expect.objectContaining({ code: 'FRU-001', variety: 'Dominico', area_hectares: '2.50' }),
      ),
    )
    expect(await screen.findByText('Cultivo FRU-001 actualizado')).toBeInTheDocument()
  })

  it('shows the error of the server in a toast and leaves the form open', async () => {
    const user = userEvent.setup()
    update.mockRejectedValue(new Error('Ya existe un cultivo con ese código.'))
    renderPage()
    await user.click(screen.getAllByRole('button', { name: 'Editar FRU-001' })[0])
    await user.type(await screen.findByLabelText(/^Variedad/, { selector: 'input' }), 'x')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Ya existe un cultivo con ese código.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Editar FRU-001' })).toBeInTheDocument()
  })
})

describe('Cultivos new crop form', () => {
  it('suggests past a code the list does not show (other facility, deleted, filtered out)', async () => {
    const user = userEvent.setup()
    taken.codes = ['FRU-001', 'FRU-007', 'BEB-003']
    try {
      renderPage()
      await user.click(screen.getAllByRole('button', { name: 'Agregar cultivo' })[0])
      const code = await screen.findByLabelText(/^ID/, { selector: 'input' })
      await user.click(document.getElementById('crop-type')!)
      const typeMenu = within(document.querySelector('[data-cs-drop]') as HTMLElement)
      await user.click(typeMenu.getByRole('button', { name: 'Frutales' }))
      expect(code).toHaveValue('FRU-008')
    } finally {
      taken.codes = ['FRU-001', 'BEB-001']
    }
  })

  it('lays the form in two columns, widening only the last field of an odd count', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getAllByRole('button', { name: 'Agregar cultivo' })[0])
    await screen.findByRole('heading', { name: 'Nuevo cultivo' })
    const notes = (document.getElementById('crop-nota') as HTMLElement).closest(
      '.min-w-0',
    ) as HTMLElement
    const grid = notes.parentElement as HTMLElement
    expect(grid).toHaveClass('grid-cols-1', 'md:grid-cols-2')
    const items = Array.from(grid.children)
    const wide = items.filter((c) => c.classList.contains('md:col-span-2'))
    expect(wide).toEqual(items.length % 2 === 1 ? [items[items.length - 1]] : [])
  })

  it('suggests the next code by type and only enables Guardar with the required fields', async () => {
    const user = userEvent.setup()
    create.mockResolvedValue(undefined)
    renderPage()
    await user.click(screen.getAllByRole('button', { name: 'Agregar cultivo' })[0])
    expect(await screen.findByRole('heading', { name: 'Nuevo cultivo' })).toBeInTheDocument()

    const code = screen.getByLabelText(/^ID/, { selector: 'input' })
    // Default type is preselected so its ID prefix is assigned right away.
    expect(code).toHaveValue('CER-001')
    expect(code).toHaveAttribute('readonly')
    const pickType = async (label: string) => {
      await user.click(document.getElementById('crop-type')!)
      const typeMenu = within(document.querySelector('[data-cs-drop]') as HTMLElement)
      await user.click(typeMenu.getByRole('button', { name: label }))
    }
    await pickType('Frutales')
    expect(code).toHaveValue('FRU-002')
    await pickType('Cultivos para bebidas')
    expect(code).toHaveValue('BEB-002')
    // The examples of the category show under the field.
    expect(screen.getByText('Ej.: café, cacao y té')).toBeInTheDocument()
    await user.type(screen.getByLabelText(/^Nombre/, { selector: 'input' }), 'Cacao')
    // The place comes from the catalog of the facility.
    await user.click(document.getElementById('crop-location')!)
    await user.click(
      within(document.querySelector('[data-cs-drop]') as HTMLElement).getByRole('button', {
        name: 'Lote 1',
      }),
    )

    const sede = screen.getByLabelText(/^Sede/, { selector: 'input' })
    expect(sede).toHaveValue('Finca Norte')
    expect(sede).toBeDisabled()

    const save = screen.getByRole('button', { name: 'Guardar cambios' })
    expect(save).toBeDisabled()
    await user.type(screen.getByLabelText(/^Hectáreas/, { selector: 'input' }), '3,5')
    expect(save).toBeDisabled()
    await user.type(screen.getByLabelText(/^Variedad/, { selector: 'input' }), 'Criollo')
    expect(save).toBeDisabled()
    // The date comes from the app's own picker, not the browser's.
    await user.click(screen.getAllByText('DD/MM/AAAA')[0])
    const calendar = within(document.querySelector('[data-dp-drop]') as HTMLElement)
    await user.click(calendar.getByRole('button', { name: '1' }))
    // Both costs are required, and 0 is a value.
    expect(save).toBeDisabled()
    await user.type(screen.getByLabelText(/^Costo de siembra/, { selector: 'input' }), '0')
    expect(save).toBeDisabled()
    await user.type(screen.getByLabelText(/^Costo de ciclo/, { selector: 'input' }), '1500')
    expect(save).toBeEnabled()

    await user.click(save)
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        code: 'BEB-002',
        type: 'bebidas',
        name: 'Cacao',
        location: 'Lote 1',
        variety: 'Criollo',
        area_hectares: '3.5',
        planting_date: expect.stringMatching(/^\d{4}-\d{2}-01$/),
        planting_cost: '0',
        maintenance_cost: '1500',
        // The one active facility, shown locked like in Animales.
        facility: 'f-1',
        // A new crop starts as an open cycle.
        status: 'activo',
        close_reason: null,
        closed_at: null,
        loss_cause: '',
        close_note: '',
        partial_losses: [],
        note: '',
      }),
    )
    expect(await screen.findByText('Cultivo BEB-002 agregado')).toBeInTheDocument()
  })
})

describe('Cultivos bulk delete', () => {
  async function selectBoth(user: ReturnType<typeof userEvent.setup>) {
    const [, first, second] = screen.getAllByRole('checkbox')
    await user.click(first)
    await user.click(second)
  }

  it('offers the selection only to an admin', () => {
    mockRole('operator')
    renderPage()
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
  })

  it('deletes the selection and says how many went', async () => {
    const user = userEvent.setup()
    bulkRemove.mockResolvedValue({ deleted: ['c1', 'c2'], failed: [] })
    renderPage()
    await selectBoth(user)
    expect(screen.getByText('2 seleccionados')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Eliminar 2 cultivos' }))
    const heading = await screen.findByRole('heading', { name: 'Eliminar 2 cultivos' })
    const dialog = within(heading.closest('.bg-card') as HTMLElement)
    await user.click(dialog.getByRole('button', { name: 'Eliminar' }))
    await waitFor(() => expect(bulkRemove).toHaveBeenCalledWith(['c1', 'c2']))
    expect(await screen.findByText('2 cultivos eliminados')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Eliminar 2 cultivos' })).not.toBeInTheDocument()
  })

  it('on a partial failure reports both counts and keeps only the failed ones selected', async () => {
    const user = userEvent.setup()
    bulkRemove.mockResolvedValue({
      deleted: ['c1'],
      failed: [{ id: 'c2', error: new Error('No se pudo eliminar.') }],
    })
    renderPage()
    await selectBoth(user)
    await user.click(screen.getByRole('button', { name: 'Eliminar 2 cultivos' }))
    const heading = await screen.findByRole('heading', { name: 'Eliminar 2 cultivos' })
    await user.click(
      within(heading.closest('.bg-card') as HTMLElement).getByRole('button', { name: 'Eliminar' }),
    )
    expect(
      await screen.findByText('1 eliminados, 1 no se pudieron eliminar: No se pudo eliminar.'),
    ).toBeInTheDocument()
    expect(screen.getByText('1 seleccionado')).toBeInTheDocument()
  })
})

describe('Cultivos CSV import', async () => {
  const FILE =
    'ID,Nombre,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento,Estado,Ubicación\n' +
    'CER-001,Maíz,Cereales,Amarillo,4,2026-02-01,0,0,Activo,Lote 1\n' +
    'FRU-001,Plátano,Frutales,,1,2026-02-01,100,0,,Lote 1\n' +
    'BEB-009,Café,Cultivos para bebidas,,x,2026-02-01,0,0,,Lote 1'

  async function uploadFile(user: ReturnType<typeof userEvent.setup>, text: string) {
    await openImportExport(user)
    await user.click(screen.getByRole('button', { name: /Importar CSV/ }))
    const input = await screen.findByTestId('csv-file-input')
    await user.upload(input, new File([text], 'cultivos.csv', { type: 'text/csv' }))
  }

  it('explains the columns with required marks, and examples', async () => {
    const user = userEvent.setup()
    renderPage()
    await openImportExport(user)
    await user.click(screen.getByRole('button', { name: /Importar CSV/ }))
    expect(await screen.findByText('Importar cultivos desde CSV o Excel')).toBeInTheDocument()
    await user.click(screen.getByText('Ver especificaciones de columnas'))
    const specTable = screen
      .getByRole('columnheader', { name: 'Regla' })
      .closest('table') as HTMLElement
    // The spec table lists the columns in the order of the Cultivos table.
    const specCols = within(specTable)
      .getAllByRole('row')
      .slice(1)
      .map((r) => within(r).getAllByRole('cell')[0])
    // Required columns carry the red asterisk.
    const text = specCols.map((c) => c.textContent ?? '')
    expect(text.map((t) => t.split(/[*(]/)[0].trim())).toEqual([...CSV_HEADERS])
    expect(text.map((t) => t.includes('*'))).toEqual(
      CSV_HEADERS.map((h) => (CSV_REQUIRED_HEADERS as readonly string[]).includes(h)),
    )
    // Once in the table and once in the phone card.
    expect(screen.getAllByText('Rango: mayor que 0')).toHaveLength(2)
    expect(screen.queryByText('Ejemplo de archivo')).not.toBeInTheDocument()
  })

  it('syncs on open and downloads a template in table order that imports cleanly', async () => {
    const user = userEvent.setup()
    vi.mocked(syncAfterImport).mockClear()
    vi.mocked(triggerDownload).mockClear()
    renderPage()
    await openImportExport(user)
    await user.click(screen.getByRole('button', { name: /Importar CSV/ }))
    await screen.findByText('Importar cultivos desde CSV o Excel')
    expect(syncAfterImport).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: /Descargar plantilla/ }))
    expect(triggerDownload).toHaveBeenCalledTimes(1)
    const [filename, content] = vi.mocked(triggerDownload).mock.calls[0]
    expect(filename).toBe('plantilla-cultivos.csv')
    const lines = content.split('\n')
    expect(lines[0]).toBe(
      'Identificador único,Nombre del cultivo,Tipo de cultivo,Variedad,Fecha de siembra,Área sembrada,Costo de siembra,Costo de mantenimiento,Ubicación,Sede,Estado,Motivo de cierre,Fecha de cierre,Causa de pérdida,Nota de cierre,Área perdida,Fecha de creación,Notas del cultivo',
    )
    // The example rows carry the tenant's facility in the Sede column.
    expect(parseCsvText(content)[1][9]).toBe('Finca Norte')
  })

  it('previews every row, marks the bad ones and imports only the valid ones', async () => {
    const user = userEvent.setup()
    vi.mocked(importCrops).mockResolvedValue({
      status: 'SUCCESS',
      created: 1,
      message: '1 cultivos importados exitosamente',
      activity_logged: true,
    })
    renderPage()
    await uploadFile(user, FILE)

    expect(await screen.findByText('cultivos.csv')).toBeInTheDocument()
    expect(screen.getByText(/filas\s+listas/)).toBeInTheDocument()
    // CER-001 is valid; FRU-001 already exists in the list; BEB-009 has a bad area.
    const importBtn = screen.getByRole('button', { name: 'Importar 1 fila' })
    await user.click(screen.getByRole('checkbox', { name: /Solo errores \(2\)/ }))
    expect(screen.queryByText('CER-001')).not.toBeInTheDocument()
    expect(screen.getByText(/duplicado/)).toBeInTheDocument()

    await user.click(importBtn)
    await waitFor(() => expect(importCrops).toHaveBeenCalledTimes(1))
    expect(importCrops).toHaveBeenCalledWith([
      expect.objectContaining({
        code: 'CER-001',
        type: 'cereales',
        name: 'Maíz',
        location: 'Lote 1',
        area_hectares: '4.00',
        // No "Sede" cell: the only facility the tenant has.
        facility: 'f-1',
      }),
    ])
    // The list is reloaded on the spot and the activity is registered once.
    await waitFor(() => expect(refetch).toHaveBeenCalled())
    expect(await screen.findByText('1 cultivo importado')).toBeInTheDocument()
    expect(logCsvImport).toHaveBeenCalledWith('cultivos', expect.objectContaining({ created: 1 }))
    expect(screen.queryByText('Importar cultivos desde CSV o Excel')).not.toBeInTheDocument()
  })

  it('imports an .xlsx like a CSV: same row checks, same call', async () => {
    const user = userEvent.setup()
    vi.mocked(importCrops).mockResolvedValue({
      status: 'SUCCESS',
      created: 1,
      message: '1 cultivos importados exitosamente',
      activity_logged: true,
    })
    renderPage()
    await openImportExport(user)
    await user.click(screen.getByRole('button', { name: /Importar CSV/ }))
    const input = await screen.findByTestId('csv-file-input')
    expect(input).toHaveAttribute('accept', expect.stringContaining('.xlsx'))
    const xlsx = buildXlsx([
      [
        'Codigo',
        'Nombre',
        'Tipo',
        'Variedad',
        'Hectareas',
        'Fecha de siembra',
        'Costo de siembra',
        'Costo de mantenimiento',
        'Ubicación',
      ],
      ['CER-001', 'Maíz', 'Cereales', 'Amarillo', 4, { date: 45000 }, 0, 0, 'Lote 1'],
      ['BEB-009', 'Café', 'Bebidas', 'Castillo', 'abc', { date: 45000 }, 0, 0, 'Lote 1'],
    ])
    await user.upload(
      input,
      new File([xlsx as BlobPart], 'cultivos.xlsx', {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    )

    expect(
      await screen.findByText('cultivos.xlsx', {}, { timeout: XLSX_PARSE_TIMEOUT }),
    ).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Importar 1 fila' }))
    await waitFor(() => expect(importCrops).toHaveBeenCalledTimes(1))
    expect(importCrops).toHaveBeenCalledWith([
      expect.objectContaining({ code: 'CER-001', area_hectares: '4.00' }),
    ])
  })

  it('says why a .xls or a macro workbook is not accepted', async () => {
    const user = userEvent.setup()
    renderPage()
    await openImportExport(user)
    await user.click(screen.getByRole('button', { name: /Importar CSV/ }))
    const input = await screen.findByTestId('csv-file-input')
    const ole = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0])
    await user.upload(input, new File([ole as BlobPart], 'viejo.xlsx'))

    expect(
      await screen.findByText(/No se permite ese tipo de archivo \(\.xls,/),
    ).toBeInTheDocument()
    expect(importCrops).not.toHaveBeenCalled()
  })

  it('shows the per-row errors of the server with the line of the file', async () => {
    const user = userEvent.setup()
    vi.mocked(importCrops).mockResolvedValue({
      status: 'VALIDATION_FAILED',
      total_rows: 1,
      error_count: 1,
      error_rows: [1],
      errors: [{ row: 1, fields: { code: ["Campo 'Código': 'CER-001' ya existe"] } }],
      message: 'Archivo contiene errores en 1 filas.',
    })
    renderPage()
    await uploadFile(user, FILE)
    await user.click(await screen.findByRole('button', { name: 'Importar 1 fila' }))

    expect(await screen.findByText('El archivo contiene 1 error')).toBeInTheDocument()
    expect(screen.getByText("Campo 'Código': 'CER-001' ya existe")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Descargar errores/ })).toBeInTheDocument()
    expect(refetch).not.toHaveBeenCalled()
  })

  it('keeps the modal open and says why when the import itself fails', async () => {
    const user = userEvent.setup()
    vi.mocked(importCrops).mockRejectedValue(new Error('Sin conexión.'))
    renderPage()
    await uploadFile(user, FILE)
    await user.click(await screen.findByRole('button', { name: 'Importar 1 fila' }))
    expect(await screen.findByText('Sin conexión.')).toBeInTheDocument()
    expect(screen.getByText('Importar cultivos desde CSV o Excel')).toBeInTheDocument()
  })

  it('reports a file with missing columns without offering to import', async () => {
    const user = userEvent.setup()
    renderPage()
    await uploadFile(user, 'Codigo,Tipo\nA,maiz')
    expect(await screen.findByText("Falta columna 'Área sembrada'.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Importar \d/ })).not.toBeInTheDocument()
  })
})
