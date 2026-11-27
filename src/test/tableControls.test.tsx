import { describe, it, expect } from 'vitest'
import { act, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { col, plainCol, useTableControls } from '@/components/shared/useTableControls'
import {
  ActionsCell,
  ColumnCells,
  ColumnHeads,
  DataHead,
  DataRow,
  DataTable,
  MoneyCell,
  NameCell,
  QtyCell,
  TD,
  twoLineMinWidth,
} from '@/components/shared/DataTable'

type Row = { name: string; qty: number | null; kind: string; day: string }

const ROWS: Row[] = [
  { name: 'Ñame', qty: 5, kind: 'B', day: '2026-03-01' },
  { name: 'arroz', qty: null, kind: 'A', day: '2026-01-15T10:00:00Z' },
  { name: 'Café', qty: 12, kind: 'A', day: '2026-02-10' },
]

const COLUMNS = [
  col<Row>({ key: 'name', label: 'Nombre', filter: 'text', value: (r) => r.name }),
  col<Row>({ key: 'qty', label: 'Cantidad', filter: 'number', value: (r) => r.qty }),
  col<Row>({ key: 'kind', label: 'Tipo', filter: 'list', value: (r) => r.kind }),
  col<Row>({ key: 'day', label: 'Fecha', filter: 'date', value: (r) => r.day }),
  plainCol<Row>('notes', 'Notas'),
  plainCol<Row>('actions', 'Acciones', 'right'),
]

const names = (rows: Row[]) => rows.map((r) => r.name)

describe('useTableControls', () => {
  it('sorts text without accents or case and keeps empty cells last both ways', () => {
    const { result } = renderHook(() => useTableControls(ROWS, COLUMNS))
    act(() => result.current.onSort('name'))
    expect(names(result.current.rows)).toEqual(['arroz', 'Café', 'Ñame'])
    act(() => result.current.onSort('qty'))
    expect(names(result.current.rows)).toEqual(['Ñame', 'Café', 'arroz'])
    act(() => result.current.onSort('qty'))
    expect(names(result.current.rows)).toEqual(['Café', 'Ñame', 'arroz'])
    act(() => result.current.clearSort())
    expect(names(result.current.rows)).toEqual(names(ROWS))
  })

  it('filters each column by its kind', () => {
    const { result } = renderHook(() => useTableControls(ROWS, COLUMNS))
    act(() => result.current.setFilter('name', 'cafe'))
    expect(names(result.current.rows)).toEqual(['Café'])
    act(() => result.current.reset())
    act(() => result.current.setFilter('qty', { min: '6', max: '' }))
    expect(names(result.current.rows)).toEqual(['Café'])
    act(() => result.current.setFilters({ kind: ['A'] }))
    expect(names(result.current.rows)).toEqual(['arroz', 'Café'])
    act(() => result.current.setFilters({ day: { min: '2026-01-15', max: '2026-02-10' } }))
    expect(names(result.current.rows)).toEqual(['arroz', 'Café'])
    expect(result.current.hasFilter).toBe(true)
  })

  it('offers the distinct values of the rows as multi options', () => {
    const { result } = renderHook(() => useTableControls(ROWS, COLUMNS))
    expect(result.current.options.kind).toEqual(['A', 'B'])
  })
})

describe('ColumnHeads', () => {
  function Table() {
    const controls = useTableControls(ROWS, COLUMNS)
    return (
      <DataTable>
        <DataHead>
          <ColumnHeads columns={COLUMNS} controls={controls} skip={['actions']} />
        </DataHead>
      </DataTable>
    )
  }

  it('gives every column a sort and a filter except Notas and Acciones', async () => {
    render(<Table />)
    for (const label of ['Nombre', 'Cantidad', 'Tipo', 'Fecha']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${label}`) })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: `Filtrar ${label}` })).toBeInTheDocument()
    }
    expect(screen.getByText('Notas')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Filtrar Notas' })).toBeNull()
    expect(screen.queryByText('Acciones')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Filtrar Tipo' }))
    expect(screen.getByText('A')).toBeInTheDocument()
  })

  it('can keep sorting while hiding filter triggers until filters are shown', () => {
    function TableWithHiddenFilters() {
      const controls = useTableControls(ROWS, COLUMNS)
      return (
        <DataTable>
          <DataHead>
            <ColumnHeads columns={COLUMNS} controls={controls} filtersVisible={false} />
          </DataHead>
        </DataTable>
      )
    }

    render(<TableWithHiddenFilters />)

    expect(screen.getByRole('button', { name: /^Nombre/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Filtrar Nombre' })).not.toBeInTheDocument()
  })
})

describe('ColumnCells', () => {
  it('renders cells in the exact order of columns and respects skip', () => {
    function Table() {
      const controls = useTableControls(ROWS, COLUMNS)
      return (
        <DataTable>
          <DataHead>
            <ColumnHeads columns={COLUMNS} controls={controls} skip={['actions', 'day']} />
          </DataHead>
          <tbody>
            <tr>
              <ColumnCells
                columns={COLUMNS}
                skip={['actions', 'day']}
                cells={{
                  actions: <td>act</td>,
                  notes: <td>nota-1</td>,
                  kind: <td>A</td>,
                  qty: <td>12</td>,
                  name: <td>Café</td>,
                  day: <td>2026-02-10</td>,
                }}
              />
            </tr>
          </tbody>
        </DataTable>
      )
    }

    const { container } = render(<Table />)
    const headers = [...container.querySelectorAll('thead th')].map((th) => th.textContent?.trim())
    const cells = [...container.querySelectorAll('tbody td')].map((td) => td.textContent?.trim())
    expect(cells).toHaveLength(headers.length)
    expect(cells).toEqual(['Café', '12', 'A', 'nota-1'])
  })

  it('left-aligns every header and body cell regardless of column type or align prop', () => {
    function Table() {
      const controls = useTableControls(ROWS, COLUMNS)
      return (
        <DataTable>
          <DataHead>
            <ColumnHeads columns={COLUMNS} controls={controls} />
          </DataHead>
          <tbody>
            <tr>
              <ColumnCells
                columns={COLUMNS}
                cells={{
                  name: <td>Café</td>,
                  qty: <QtyCell value={12} unit="kg" />,
                  kind: <td>A</td>,
                  day: <MoneyCell value="$10.000" />,
                  notes: <td>nota</td>,
                  actions: <ActionsCell>editar</ActionsCell>,
                }}
              />
            </tr>
          </tbody>
        </DataTable>
      )
    }

    const { container } = render(<Table />)
    for (const th of container.querySelectorAll('thead th')) {
      expect(th.className).toContain('text-left')
      expect(th.className).not.toContain('text-right')
      expect(th.className).not.toContain('text-center')
    }
    for (const td of container.querySelectorAll('tbody td')) {
      expect(td.className).not.toContain('text-right')
      expect(td.className).not.toContain('text-center')
    }
  })

  it('adapts column min-width to fit content in at most 2 lines without truncating or ellipsis', () => {
    expect(twoLineMinWidth('Bovino')).toBeUndefined()
    expect(twoLineMinWidth('Potrero 1')).toBeUndefined()
    expect(twoLineMinWidth('Paso Fino Colombiano')).toBe('11ch')
    expect(twoLineMinWidth('Ana de la Cruz')).toBe('8ch')

    const longText = 'Leche, Carne, Reproducción, Doble propósito'
    const { container } = render(
      <DataTable>
        <tbody>
          <DataRow>
            <NameCell name="Vaca Lechera Holstein #14" />
            <td className={TD}>{longText}</td>
            <QtyCell value={445} unit="kg" />
          </DataRow>
        </tbody>
      </DataTable>,
    )
    const [nameTd, textTd, qtyTd] = [...container.querySelectorAll('tbody td')]
    expect(nameTd.querySelector('.line-clamp-2')).toBeNull()
    expect(textTd.querySelector('.line-clamp-2')).toBeNull()
    // Plain text and names break at most once, each line kept whole.
    for (const td of [nameTd, textTd]) {
      const lines = td.querySelector('span.whitespace-nowrap') as HTMLElement | null
      expect(lines).not.toBeNull()
      expect(lines!.querySelectorAll('br').length).toBeLessThanOrEqual(1)
    }
    expect(textTd.textContent).toBe(longText)
    expect(nameTd.textContent).toBe('Vaca Lechera Holstein #14')
    expect(qtyTd.querySelector('br')).toBeNull()
  })
})

describe('DataTable empty and loading states', () => {
  it('hides the table and column headers when isEmpty is true', () => {
    const { container } = render(
      <DataTable isEmpty>
        <DataHead>
          <th scope="col">Nombre</th>
          <th scope="col">Estado</th>
        </DataHead>
        <tbody>
          <tr>
            <td>Fila</td>
          </tr>
        </tbody>
      </DataTable>,
    )
    expect(container.querySelector('table')).toBeNull()
    expect(screen.queryByText('Nombre')).toBeNull()
    expect(screen.getByText('Sin resultados')).toBeInTheDocument()
  })

  it('renders nothing when isEmpty is true and emptyState is null', () => {
    const { container } = render(
      <DataTable isEmpty emptyState={null}>
        <DataHead>
          <th scope="col">Nombre</th>
        </DataHead>
        <tbody />
      </DataTable>,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('hides the table and renders loadingState when loading is true', () => {
    const { container } = render(
      <DataTable loading loadingState={<div>Cargando…</div>} isEmpty>
        <DataHead>
          <th scope="col">Nombre</th>
        </DataHead>
        <tbody />
      </DataTable>,
    )
    expect(container.querySelector('table')).toBeNull()
    expect(screen.queryByText('Nombre')).toBeNull()
    expect(screen.getByText('Cargando…')).toBeInTheDocument()
  })
})
