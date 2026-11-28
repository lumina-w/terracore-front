import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { COL_MIN_W, colMinWidth } from '@/lib/tableWidths'
import { ThSortable } from '@/components/shared/SortableTh'

describe('colMinWidth', () => {
  it('gives each kind of column its minimum width', () => {
    expect(colMinWidth('ID')).toBe(COL_MIN_W.code)
    expect(colMinWidth('Fecha de siembra')).toBe(COL_MIN_W.date)
    expect(colMinWidth('Fecha de nacimiento', { kind: 'date' })).toBe(COL_MIN_W.date)
    expect(colMinWidth('Precio de adquisición', { numeric: true })).toBe(COL_MIN_W.number)
    expect(colMinWidth('Nombre')).toBe(COL_MIN_W.name)
    expect(colMinWidth('Notas')).toBe(COL_MIN_W.long)
    expect(colMinWidth('Estado')).toBe(COL_MIN_W.short)
    expect(colMinWidth('Acciones')).toBe(COL_MIN_W.actions)
  })
})

describe('ThSortable', () => {
  it('carries the min width of its column', () => {
    render(
      <table>
        <thead>
          <tr>
            <ThSortable
              col="nombre"
              label="Nombre"
              sortKey=""
              sortDir="asc"
              onSort={() => {}}
              filterValue={null}
              onFilterChange={() => {}}
              openFilter={null}
              setOpenFilter={() => {}}
            />
          </tr>
        </thead>
      </table>,
    )
    expect(screen.getByRole('columnheader')).toHaveClass(COL_MIN_W.name)
  })
})
