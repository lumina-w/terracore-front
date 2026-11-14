import { describe, it, expect } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { AnimalDonut } from '@/components/dashboard/AnimalDonut'
import { animalsListUrl, groupAnimals } from '@/components/dashboard/animalBreakdown'

const herd = [
  { type: 'bovino', breed: 'Brahman' },
  { type: 'bovino', breed: 'Brahman' },
  { type: 'bovino', breed: 'Holstein' },
  { type: 'bovino', breed: '' },
  { type: 'porcino', breed: 'Landrace' },
]

const slicePaths = (container: HTMLElement) =>
  container.querySelectorAll('svg[viewBox="0 0 168 168"] path')

describe('AnimalDonut species filter under "Tipo"', () => {
  it('breaks the picked species down by breed instead of one full ring', () => {
    const { container } = render(<AnimalDonut animals={herd} />)
    expect(slicePaths(container)).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Especie' }))
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Bovino' }))

    expect(slicePaths(container)).toHaveLength(3)
    expect(screen.getByText('Brahman')).toBeInTheDocument()
    expect(screen.getByText('Holstein')).toBeInTheDocument()
    expect(screen.getByText('Sin raza')).toBeInTheDocument()
    expect(screen.queryByText('Landrace')).not.toBeInTheDocument()
  })

  it('links a breed slice to the list filtered by breed and species', () => {
    expect(animalsListUrl('raza', 'Brahman', 'bovino')).toBe('/animales?breed=Brahman&type=bovino')
    expect(animalsListUrl('raza', 'sin raza', 'bovino')).toBeNull()
  })

  it('counts animals with no breed together', () => {
    expect(groupAnimals(herd, 'raza')).toEqual([
      { name: 'Brahman', value: 2 },
      { name: 'Holstein', value: 1 },
      { name: 'Landrace', value: 1 },
      { name: 'sin raza', value: 1 },
    ])
  })
})
