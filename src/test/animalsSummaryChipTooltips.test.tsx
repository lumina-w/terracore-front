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
  {
    id: 'BOV-001',
    nombre: 'Lola',
    tipo: 'Bovino',
    raza: 'Holstein',
    salud: 'Saludable',
    sexo: 'Hembra',
  },
  { id: 'BOV-002', nombre: 'Mancha', tipo: 'Bovino', raza: '', salud: 'Saludable', sexo: 'Hembra' },
  {
    id: 'BOV-003',
    nombre: 'Toro',
    tipo: 'Bovino',
    raza: 'Brahman',
    salud: 'Enfermo',
    sexo: 'Macho',
  },
  { id: 'POR-001', nombre: 'Rosa', tipo: 'Porcino', raza: '', salud: 'Saludable', sexo: '' },
] as Animal[]

const chip = (text: string) => screen.getByText(text).closest('span.rounded-pill') as HTMLElement

describe('AnimalsSummaryCards chip tooltips', () => {
  it('lists the animals of a type and its sex split on hover', async () => {
    render(<AnimalsSummaryCards animalsLoading={false} animals={animals} />)
    const bovino = chip('Bovino')
    await userEvent.hover(bovino)
    const tip = within(screen.getByRole('tooltip'))
    expect(tip.getByText('Lola').nextSibling).toHaveTextContent('BOV-001 · Holstein')
    expect(tip.getByText('Mancha').nextSibling).toHaveTextContent('BOV-002 · Raza sin registrar')
    expect(tip.queryByText('Rosa')).toBeNull()
    expect(tip.getByText('Distribución por sexo').nextSibling).toHaveTextContent(
      '2 hembras · 1 macho',
    )
    await userEvent.unhover(bovino)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('lists the animals of a health state with their type on hover', async () => {
    render(<AnimalsSummaryCards animalsLoading={false} animals={animals} />)
    await userEvent.hover(chip('Saludable'))
    const tip = within(screen.getByRole('tooltip'))
    expect(tip.getByText('Lola').nextSibling).toHaveTextContent('Bovino · BOV-001')
    expect(tip.getByText('Rosa').nextSibling).toHaveTextContent('Porcino · POR-001')
    expect(tip.queryByText('Toro')).toBeNull()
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
    // No booster due: the card says so instead of a breakdown of zeros.
    expect(await screen.findByText('(No hay registros en Salud animal)')).toBeInTheDocument()
  })

  it('hovering a bar segment shows its breakdown and fades the other parts', async () => {
    render(<AnimalsSummaryCards animalsLoading={false} animals={animals} />)
    const bar = screen.getByRole('img', { name: 'Distribución por tipo' })
    const [bovinoSeg, porcinoSeg] = Array.from(bar.children) as HTMLElement[]
    const porcinoChip = chip('Porcino')
    await userEvent.hover(bovinoSeg)
    expect(within(screen.getByRole('tooltip')).getByText('Lola')).toBeInTheDocument()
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
