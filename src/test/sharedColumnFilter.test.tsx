import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { FilterPopover } from '@/components/shared/SortableTh'

describe('shared FilterPopover', () => {
  it('keeps only digits in a digits filter', () => {
    const onChange = vi.fn()
    render(
      <FilterPopover
        colLabel="Teléfono"
        kind="digits"
        value=""
        onChange={onChange}
        onClose={() => {}}
        rect={null}
      />,
    )
    const input = screen.getByLabelText('Filtrar Teléfono')
    fireEvent.change(input, { target: { value: '+57 300-12a' } })
    expect((input as HTMLInputElement).value).toBe('5730012')
    fireEvent.click(screen.getByRole('button', { name: /Listo/ }))
    expect(onChange).toHaveBeenCalledWith('5730012')
  })

  it('shows the option labels of a multi filter but filters on the values', () => {
    const onChange = vi.fn()
    render(
      <FilterPopover
        colLabel="Tipo"
        kind="multi"
        options={['entrada', 'salida']}
        optionLabels={{ entrada: 'Entrada', salida: 'Salida' }}
        value={[]}
        onChange={onChange}
        onClose={() => {}}
        rect={null}
      />,
    )
    fireEvent.click(screen.getByText('Salida'))
    fireEvent.click(screen.getByRole('button', { name: /Listo/ }))
    expect(onChange).toHaveBeenCalledWith(['salida'])
  })
})
