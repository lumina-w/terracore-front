import { describe, it, expect } from 'vitest'
import {
  buildImportSpecs,
  checkFacilityCell,
  checkIdCell,
  checkLocationCell,
  checkNotesCell,
  requiredSummary,
} from '@/components/shared/importCommon'

const facilities = [
  { id: 'f1', name: 'Finca El Rancho' },
  { id: 'f2', name: 'La Loma' },
]

describe('shared import columns', () => {
  it('puts the shared and the module columns in the given order', () => {
    const specs = buildImportSpecs(
      ['ID', 'Nombre', 'Ubicación', 'Sede', 'Notas'],
      [{ col: 'Nombre', required: true, type: 'text', desc: 'Nombre', ex: 'Lola' }],
      {
        id: { desc: 'ID', ex: 'BOV-001', prefixes: [['BOV', 'Bovino']] },
        location: { desc: 'Lugar', ex: 'Potrero 1', examples: 'Potrero 1' },
        facility: { names: ['Finca El Rancho'], desc: 'Sede' },
        notes: { desc: 'Notas', max: 500 },
      },
    )
    expect(specs.map((s) => [s.col, s.required])).toEqual([
      ['Identificador único', true],
      ['Nombre', true],
      ['Ubicación', true],
      ['Sede', true],
      ['Notas', false],
    ])
    expect(requiredSummary(specs)).toBe('Columnas requeridas: todas excepto Notas.')
  })

  it('checks a Sede cell the same way in every module', () => {
    expect(checkFacilityCell('la loma', facilities, 'la del animal')).toEqual({
      id: 'f2',
      label: 'La Loma',
    })
    expect(checkFacilityCell('', facilities, 'la del animal').error).toBe(
      'Columna Sede: vacía. Con más de una sede debes indicar la del animal',
    )
    expect(checkFacilityCell('', facilities.slice(0, 1), 'x')).toEqual({
      id: undefined,
      label: 'Sede activa',
    })
    expect(
      checkFacilityCell('Vieja', [{ id: 'f3', name: 'Vieja', is_active: false }], 'x').error,
    ).toContain('está desactivada')
    expect(checkFacilityCell('Otra', facilities, 'x').error).toContain(
      'Sedes registradas: Finca El Rancho, La Loma',
    )
  })

  it('checks ID, Ubicación and Notas', () => {
    const seen = new Set(['BOV-001'])
    expect(checkIdCell('BOV-002', { prefixes: ['BOV'], seen })).toBeNull()
    expect(checkIdCell('BOV-001', { prefixes: ['BOV'], seen })).toContain('duplicado')
    expect(checkIdCell('BOV-1', { prefixes: ['BOV'], seen })).toContain('formato inválido')
    expect(
      checkIdCell('POR-002', {
        prefixes: ['BOV', 'POR'],
        expected: 'BOV',
        expectedFrom: ['tipo', 'Bovino'],
        seen,
      }),
    ).toContain('no corresponde al tipo "Bovino"')
    expect(checkIdCell('', { prefixes: ['BOV'], seen, blankGenerates: true })).toBeNull()
    expect(checkLocationCell('')).toContain('vacío')
    expect(checkLocationCell('x'.repeat(101), 100)).toContain('máximo 100')
    expect(checkNotesCell('x'.repeat(501), 500)).toContain('máximo 500')
    expect(checkNotesCell('ok', 500)).toBeNull()
  })
})

describe('the Regla of a column', () => {
  it('reads Formato exacto, then the options, then Reglas, and the context in a card', async () => {
    const { render, screen, within } = await import('@testing-library/react')
    const { ImportSpecTable } = await import('@/components/shared/ImportSpecTable')
    const { optionsRule } = await import('@/components/shared/importCommon')
    const { container } = render(
      <ImportSpecTable
        specs={[
          {
            col: 'Tipo',
            required: true,
            type: 'option',
            desc: 'Categoría',
            ex: 'Bovino',
            rule: optionsRule(['Bovino', 'Porcino'], ['Se acepta sin tilde']),
            context: ['Decide el prefijo del ID'],
          },
        ]}
      />,
    )
    const row = container.querySelector('tbody tr') as HTMLElement
    const [, , desc, rule] = row.querySelectorAll('td')
    expect(rule.textContent).toMatch(
      /^Formato exacto: Una opción de la listaBovinoPorcinoAnotaciones:Se acepta sin tilde$/,
    )
    expect(within(desc as HTMLElement).getByText('Decide el prefijo del ID')).toBeInTheDocument()
    expect(screen.getAllByText('Bovino').length).toBeGreaterThan(0)
  })
})

describe('the rows of the spec table', () => {
  it('center every cell vertically, so a long rule does not leave the rest at the top', async () => {
    const { render } = await import('@testing-library/react')
    const { ImportSpecTable } = await import('@/components/shared/ImportSpecTable')
    const { container } = render(
      <ImportSpecTable
        specs={[{ col: 'Nombre', required: true, type: 'text', desc: 'Nombre', ex: 'Lola' }]}
      />,
    )
    expect(container.querySelector('tbody tr')).toHaveClass('[&>td]:align-middle')
    // Visible lines between rows and columns, and every other row shaded.
    expect(container.querySelector('tbody tr')).toHaveClass(
      'border-b',
      'border-border',
      'even:bg-muted/40',
      '[&>td:not(:last-child)]:border-r',
    )
    expect(container.querySelector('tbody td.align-top')).toBeNull()
  })
})

describe('the Ejemplo cell', () => {
  it('shows why the example leaves a column blank instead of an empty cell', async () => {
    const { render, screen } = await import('@testing-library/react')
    const { ImportSpecTable } = await import('@/components/shared/ImportSpecTable')
    render(
      <ImportSpecTable
        specs={[
          {
            col: 'Causa de pérdida',
            required: false,
            type: 'option',
            desc: 'Causa',
            ex: '',
            exEmpty: 'Vacía: solo con Pérdida total',
          },
        ]}
      />,
    )
    expect(screen.getAllByText('Vacía: solo con Pérdida total').length).toBeGreaterThan(0)
  })
})
