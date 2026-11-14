import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { AnimalDonut } from '@/components/dashboard/AnimalDonut'

describe('AnimalDonut', () => {
  it('draws the whole ring when every animal is of one type', () => {
    const { container } = render(<AnimalDonut animals={[{ type: 'bovino' }, { type: 'bovino' }]} />)
    const paths = container.querySelectorAll('svg[viewBox="0 0 168 168"] path')
    expect(paths).toHaveLength(1)
    const d = paths[0].getAttribute('d') ?? ''
    // Two outer half arcs and two inner ones: a single arc back to its own
    // start point would render nothing.
    expect(d.match(/A 74 74/g)).toHaveLength(2)
    expect(d.match(/A 52 52/g)).toHaveLength(2)
  })

  it('still draws one slice per type when there are several', () => {
    const { container } = render(
      <AnimalDonut animals={[{ type: 'bovino' }, { type: 'porcino' }, { type: 'porcino' }]} />,
    )
    expect(container.querySelectorAll('svg[viewBox="0 0 168 168"] path')).toHaveLength(2)
  })
})
