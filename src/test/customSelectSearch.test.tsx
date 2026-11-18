import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { CustomSelect } from '@/components/shared/form-fields'

describe('CustomSelect searchable', () => {
  const options = ['Todos los lotes', 'L-001: leche', 'L-002: huevo']

  it('filters the options by the search and picks one', () => {
    const onChange = vi.fn()
    render(
      <CustomSelect
        value="Todos los lotes"
        options={options}
        onChange={onChange}
        ariaLabel="Lote"
        searchable
        searchPlaceholder="Buscar lote…"
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Lote' }))
    fireEvent.change(screen.getByLabelText('Buscar lote…'), { target: { value: 'huevo' } })
    expect(screen.queryByText('L-001: leche')).toBeNull()
    fireEvent.mouseDown(screen.getByText('L-002: huevo'))
    expect(onChange).toHaveBeenCalledWith('L-002: huevo')
  })

  it('says when nothing matches, and has no search box unless asked', () => {
    const { unmount } = render(
      <CustomSelect value="" options={options} onChange={() => {}} ariaLabel="Lote" searchable />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Lote' }))
    fireEvent.change(screen.getByLabelText('Buscar…'), { target: { value: 'zzz' } })
    expect(screen.getByText('Sin resultados')).toBeInTheDocument()
    unmount()

    render(<CustomSelect value="" options={options} onChange={() => {}} ariaLabel="Lote" />)
    fireEvent.click(screen.getByRole('button', { name: 'Lote' }))
    expect(screen.queryByRole('searchbox')).toBeNull()
  })

  it('includes the value shown by the trigger when it is absent from the declared list', () => {
    render(
      <CustomSelect
        value="Registro anterior"
        options={options}
        onChange={() => {}}
        ariaLabel="Lote"
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Lote' }))
    expect(
      within(document.querySelector('[data-cs-drop]') as HTMLElement).getByText(
        'Registro anterior',
      ),
    ).toBeInTheDocument()
  })
})
