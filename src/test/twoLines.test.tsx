import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { splitTwoLines, TwoLines } from '@/components/shared/two-lines'

describe('splitTwoLines', () => {
  it('keeps short text on one line', () => {
    expect(splitTwoLines('Nombre')).toEqual(['Nombre'])
    expect(splitTwoLines('Fecha de baja')).toEqual(['Fecha de baja'])
    expect(splitTwoLines('Termohigrómetro')).toEqual(['Termohigrómetro'])
  })

  it('breaks long text once, at the space that leaves the longest line shortest', () => {
    expect(splitTwoLines('Guadañadora Stihl FS 250')).toEqual(['Guadañadora', 'Stihl FS 250'])
    expect(splitTwoLines('Estado de salud antes de la baja')).toEqual([
      'Estado de salud',
      'antes de la baja',
    ])
  })

  it('never makes more than two lines, however long the text', () => {
    const lines = splitTwoLines('Bomba aspersora de desinfección con motor de dos tiempos')
    expect(lines).toHaveLength(2)
  })
})

describe('TwoLines', () => {
  it('renders one nowrap element with at most one break and the full text', () => {
    const { container } = render(<TwoLines text="Variación vs. mes anterior" />)
    const el = container.firstElementChild as HTMLElement
    expect(el.className).toContain('whitespace-nowrap')
    expect(el.querySelectorAll('br')).toHaveLength(1)
    expect(el.textContent).toBe('Variación vs. mes anterior')
  })
})
