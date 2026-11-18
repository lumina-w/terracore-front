import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Collapse } from '@/components/molecules/collapse'

describe('Collapse', () => {
  it('animates height and opacity instead of mounting and unmounting', () => {
    const { rerender } = render(
      <Collapse open>
        <span>Detalle</span>
      </Collapse>,
    )
    const box = screen.getByText('Detalle').parentElement!.parentElement!
    expect(box).toHaveClass('transition-[grid-template-rows,opacity]', 'grid-rows-[1fr]')
    rerender(
      <Collapse open={false}>
        <span>Detalle</span>
      </Collapse>,
    )
    expect(screen.getByText('Detalle')).toBeInTheDocument()
    expect(box).toHaveClass('grid-rows-[0fr]', 'opacity-0')
    expect(screen.getByText('Detalle').parentElement).toHaveAttribute('inert')
  })
})
