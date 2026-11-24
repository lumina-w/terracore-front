import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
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
  { tipo: 'Bovino', salud: 'Saludable', sexo: 'Hembra' },
  { tipo: 'Bovino', salud: 'Saludable', sexo: 'Hembra' },
  { tipo: 'Bovino', salud: 'Enfermo', sexo: 'Macho' },
  { tipo: 'Porcino', salud: 'Saludable', sexo: '' },
] as Animal[]

const chip = (text: string) => screen.getByText(text).closest('span.rounded-pill') as HTMLElement

describe('AnimalsSummaryCards chip tooltips', () => {
  it('shows females and males of a type on hover', async () => {
    render(<AnimalsSummaryCards animalsLoading={false} animals={animals} />)
    const bovino = chip('Bovino')
    await userEvent.hover(bovino)
    const tip = within(screen.getByRole('tooltip'))
    expect(tip.getByText('Hembras').nextSibling).toHaveTextContent('2')
    expect(tip.getByText('Machos').nextSibling).toHaveTextContent('1')
    await userEvent.unhover(bovino)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('counts animals without a recorded sex apart', async () => {
    render(<AnimalsSummaryCards animalsLoading={false} animals={animals} />)
    await userEvent.hover(chip('Porcino'))
    expect(within(screen.getByRole('tooltip')).getByText('Sin registrar')).toBeInTheDocument()
  })

  it('shows the types of a health state on hover', async () => {
    render(<AnimalsSummaryCards animalsLoading={false} animals={animals} />)
    await userEvent.hover(chip('Saludable'))
    const tip = within(screen.getByRole('tooltip'))
    expect(tip.getByText('Bovino').nextSibling).toHaveTextContent('2')
    expect(tip.getByText('Porcino').nextSibling).toHaveTextContent('1')
  })

  it('says the counts include both active and exited animals', async () => {
    render(
      <AnimalsSummaryCards animalsLoading={false} animals={animals} filterQuery="exited=false" />,
    )
    // Total and Estado de salud count the whole herd (active + exited), so both say it.
    expect(screen.getAllByText(/Incluye animales activos y dados de baja de la sede/)).toHaveLength(
      2,
    )
    await waitFor(() =>
      expect(screen.getAllByText(/No sigue los filtros de la lista/)).toHaveLength(3),
    )
  })

  it('heads the health card with the animals that need attention', () => {
    render(<AnimalsSummaryCards animalsLoading={false} animals={animals} />)
    // One Enfermo of four animals; three Saludable.
    expect(screen.getByText('con alertas · 75% saludable')).toBeInTheDocument()
  })

  it('heads the total and booster cards with their own breakdown', async () => {
    render(<AnimalsSummaryCards animalsLoading={false} animals={animals} />)
    expect(screen.getByText('registrados · 2 hembras, 1 macho')).toBeInTheDocument()
    expect(await screen.findByText('por aplicar · 0 en menos de 5 días')).toBeInTheDocument()
  })

  it('hovering a bar segment shows its breakdown and fades the other parts', async () => {
    render(<AnimalsSummaryCards animalsLoading={false} animals={animals} />)
    const bar = screen.getByRole('img', { name: 'Distribución por tipo' })
    const [bovinoSeg, porcinoSeg] = Array.from(bar.children) as HTMLElement[]
    const porcinoChip = chip('Porcino')
    await userEvent.hover(bovinoSeg)
    expect(within(screen.getByRole('tooltip')).getByText('Hembras')).toBeInTheDocument()
    expect(porcinoSeg).toHaveClass('opacity-30')
    expect(bovinoSeg).not.toHaveClass('opacity-30')
    expect(porcinoChip).toHaveClass('opacity-35')
    await userEvent.unhover(bovinoSeg)
    expect(porcinoChip).not.toHaveClass('opacity-35')
  })

  it('hovering a chip fades the other chips and bar segments', async () => {
    render(<AnimalsSummaryCards animalsLoading={false} animals={animals} />)
    const bar = screen.getByRole('img', { name: 'Distribución por tipo' })
    const [, porcinoSeg] = Array.from(bar.children) as HTMLElement[]
    await userEvent.hover(chip('Bovino'))
    expect(porcinoSeg).toHaveClass('opacity-30')
  })

  it('draws one bar segment per type with animals', () => {
    render(<AnimalsSummaryCards animalsLoading={false} animals={animals} />)
    const bar = screen.getByRole('img', { name: 'Distribución por tipo' })
    expect(bar.children).toHaveLength(2)
    expect(bar).not.toHaveClass('bg-border')
  })

  it('keeps the three bars as empty tracks when there is nothing', async () => {
    render(<AnimalsSummaryCards animalsLoading={false} animals={[]} />)
    // Gray on every card: with nothing to show none of them is tinted.
    for (const [name, track] of [
      ['Distribución por tipo', 'bg-border'],
      ['Distribución por estado de salud', 'bg-border'],
      ['Refuerzos por tipo', 'bg-border'],
    ]) {
      const bar = await screen.findByRole('img', { name })
      expect(bar.children).toHaveLength(0)
      expect(bar).toHaveClass(track)
    }
  })
})
