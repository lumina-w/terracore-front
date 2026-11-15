import { describe, it, expect } from 'vitest'
import { act, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { col, plainCol, useTableControls } from '@/components/shared/useTableControls'
import { ColumnHeads, DataHead, DataTable } from '@/components/shared/DataTable'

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
