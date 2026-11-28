import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Badge } from '@/components/ui/badge'

describe('Badge tint', () => {
  it('takes the colour of a type and keeps its dot in that colour', () => {
    render(<Badge tint="bg-crop-cereales text-crop-cereales-foreground">Cereales</Badge>)
    const chip = screen.getByText('Cereales')
    expect(chip.className).toMatch(/bg-crop-cereales/)
    expect(chip.className).not.toMatch(/bg-muted/)
    expect(chip.querySelector('[aria-hidden="true"]')?.className).toMatch(/bg-current/)
  })
})
