import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { FormGrid } from '@/components/molecules/form-grid'

const cells = (container: HTMLElement) =>
  Array.from((container.firstElementChild as HTMLElement).children).map((c) =>
    c.classList.contains('col-span-2') ? 'wide' : 'half',
  )

describe('FormGrid', () => {
  it('always lays out two columns', () => {
    const { container } = render(
      <FormGrid>
        <input />
        <input />
      </FormGrid>,
    )
    expect(container.firstElementChild).toHaveClass('grid-cols-2')
    expect(cells(container)).toEqual(['half', 'half'])
  })

  it('makes the last field of an odd count take the whole row', () => {
    const { container } = render(
      <FormGrid>
        <input />
        <input />
        <input />
      </FormGrid>,
    )
    expect(cells(container)).toEqual(['half', 'half', 'wide'])
  })

  it('counts each run between full-width fields on its own, and skips what is not rendered', () => {
    const hidden = Math.random() > 2
    const { container } = render(
      <FormGrid>
        <input />
        <div className="md:col-span-2">chips</div>
        <input />
        {hidden && <input />}
        <>
          <input />
          <input />
        </>
        <textarea data-wide />
      </FormGrid>,
    )
    expect(cells(container)).toEqual(['wide', 'wide', 'half', 'half', 'wide', 'wide'])
  })
})
