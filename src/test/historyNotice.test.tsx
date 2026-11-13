import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { HistoryNotice } from '@/components/shared/HistoryNotice'

describe('HistoryNotice', () => {
  it('counts the whole history when nothing filters it', () => {
    render(
      <HistoryNotice
        shown={1}
        total={1}
        noun={['lote', 'lotes']}
        hasFilter={false}
        onClearFilters={() => {}}
      >
        Lotes agotados y anulados.
      </HistoryNotice>,
    )
    expect(screen.getByText('1 lote en total')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Limpiar filtros/ })).toBeDisabled()
  })

  it('shows how many are left by the filters and clears them', async () => {
    const onClear = vi.fn()
    render(
      <HistoryNotice
        shown={2}
        total={5}
        noun={['lote', 'lotes']}
        hasFilter
        onClearFilters={onClear}
      >
        Lotes agotados y anulados.
      </HistoryNotice>,
    )
    expect(screen.getByText('2 de 5 lotes')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Limpiar filtros/ }))
    expect(onClear).toHaveBeenCalledOnce()
  })
})
