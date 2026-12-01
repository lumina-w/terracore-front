import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn().mockResolvedValue({ ok: true, json: async () => [] }),
}))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: null }),
}))

import { AnimalsSummaryCards } from '@/components/animals/AnimalsSummaryCards'
import type { Animal } from '@/features/animales/types'

const animals = [
  { tipo: 'Bovino', salud: 'Saludable' },
  { tipo: 'Bovino', salud: 'Enfermo' },
] as Animal[]

describe('AnimalsSummaryCards health card', () => {
  it('keeps the color bar when collapsed and folds only the legend', async () => {
    render(<AnimalsSummaryCards animalsLoading={false} animals={animals} />)
    // Closed by default, like every collapsible card: open it first.
    expect(screen.getByText('Enfermo').closest('[inert]')).not.toBeNull()
    await userEvent.click(screen.getByText('Ver resumen'))
    const legend = screen.getByText('Enfermo').closest('[inert], .min-h-0')!
    expect(legend).not.toHaveAttribute('inert')

    await userEvent.click(screen.getByText('Colapsar resumen'))

    const bar = screen.getByRole('img', { name: 'Distribución por estado de salud' })
    expect(bar.closest('[inert]')).toBeNull()
    expect(screen.getByText('Enfermo').closest('[inert]')).not.toBeNull()
  })
})

describe('AnimalsSummaryCards type chips', () => {
  it('colors each type chip with the categorical palette of the KPIs', () => {
    render(<AnimalsSummaryCards animalsLoading={false} animals={animals} />)
    expect(screen.getByText('Bovino', { exact: false }).closest('span.rounded-pill')).toHaveClass(
      'bg-cat-1-100',
      'text-cat-1-foreground',
    )
  })
})
