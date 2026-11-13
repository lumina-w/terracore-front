import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { FormGrid, FormGridWide } from '@/components/molecules/form-grid'

const cells = (container: HTMLElement) =>
  Array.from((container.firstElementChild as HTMLElement).children).map((c) =>
    c.classList.contains('md:col-span-2') ? 'wide' : 'half',
  )

describe('FormGrid', () => {
  it('lays out one column on a phone and two from md, every field one column when the count is even', () => {
    const { container } = render(
      <FormGrid>
        <input />
        <div className="md:col-span-2">chips</div>
        <input />
        <textarea />
      </FormGrid>,
    )
    expect(container.firstElementChild).toHaveClass('grid-cols-1', 'md:grid-cols-2')
    expect(cells(container)).toEqual(['half', 'half', 'half', 'half'])
  })

  it('makes only the last field of an odd count take the whole row', () => {
    const { container } = render(
      <FormGrid>
        <input />
        <input />
        <input />
      </FormGrid>,
    )
    expect(cells(container)).toEqual(['half', 'half', 'wide'])
  })

  it('counts only what is rendered, fragments flattened', () => {
    const hidden = Math.random() > 2
    const { container } = render(
      <FormGrid>
        <input />
        {hidden && <input />}
        <>
          <input />
          <input />
        </>
      </FormGrid>,
    )
    expect(cells(container)).toEqual(['half', 'half', 'wide'])
  })

  it('gives a FormGridWide its own row and widens a field left alone before it', () => {
    const { container } = render(
      <FormGrid>
        <input />
        <input />
        <input />
        <FormGridWide>
          <input />
        </FormGridWide>
        <input />
        <input />
      </FormGrid>,
    )
    expect(cells(container)).toEqual(['half', 'half', 'wide', 'wide', 'half', 'half'])
  })
})
