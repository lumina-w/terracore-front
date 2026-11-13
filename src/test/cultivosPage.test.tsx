import { buildXlsx } from './xlsxFixture'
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
  useTrialGuard: () => ({ isBlocked: false, isReadOnly: false, needsCard: false, status: null }),
}))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({
    facilityId: null,
    activeFacility: null,
    facilities: [{ id: 'f-1', name: 'Finca Norte', is_active: true }],
    loading: false,
  }),
}))
vi.mock('@/services/csvActivity', () => ({ logCsvActivity: vi.fn(), logCsvImport: vi.fn() }))
vi.mock('@/services/exportRequest', () => ({
  checkExportApproval: vi.fn(),
  consumeExportApproval: vi.fn(),
}))
vi.mock('@/hooks/useCultivos', () => ({ useCultivos: vi.fn() }))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
const taken = vi.hoisted(() => ({ codes: ['PLA-001', 'CAC-001'] as string[] }))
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
import { syncAfterImport } from '@/lib/afterImport'
import { triggerDownload } from '@/lib/csv'
import { CSV_HEADERS, CSV_REQUIRED_HEADERS } from '@/features/cultivos/cultivosCsv'

function crop(over: Partial<Crop> = {}): Crop {
  return {
    id: 'c1',
    code: 'PLA-001',
    type: 'platano',
    variety: 'Hartón',
    area_hectares: '2.50',
    planting_date: '2026-01-15',
    status: 'activo',
    facility: null,
    note: '',
    ...over,
  }
}

const CROPS = [
  crop(),
  crop({
    id: 'c2',
    code: 'CAC-001',
    type: 'cacao',
    variety: 'CCN-51',
    area_hectares: '10',
    status: 'perdido',
    facility: 'f-1',
    note: 'Plaga',
  }),
]

const create = vi.fn()
const update = vi.fn()
const remove = vi.fn()
const bulkRemove = vi.fn()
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

beforeEach(() => {
  for (const fn of [create, update, remove, bulkRemove, refetch]) fn.mockReset()
  vi.mocked(importCrops).mockReset()
  vi.mocked(logCsvImport).mockReset()
  vi.mocked(useCultivos).mockReturnValue({
    crops: CROPS,
    loading: false,
    error: null,
    refetch,
    create,
    update,
    remove,
    bulkRemove,
  })
  mockRole('admin')
})

describe('Cultivos layout matches Animales', () => {
  it('shows the title, subtitle and the Importar / Exportar / Nuevo buttons of the other modules', () => {
    renderPage()
    expect(screen.getByRole('heading', { name: 'Cultivos' })).toBeInTheDocument()
    expect(
      screen.getByText('Lotes sembrados, área, variedad y estado de cada cultivo.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Importar CSV/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Exportar CSV/ })).toBeEnabled()
    // One button, in the header next to Importar on every width (no mobile FAB).
    const nuevo = screen.getAllByRole('button', { name: 'Nuevo cultivo' })
    expect(nuevo).toHaveLength(1)
    expect(nuevo[0]).not.toHaveClass('max-md:hidden')
  })

  it('disables Exportar instead of hiding it when there is nothing to export', () => {
    vi.mocked(useCultivos).mockReturnValue({
      crops: [],
      loading: false,
      error: null,
      refetch,
      create,
      update,
      remove,
      bulkRemove,
    })
    renderPage()
    expect(screen.getByRole('button', { name: /Exportar CSV/ })).toBeDisabled()
    expect(screen.getByText('Sin cultivos registrados')).toBeInTheDocument()
    // The empty table offers no second create button: it lives in the header only.
    expect(screen.getAllByRole('button', { name: 'Nuevo cultivo' })).toHaveLength(1)
  })

  it('shows the summary cards with the totals and a collapsible toggle', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(screen.getByText('Total de cultivos')).toBeInTheDocument()
    expect(screen.getByText('Estado de los cultivos')).toBeInTheDocument()
    expect(screen.getByText('Área sembrada')).toBeInTheDocument()
    expect(screen.getAllByText('12,5').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Colapsar resumen' }))
    expect(screen.getByRole('button', { name: 'Ver resumen' })).toBeInTheDocument()
  })

  it('counts the crops of each state in the chips and filters by them', async () => {
    const user = userEvent.setup()
    renderPage()
    const todos = screen.getByRole('button', { name: /^Todos\s*2$/ })
    expect(todos).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /^Perdido\s*1$/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Perdido\s*1$/ }))
    const table = screen.getByRole('table')
    expect(within(table).getByText('CAC-001')).toBeInTheDocument()
    expect(within(table).queryByText('PLA-001')).not.toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'Limpiar filtros' })[0])
    expect(within(table).getByText('PLA-001')).toBeInTheDocument()
  })

  it('searches and explains an empty result with a way out', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.type(screen.getByPlaceholderText('Buscar ID, variedad o tipo…'), 'zzz')
    expect(screen.getByText('Sin resultados')).toBeInTheDocument()
    // One Limpiar filtros only, next to Importar and Nuevo cultivo in the header.
    expect(screen.getAllByRole('button', { name: 'Limpiar filtros' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Nuevo cultivo' })).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(within(screen.getByRole('table')).getByText('PLA-001')).toBeInTheDocument()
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
    expect(screen.queryByRole('button', { name: 'Nuevo cultivo' })).not.toBeInTheDocument()
    expect(screen.queryAllByRole('button', { name: /Editar PLA-001/ })).toHaveLength(0)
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

  it('asks for confirmation before deleting and tells which crop went', async () => {
    const user = userEvent.setup()
    remove.mockResolvedValue(undefined)
    renderPage()
    await user.click(screen.getAllByRole('button', { name: 'Eliminar CAC-001' })[0])
    const heading = await screen.findByRole('heading', { name: 'Eliminar cultivo' })
    const dialog = within(heading.closest('.bg-card') as HTMLElement)
    expect(dialog.getByText(/¿Seguro que quieres eliminar/)).toBeInTheDocument()
    await user.click(dialog.getByRole('button', { name: 'Eliminar' }))
    await waitFor(() => expect(remove).toHaveBeenCalledWith('c2'))
    expect(await screen.findByText('CAC-001 eliminado')).toBeInTheDocument()
  })

  it('edits a crop through the shared form and keeps Guardar off until something changed', async () => {
    const user = userEvent.setup()
    update.mockResolvedValue(undefined)
    renderPage()
    await user.click(screen.getAllByRole('button', { name: 'Editar PLA-001' })[0])
    expect(await screen.findByRole('heading', { name: 'Editar PLA-001' })).toBeInTheDocument()
    const save = screen.getByRole('button', { name: 'Guardar cambios' })
    expect(save).toBeDisabled()
    await user.clear(screen.getByLabelText(/^Variedad/, { selector: 'input' }))
    await user.type(screen.getByLabelText(/^Variedad/, { selector: 'input' }), 'Dominico')
    expect(save).toBeEnabled()
    await user.click(save)
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        'c1',
        expect.objectContaining({ code: 'PLA-001', variety: 'Dominico', area_hectares: '2.50' }),
      ),
    )
    expect(await screen.findByText('PLA-001 actualizado')).toBeInTheDocument()
  })

  it('shows the error of the server in a toast and leaves the form open', async () => {
    const user = userEvent.setup()
    update.mockRejectedValue(new Error('Ya existe un cultivo con ese código.'))
    renderPage()
    await user.click(screen.getAllByRole('button', { name: 'Editar PLA-001' })[0])
    await user.type(await screen.findByLabelText(/^Variedad/, { selector: 'input' }), 'x')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Ya existe un cultivo con ese código.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Editar PLA-001' })).toBeInTheDocument()
  })
})

describe('Cultivos new crop form', () => {
  it('suggests past a code the list does not show (other facility, deleted, filtered out)', async () => {
    const user = userEvent.setup()
    taken.codes = ['PLA-001', 'PLA-007', 'CAC-003']
    try {
      renderPage()
      await user.click(screen.getAllByRole('button', { name: 'Nuevo cultivo' })[0])
      const code = await screen.findByLabelText(/^ID/, { selector: 'input' })
      expect(code).toHaveValue('PLA-008')
    } finally {
      taken.codes = ['PLA-001', 'CAC-001']
    }
  })

  it('lays the form in two columns, widening only the last field of an odd count', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getAllByRole('button', { name: 'Nuevo cultivo' })[0])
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
    await user.click(screen.getAllByRole('button', { name: 'Nuevo cultivo' })[0])
    expect(await screen.findByRole('heading', { name: 'Nuevo cultivo' })).toBeInTheDocument()

    const code = screen.getByLabelText(/^ID/, { selector: 'input' })
    expect(code).toHaveValue('PLA-002')
    expect(code).toHaveAttribute('readonly')
    // Changing the type (a dropdown, like Animales) regenerates the code from its prefix.
    await user.click(document.getElementById('crop-type')!)
    const typeMenu = within(document.querySelector('[data-cs-drop]') as HTMLElement)
    await user.click(typeMenu.getByRole('button', { name: 'Cacao' }))
    expect(code).toHaveValue('CAC-002')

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
    await user.click(screen.getByText('DD/MM/AAAA'))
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
        code: 'CAC-002',
        type: 'cacao',
        variety: 'Criollo',
        area_hectares: '3.5',
        planting_date: expect.stringMatching(/^\d{4}-\d{2}-01$/),
        planting_cost: '0',
        maintenance_cost: '1500',
        status: 'activo',
        // The one active facility, shown locked like in Animales.
        facility: 'f-1',
        note: '',
      }),
    )
    expect(await screen.findByText('CAC-002 agregado')).toBeInTheDocument()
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

describe('Cultivos CSV import', () => {
  const FILE =
    'Codigo,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento,Estado\n' +
    'MAI-001,Maíz,Amarillo,4,2026-02-01,0,0,Activo\n' +
    'PLA-001,platano,,1,2026-02-01,100,0,\n' +
    'CAF-001,café,,x,2026-02-01,0,0,'

  async function uploadFile(user: ReturnType<typeof userEvent.setup>, text: string) {
    await user.click(screen.getByRole('button', { name: /Importar CSV/ }))
    const input = await screen.findByTestId('csv-file-input')
    await user.upload(input, new File([text], 'cultivos.csv', { type: 'text/csv' }))
  }

  it('explains the columns with required marks, and examples', async () => {
    const user = userEvent.setup()
    renderPage()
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
    expect(screen.getAllByText(/Número mayor a 0/)).toHaveLength(2)
    expect(screen.queryByText('Ejemplo de archivo')).not.toBeInTheDocument()
  })

  it('syncs on open and downloads a template in table order that imports cleanly', async () => {
    const user = userEvent.setup()
    vi.mocked(syncAfterImport).mockClear()
    vi.mocked(triggerDownload).mockClear()
    renderPage()
    await user.click(screen.getByRole('button', { name: /Importar CSV/ }))
    await screen.findByText('Importar cultivos desde CSV o Excel')
    expect(syncAfterImport).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: /Descargar plantilla/ }))
    expect(triggerDownload).toHaveBeenCalledTimes(1)
    const [filename, content] = vi.mocked(triggerDownload).mock.calls[0]
    expect(filename).toBe('plantilla-cultivos.csv')
    const lines = content.split('\n')
    expect(lines[0]).toBe(
      'ID,Tipo,Variedad,Siembra,Hectareas,Estado,Sede,Notas,CostoSiembra,CostoMantenimiento',
    )
    // The example rows carry the tenant's facility in the Sede column.
    expect(lines[1].split(',')[6]).toBe('Finca Norte')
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
    // MAI-001 is valid; PLA-001 already exists in the list; CAF-001 has a bad area.
    const importBtn = screen.getByRole('button', { name: 'Importar 1 fila' })
    await user.click(screen.getByRole('checkbox', { name: /Solo errores \(2\)/ }))
    expect(screen.queryByText('MAI-001')).not.toBeInTheDocument()
    expect(screen.getByText(/duplicado/)).toBeInTheDocument()

    await user.click(importBtn)
    await waitFor(() => expect(importCrops).toHaveBeenCalledTimes(1))
    expect(importCrops).toHaveBeenCalledWith([
      expect.objectContaining({
        code: 'MAI-001',
        type: 'maiz',
        area_hectares: '4',
        status: 'activo',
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
    await user.click(screen.getByRole('button', { name: /Importar CSV/ }))
    const input = await screen.findByTestId('csv-file-input')
    expect(input).toHaveAttribute('accept', expect.stringContaining('.xlsx'))
    const xlsx = buildXlsx([
      ['Codigo', 'Tipo', 'Variedad', 'Hectareas', 'Siembra', 'CostoSiembra', 'CostoMantenimiento'],
      ['MAI-001', 'Maíz', 'Amarillo', 4, { date: 45000 }, 0, 0],
      ['CAF-001', 'Café', 'Castillo', 'abc', { date: 45000 }, 0, 0],
    ])
    await user.upload(
      input,
      new File([xlsx as BlobPart], 'cultivos.xlsx', {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    )

    expect(await screen.findByText('cultivos.xlsx')).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Importar 1 fila' }))
    await waitFor(() => expect(importCrops).toHaveBeenCalledTimes(1))
    expect(importCrops).toHaveBeenCalledWith([
      expect.objectContaining({ code: 'MAI-001', area_hectares: '4' }),
    ])
  })

  it('says why a .xls or a macro workbook is not accepted', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: /Importar CSV/ }))
    const input = await screen.findByTestId('csv-file-input')
    const ole = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0])
    await user.upload(input, new File([ole as BlobPart], 'viejo.xlsx'))

    expect(await screen.findByText(/El formato \.xls .* no se admite/)).toBeInTheDocument()
    expect(importCrops).not.toHaveBeenCalled()
  })

  it('shows the per-row errors of the server with the line of the file', async () => {
    const user = userEvent.setup()
    vi.mocked(importCrops).mockResolvedValue({
      status: 'VALIDATION_FAILED',
      total_rows: 1,
      error_count: 1,
      error_rows: [1],
      errors: [{ row: 1, fields: { code: ["Campo 'Código': 'MAI-001' ya existe"] } }],
      message: 'Archivo contiene errores en 1 filas.',
    })
    renderPage()
    await uploadFile(user, FILE)
    await user.click(await screen.findByRole('button', { name: 'Importar 1 fila' }))

    expect(await screen.findByText('El archivo contiene 1 error')).toBeInTheDocument()
    expect(screen.getByText("Campo 'Código': 'MAI-001' ya existe")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Descargar errores en CSV/ })).toBeInTheDocument()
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
    expect(await screen.findByText("Falta columna 'Hectareas'.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Importar \d/ })).not.toBeInTheDocument()
  })
})
