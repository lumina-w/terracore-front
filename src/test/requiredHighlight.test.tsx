import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { InputGroup } from '@/components/molecules/input-group'
import { FormField } from '@/components/molecules/form-modal'
import { Input } from '@/components/ui/input'
import { CustomSelect, DatePickerInput } from '@/components/shared/form-fields'

describe('Required fields red highlight without messages', () => {
  it('highlights empty required InputGroup in red without rendering an error message', () => {
    const { container } = render(
      <InputGroup label="Nombre" required>
        <Input value="" onChange={() => {}} />
      </InputGroup>,
    )
    const input = screen.getByLabelText(/Nombre/)
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input.className).toContain('border-destructive')
    expect(container.querySelector('p')).toBeNull()
  })

  it('clears red highlight when required InputGroup is filled or disabled', () => {
    const { rerender } = render(
      <InputGroup label="Nombre" required>
        <Input value="Carlos" onChange={() => {}} />
      </InputGroup>,
    )
    expect(screen.getByLabelText(/Nombre/)).not.toHaveAttribute('aria-invalid')

    rerender(
      <InputGroup label="Nombre" required>
        <Input value="" disabled onChange={() => {}} />
      </InputGroup>,
    )
    expect(screen.getByLabelText(/Nombre/)).not.toHaveAttribute('aria-invalid')
  })

  it('highlights empty required FormField controls (Input, CustomSelect, DatePickerInput) without messages', () => {
    const { container } = render(
      <>
        <FormField id="f-name" label="Nombre" required>
          <Input id="f-name" value="" onChange={() => {}} />
        </FormField>
        <FormField id="f-type" label="Tipo" required>
          <CustomSelect
            id="f-type"
            ariaLabel="Tipo"
            value=""
            options={['A', 'B']}
            onChange={() => {}}
          />
        </FormField>
        <FormField id="f-date" label="Fecha" required>
          <DatePickerInput id="f-date" ariaLabel="Fecha" value="" onChange={() => {}} />
        </FormField>
      </>,
    )
    expect(screen.getByLabelText(/Nombre/)).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('button', { name: 'Tipo' })).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('button', { name: 'Fecha' })).toHaveAttribute('aria-invalid', 'true')
    expect(container.querySelector('span.text-xs.text-destructive')).toBeNull()
  })
})
