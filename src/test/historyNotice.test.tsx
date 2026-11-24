import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { HistoryNotice } from '@/components/shared/HistoryNotice'

describe('HistoryNotice', () => {
  it('counts the whole history when nothing filters it and does not render a clear button', () => {
    render(
      <HistoryNotice shown={1} total={1} noun={['lote', 'lotes']}>
        Lotes agotados y anulados.
      </HistoryNotice>,
    )
    expect(screen.getByText('1 lote en total')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Limpiar filtros/ })).not.toBeInTheDocument()
  })

  it('shows how many are left by the filters without a clear button', () => {
    render(
      <HistoryNotice shown={2} total={5} noun={['lote', 'lotes']}>
        Lotes agotados y anulados.
      </HistoryNotice>,
    )
    expect(screen.getByText('2 de 5 lotes')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Limpiar filtros/ })).not.toBeInTheDocument()
  })

  it('renders a supplied contextual action when provided', () => {
    render(
      <HistoryNotice
        shown={2}
        total={5}
        noun={['movimiento', 'movimientos']}
        action={<button type="button">Mostrar filtros</button>}
      >
        Registro de movimientos.
      </HistoryNotice>,
    )

    expect(screen.getByRole('button', { name: 'Mostrar filtros' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Limpiar filtros/ })).not.toBeInTheDocument()
  })
})
