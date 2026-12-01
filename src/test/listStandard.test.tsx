import React from 'react'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { Popover } from '@/components/ui/popover'
import { FilterButton, FilterPanel } from '@/components/shared/SortableTh'
import {
  applyTableControls,
  col,
  columnSearchText,
  searchRows,
  useTableControls,
} from '@/components/shared/useTableControls'
import { usePagination } from '@/hooks/usePagination'
import { MobileListFilters } from '@/components/molecules/mobile-list-filters'

function PopoverHarness({ onClose }: { onClose: () => void }) {
  const ref = React.useRef<HTMLButtonElement>(null)
  return (
    <>
      <button ref={ref}>trigger</button>
      <p>outside</p>
      <Popover open anchor={ref} onClose={onClose}>
        <p>inside</p>
      </Popover>
    </>
  )
}

describe('Popover', () => {
  it('closes on a press outside and on Escape, not on a press inside or on its trigger', () => {
    const onClose = vi.fn()
    render(<PopoverHarness onClose={onClose} />)
    fireEvent.pointerDown(screen.getByText('inside'))
    fireEvent.pointerDown(screen.getByText('trigger'))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.pointerDown(screen.getByText('outside'))
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('keeps a date filter open while its calendar, a popover inside it, is used', () => {
    // Day 15 of the month on screen must not be a future (disabled) day.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-20T12:00:00'))
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const onChange = vi.fn()
    render(<FilterButton label="Fecha" kind="date" value={null} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Filtrar Fecha' }))
    fireEvent.click(screen.getByRole('button', { name: 'Fecha desde' }))
    const calendar = document.querySelector('[data-dp-drop]') as HTMLElement
    fireEvent.pointerDown(within(calendar).getByText('15'))
    fireEvent.mouseDown(within(calendar).getByText('15'))
    expect(screen.getByRole('dialog', { name: 'Filtrar Fecha' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Listo/ }))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ max: '' }))
    expect((onChange.mock.calls[0][0] as { min: string }).min).toMatch(/-15$/)
  })
})

describe('column filter kinds', () => {
  it('opens every list filter with a search box above its options', () => {
    render(
      <FilterPanel
        colLabel="Sede"
        kind="list"
        options={['Norte', 'Sur']}
        value={[]}
        onChange={() => {}}
        onClose={() => {}}
      />,
    )
    const search = screen.getByLabelText('Buscar en Sede')
    const first = screen.getByText('Norte')
    expect(search.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.change(search, { target: { value: 'su' } })
    expect(screen.getByText('Sur')).toBeInTheDocument()
    expect(screen.queryByText('Norte')).not.toBeInTheDocument()
  })

  it('drops the search box of a list filter with search false', () => {
    render(
      <FilterPanel
        colLabel="Sexo"
        kind="list"
        search={false}
        options={['Macho', 'Hembra']}
        value={[]}
        onChange={() => {}}
        onClose={() => {}}
      />,
    )
    expect(screen.queryByLabelText('Buscar en Sexo')).not.toBeInTheDocument()
    expect(screen.getByText('Macho')).toBeInTheDocument()
    expect(screen.getByText('Hembra')).toBeInTheDocument()
  })

  it('passes search false from a column to its header and mobile filter', () => {
    const rows = [{ sexo: 'Macho' }, { sexo: 'Hembra' }]
    const columns = [
      col<{ sexo: string }>({
        key: 'sexo',
        label: 'Sexo',
        filter: 'list',
        search: false,
        value: (r) => r.sexo,
      }),
    ]
    const { result } = renderHook(() => useTableControls(rows, columns))
    render(
      <MobileListFilters
        columns={columns}
        controls={result.current}
        filters={['sexo']}
        sorts={[]}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Filtrar Sexo' }))
    expect(screen.getByText('Macho')).toBeInTheDocument()
    expect(screen.queryByLabelText('Buscar en Sexo')).not.toBeInTheDocument()
  })

  it('narrows a long list filter by its search box', () => {
    const options = Array.from({ length: 12 }, (_, i) => `Lote ${i + 1}`)
    render(
      <FilterPanel
        colLabel="Lote"
        kind="list"
        options={options}
        value={[]}
        onChange={() => {}}
        onClose={() => {}}
      />,
    )
    fireEvent.change(screen.getByLabelText('Buscar en Lote'), { target: { value: '9' } })
    expect(screen.getByText('Lote 9')).toBeInTheDocument()
    expect(screen.queryByText('Lote 1')).not.toBeInTheDocument()
  })

  it('reads a money number filter in pesos', () => {
    render(
      <FilterPanel
        colLabel="Total"
        kind="number"
        format="money"
        value={null}
        onChange={() => {}}
        onClose={() => {}}
      />,
    )
    expect(screen.getAllByText('$')).toHaveLength(2)
  })

  it('caps a date filter at today unless the column is future', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-15T15:00:00Z'))
    try {
      const day = (n: string) =>
        within(document.querySelector('[data-dp-drop]') as HTMLElement).getByText(n)
      const { unmount } = render(
        <FilterPanel
          colLabel="Fecha"
          kind="date"
          value={null}
          onChange={() => {}}
          onClose={() => {}}
        />,
      )
      fireEvent.click(screen.getByRole('button', { name: 'Fecha desde' }))
      expect(day('15')).toBeEnabled()
      expect(day('16')).toBeDisabled()
      unmount()
      render(
        <FilterPanel
          colLabel="Próxima dosis"
          kind="date"
          future
          value={null}
          onChange={() => {}}
          onClose={() => {}}
        />,
      )
      fireEvent.click(screen.getByRole('button', { name: 'Próxima dosis desde' }))
      expect(day('16')).toBeEnabled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('filters a timestamp by the Bogotá day it falls on', () => {
    const rows = [{ at: '2026-03-16T02:00:00Z' }, { at: '2026-03-16T15:00:00Z' }]
    const columns = [
      col<{ at: string }>({
        key: 'at',
        label: 'Fecha de creación',
        filter: 'date',
        value: (r) => r.at,
      }),
    ]
    const shown = applyTableControls(
      rows,
      columns,
      { at: { min: '2026-03-15', max: '2026-03-15' } },
      null,
      'asc',
    )
    expect(shown).toEqual([rows[0]])
  })

  it('switches between configurable internal tabs in a list filter and filters table rows by either tab', () => {
    const onChange = vi.fn()
    render(
      <FilterPanel
        colLabel="Tipo / ID"
        kind="list"
        options={['Bovino', 'Porcino']}
        tabs={[
          { key: 'tipo', label: 'Tipo', options: ['Bovino', 'Porcino'] },
          { key: 'id', label: 'ID', options: ['BOV-001', 'POR-002'] },
        ]}
        value={[]}
        onChange={onChange}
        onClose={() => {}}
      />,
    )
    expect(screen.getByRole('tab', { name: 'Tipo' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Bovino')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'ID' }))
    expect(screen.getByRole('tab', { name: 'ID' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('BOV-001')).toBeInTheDocument()
    fireEvent.click(screen.getByText('BOV-001'))
    fireEvent.click(screen.getByRole('button', { name: 'Listo' }))
    expect(onChange).toHaveBeenCalledWith(['BOV-001'])
  })
})

type Row = { name: string; day: string }
const ROWS: Row[] = [
  { name: 'Árbol', day: '2026-01-10' },
  { name: 'Casa', day: '2026-03-01' },
  { name: 'Bote', day: '2026-02-01' },
]
const COLUMNS = [
  col<Row>({ key: 'name', label: 'Nombre', filter: 'text', value: (r) => r.name }),
  col<Row>({ key: 'day', label: 'Fecha', filter: 'date', value: (r) => r.day }),
]

describe('table controls', () => {
  it('sorts a date column newest first on the first click', () => {
    const { result } = renderHook(() => useTableControls(ROWS, COLUMNS))
    act(() => result.current.onSort('day'))
    expect(result.current.rows.map((r) => r.name)).toEqual(['Casa', 'Bote', 'Árbol'])
  })

  it('searches every word, ignoring case and accents, over the text columns', () => {
    expect(searchRows(ROWS, 'arbol', columnSearchText(COLUMNS)).map((r) => r.name)).toEqual([
      'Árbol',
    ])
    expect(searchRows(ROWS, 'casa bote', columnSearchText(COLUMNS))).toHaveLength(0)
  })
})

describe('usePagination', () => {
  it('cuts the rows, goes back to page 1 when the search changes and never passes the end', () => {
    const rows = Array.from({ length: 60 }, (_, i) => i)
    const { result, rerender } = renderHook(
      ({ list, q }: { list: number[]; q: string }) => usePagination(list, [q]),
      { initialProps: { list: rows, q: '' } },
    )
    expect(result.current.rows).toHaveLength(25)
    act(() => result.current.setPage(3))
    expect(result.current.rows).toEqual(rows.slice(50))
    rerender({ list: rows.slice(0, 30), q: '' })
    expect(result.current.page).toBe(2)
    rerender({ list: rows.slice(0, 30), q: 'x' })
    expect(result.current.page).toBe(1)
  })
})

describe('MobileListFilters', () => {
  it('builds its filters and sorts from the table columns', () => {
    function Harness() {
      const table = useTableControls(ROWS, COLUMNS)
      return (
        <>
          <MobileListFilters
            columns={COLUMNS}
            controls={table}
            filters={['name']}
            sorts={['day']}
          />
          <ul>
            {table.rows.map((r) => (
              <li key={r.name}>{r.name}</li>
            ))}
          </ul>
        </>
      )
    }
    render(<Harness />)
    expect(screen.getByRole('button', { name: 'Filtrar Nombre' })).toBeInTheDocument()
    const chip = screen.getByRole('button', { name: /Sin orden/ })
    fireEvent.click(chip)
    expect(chip).toHaveTextContent('Más reciente')
    fireEvent.click(chip)
    expect(chip).toHaveTextContent('Más antigua')
    fireEvent.click(chip)
    expect(chip).toHaveTextContent('Sin orden')
  })
})
