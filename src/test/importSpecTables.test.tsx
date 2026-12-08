import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

// Every import modal shows the same spec table: Columna (red asterisk when
// required, its key sits under the modal title), Tipo (the data type),
// Descripción, Regla and Ejemplo. The
// required set of each module is the list its parser/validator uses, so the
// table cannot drift from it. Everything is required except Notas (and the
// columns that are optional by contract, listed per module).
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { ImportSpecTable } from '@/components/shared/ImportSpecTable'
import type { ImportColumnSpec } from '@/components/shared/importSpec'
import { ANIMAL_OPTIONAL_COLS, animalImportSpecs } from '@/features/animales/importSpecs'
import { INSUMO_OPTIONAL_COLS, insumoImportSpecs } from '@/features/insumos/importSpecs'
import { TOOL_OPTIONAL_COLS, toolImportSpecs } from '@/features/herramientas/importSpecs'
import { VAC_OPTIONAL_COLS, vacImportSpecs } from '@/features/salud-animal/importSpecs'
import { prodImportSpecs } from '@/features/produccion/importSpecs'
import { isRequiredImportColumn } from '@/features/produccion/produccionCsv'
import {
  CROP_OPTIONAL_COLS,
  CSV_REQUIRED_HEADERS,
  parseCropsCsv,
} from '@/features/cultivos/cultivosCsv'
import { CROP_CSV_SPECS } from '@/features/cultivos/importSpecs'

const VAC_SPECS = vacImportSpecs(['Aftosa'])

const MODULES: Record<string, { specs: readonly ImportColumnSpec[]; optional: string[] }> = {
  Animales: {
    specs: animalImportSpecs(['Bovino'], ['Saludable'], { Bovino: ['Holstein'] }),
    optional: ANIMAL_OPTIONAL_COLS,
  },
  Cultivos: { specs: CROP_CSV_SPECS, optional: CROP_OPTIONAL_COLS },
  Insumos: {
    specs: insumoImportSpecs(['Forraje'], ['Bodega Principal']),
    optional: INSUMO_OPTIONAL_COLS,
  },
  Herramientas: { specs: toolImportSpecs(['Bueno']), optional: TOOL_OPTIONAL_COLS },
  Producción: {
    specs: prodImportSpecs(['Leche'], [['', 'Leche', '', 'L', 'Sal 1 kg']]),
    // ID, Fecha de creación and the costs are system-assigned; Rama follows from the
    // Tipo; Animales and Cultivo depend on the branch of the row, so the parser
    // checks them per row and the file may leave the column out.
    optional: [
      'Fecha de creación',
      'Identificador único',
      'Rama productiva',
      'Costo total',
      'Costo por unidad',
      'Animales',
      'Cultivo',
      'Área producida',
      'Cantidad disponible',
      'Estado de producción',
      'Fecha de anulación',
      'Motivo de anulación',
      'Insumos consumidos',
      'Responsable',
      'Notas del lote',
    ],
  },
  'Salud Animal': { specs: VAC_SPECS, optional: VAC_OPTIONAL_COLS },
}

describe.each(Object.entries(MODULES))('%s import spec table', (_name, { specs, optional }) => {
  it('has the Tipo column and the red asterisk on every required column, never on Notas', async () => {
    render(<ImportSpecTable specs={specs} />)
    await userEvent.click(screen.getByText('Ver especificaciones de columnas'))
    expect(screen.getByRole('columnheader', { name: 'Tipo' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Columna' })).not.toHaveTextContent('*')
    expect(screen.getByRole('columnheader', { name: 'Descripción' })).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Columna',
      'Tipo',
      'Descripción',
      'Regla',
      'Ejemplo',
    ])

    for (const spec of specs) {
      const cell = screen.getAllByText(spec.col, { selector: 'td' })[0]
      const marked = within(cell).queryByText('(obligatoria)') !== null
      const markedOptional = within(cell).queryByText('(opcional)') !== null
      expect(marked, spec.col).toBe(spec.required)
      expect(markedOptional, spec.col).toBe(!spec.required)
      expect(spec.required, spec.col).toBe(!optional.includes(spec.col))
    }
    const notes = specs.find((s) => /^Notas?\b/.test(s.col))
    if (notes) expect(notes.required).toBe(false)
  })

  it('shows the data type of each column in plain Spanish', async () => {
    render(<ImportSpecTable specs={specs} />)
    const types = new Set(['Texto', 'Número', 'Fecha', 'Sí/No', 'Opción', 'Identificador único'])
    for (const spec of specs) {
      const row = screen.getAllByText(spec.col, { selector: 'td' })[0].closest('tr') as HTMLElement
      const label = within(row).getAllByRole('cell')[1].textContent ?? ''
      expect(types.has(label), `${spec.col}: ${label}`).toBe(true)
    }
  })
})

describe('the required set comes from the parser', () => {
  it('Cultivos: a blank required column is a row error, a blank optional one is not', () => {
    const header =
      'Identificador único,Nombre del cultivo,Tipo de cultivo,Variedad,Fecha de siembra,Área sembrada,Costo de siembra,Costo de mantenimiento,Estado,Ubicación,Sede,Notas del cultivo'
    const good = [
      'FRU-001',
      'Plátano',
      'Frutales',
      'Hartón',
      '2026-01-15',
      '2',
      '0',
      '0',
      'Activo',
      'Lote 3',
      'Norte',
      '',
    ]
    const twoFacilities = [
      { id: 'f1', name: 'Norte' },
      { id: 'f2', name: 'Sur' },
    ]
    expect(CROP_CSV_SPECS.filter((s) => s.required).map((s) => s.col)).toEqual([
      ...CSV_REQUIRED_HEADERS,
    ])
    for (const [i, col] of header.split(',').entries()) {
      const cells = [...good]
      cells[i] = ''
      const row = parseCropsCsv(`${header}\n${cells.join(',')}`, {
        facilities: twoFacilities,
      }).rows[0]
      const required = (CSV_REQUIRED_HEADERS as readonly string[]).includes(col)
      // Estado empty means Activo, so it never fails
      expect(row.ok, col).toBe(!required)
    }
  })

  it('Producción: the table reads the parser’s required columns', () => {
    const specs = prodImportSpecs(['Leche'], [['', 'Leche', '', 'L', 'Sal 1 kg']])
    // Sede is the shared column, required in every module's table: a blank cell is
    // refused once there are several facilities, though the file may omit the column.
    for (const s of specs.filter((x) => x.col !== 'Sede'))
      expect(s.required, s.col).toBe(isRequiredImportColumn(s.col))
    expect(specs.filter((s) => s.required).map((s) => s.col)).toEqual([
      'Nombre del lote',
      'Tipo de producto',
      'Nombre del producto',
      'Fecha de producción',
      'Ubicación',
      'Sede',
      'Cantidad producida',
      'Unidad',
      'Costo extra',
      'Precio de venta',
      'Horas de trabajo',
    ])
  })

  it('Salud Animal lists every column; Animal, Tipo de evento, Aplicada, Veterinario, Horas trabajadas and Costo always required', () => {
    expect(VAC_SPECS.map((s) => s.col)).toEqual([
      'Animal (nombre e identificador)',
      'Tipo de evento',
      'Vacuna o medicamento',
      'Fecha de aplicación',
      'Sede',
      'Ubicación',
      'Fecha de la próxima dosis',
      'Dosis aplicada',
      'Unidad',
      'Resultado del tratamiento',
      'Próxima dosis aplicada',
      'Veterinario',
      'Horas de trabajo',
      'Costo',
      'Fecha de creación',
      'Código',
      'Hora de la próxima dosis',
      'Aplicada por',
      'Insumo usado',
      'Cantidad descontada',
      'Insumo de dosis',
      'Costo total',
      'Fecha próxima aplicada',
      'Registro próxima dosis',
      'Cantidad usada dosis',
      'Cantidad dosis',
      'Unidad insumo dosis',
      'Costo por unidad de la dosis',
      'Movimiento dosis',
      'Costo producto',
      'Estado anterior',
      'Próxima vencida',
      'Próxima por vencer',
      'Lote del medicamento',
      'Hallazgos',
      'Estado nuevo',
      'Notas del evento',
    ])
    // The rest depend on the event type (a review has no dose): the parser checks them.
    const required = VAC_SPECS.filter((s) => s.required).map((s) => s.col)
    expect(required).toEqual([
      'Animal (nombre e identificador)',
      'Tipo de evento',
      'Fecha de aplicación',
      'Veterinario',
      'Horas de trabajo',
      'Costo',
    ])
    expect(required).not.toContain('Próxima dosis aplicada')
    expect(required).not.toContain('Notas del evento')
    expect(VAC_SPECS.find((s) => s.col === 'Próxima dosis aplicada')?.type).toBe('bool')
  })
})

describe('import spec on a phone', () => {
  it('has one collapsible card per column with its type, rule and example', () => {
    const specs = animalImportSpecs(['Bovino'], ['Saludable'], { Bovino: ['Holstein'] })
    const { container } = render(<ImportSpecTable specs={specs} />)
    const cards = container.querySelectorAll('ul.md\\:hidden > li')
    expect(cards).toHaveLength(specs.length)
    const id = cards[0] as HTMLElement
    const toggle = id.querySelector('button') as HTMLElement
    expect(toggle).toHaveTextContent('Identificador único')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle.nextElementSibling).toHaveClass(
      'grid-rows-[1fr]',
      'transition-[grid-template-rows,opacity]',
    )
    expect(id).toHaveTextContent('Regla')
    expect(id).toHaveTextContent('AVI-001')
    expect(container.querySelector('table')?.parentElement).toHaveClass('max-md:hidden')
  })
})

// Every module is on the shared base.
describe.each(Object.keys(MODULES))('%s examples', (name) => {
  it('never leave an Ejemplo cell blank: a value, or why the example has none', () => {
    for (const spec of MODULES[name].specs) {
      expect(spec.ex.trim() || spec.exEmpty, spec.col).toBeTruthy()
    }
  })

  it('give one value per column, never two joined by " / "', () => {
    for (const spec of MODULES[name].specs) expect(spec.ex, spec.col).not.toContain(' / ')
  })
})
