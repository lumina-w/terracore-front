import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AnimalTypeIcon } from '@/components/ui/animal-type-icon'
import { ANIMAL_TYPE_ICON, ANIMAL_TYPE_TONE } from '@/components/ui/animal-icons'

const TIPOS = ['Bovino', 'Porcino', 'Ovino', 'Caprino', 'Equino', 'Avícola', 'Otro'] as const

describe('AnimalTypeIcon', () => {
  it('has its own icon and colour for every animal type', () => {
    expect(new Set(TIPOS.map((t) => ANIMAL_TYPE_ICON[t])).size).toBe(TIPOS.length)
    expect(new Set(TIPOS.map((t) => ANIMAL_TYPE_TONE[t])).size).toBe(TIPOS.length)
  })

  it('draws the type icon on the type colour, never the initials', () => {
    render(<AnimalTypeIcon tipo="Equino" />)
    const chip = screen.getByRole('img', { name: 'Equino' })
    expect(chip).toHaveClass('bg-animal-equino', 'text-animal-equino-foreground')
    expect(chip.querySelector('svg')).toHaveClass('lucide-horse-head')
    expect(chip.textContent).toBe('')
  })

  it('falls back to the Otro icon for an unknown type', () => {
    render(<AnimalTypeIcon tipo="Llama" />)
    expect(screen.getByRole('img', { name: 'Llama' })).toHaveClass('bg-animal-otro')
  })
})
