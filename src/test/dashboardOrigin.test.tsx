import { describe, it, expect, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AnimalDonut } from '@/components/dashboard/AnimalDonut'
import { ProductionLineChart } from '@/components/dashboard/ProductionLineChart'
import { animalsListUrl } from '@/components/dashboard/animalBreakdown'
import {
  ALL_ORIGINS,
  batchesFromOrigin,
  originOptions,
} from '@/components/dashboard/productionOriginFilter'
import { todayInBogota } from '@/lib/dates'

const now = todayInBogota()
const crops = [
  { id: 'c1', code: 'CUL-001', name: 'Café' },
  { id: 'c2', code: 'CUL-002', name: 'Plátano' },
]
const animals = [
  { id: 'a1', type: 'bovino' },
  { id: 'a2', type: 'avicola' },
]
const batches = [
  { date: now, product_type: 'leche', quantity: 10, branch: 'pecuaria', animals: ['a1'] },
  { date: now, product_type: 'huevos', quantity: 30, branch: 'pecuaria', animals: ['a2'] },
  { date: now, product_type: 'cafe_cacao', quantity: 4, branch: 'agricola', crop: 'c1' },
]

describe('production origin filter', () => {
  it('offers each branch followed by its animal types and crop cycles', () => {
    expect(originOptions(batches, crops, animals).map((o) => o.label)).toEqual([
      'Pecuaria',
      'Pecuaria: Avícola',
      'Pecuaria: Bovino',
      'Agrícola',
      'Agrícola: CUL-001 Café',
    ])
  })

  it('keeps under its branch a batch whose crop is gone', () => {
    const orphan = [{ date: now, product_type: 'cafe_cacao', crop: 'gone' }]
    expect(originOptions(orphan, crops, animals).map((o) => o.label)).toEqual(['Agrícola'])
  })

  it('cuts the batches by branch, crop cycle or animal type', () => {
    const types = (origin: string | null) =>
      batchesFromOrigin(batches, origin, animals).map((b) => b.product_type)
    expect(types(null)).toHaveLength(3)
    expect(types('branch:pecuaria')).toEqual(['leche', 'huevos'])
    expect(types('animal:bovino')).toEqual(['leche'])
    expect(types('crop:c1')).toEqual(['cafe_cacao'])
  })

  it('the chart picker narrows the lines to the origin chosen', async () => {
    render(<ProductionLineChart batches={batches} crops={crops} animals={animals} />)
    expect(screen.getByRole('button', { name: 'Leche' })).toBeInTheDocument()
    await act(async () => {
      await userEvent.click(screen.getByText(ALL_ORIGINS))
    })
    await act(async () => {
      await userEvent.click(await screen.findByText('Agrícola: CUL-001 Café'))
    })
    expect(screen.queryByRole('button', { name: 'Leche' })).toBeNull()
  })

  it('shows the picker as soon as the period has a batch, like the batch picker', () => {
    render(<ProductionLineChart batches={[{ date: now, product_type: 'leche', quantity: 1 }]} />)
    expect(screen.getByText(ALL_ORIGINS)).toBeInTheDocument()
  })

  it('keeps the picker, with only the default, when the period has no batches', () => {
    render(<ProductionLineChart batches={[]} />)
    expect(screen.getByText(ALL_ORIGINS)).toBeInTheDocument()
  })

  it('the donut type picker cuts the herd to one type', async () => {
    render(<AnimalDonut animals={[{ type: 'bovino' }, { type: 'avicola' }, { type: 'avicola' }]} />)
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Especie' }))
    })
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Avícola' }))
    })
    expect(screen.getByText('100%')).toBeInTheDocument()
  })
})

describe('donut slices open the Animales list', () => {
  it('builds the list query for each grouping', () => {
    expect(animalsListUrl('tipo', 'bovino')).toBe('/animales?type=bovino')
    expect(animalsListUrl('sexo', 'hembra', 'ovino')).toBe('/animales?sex=hembra&type=ovino')
    expect(animalsListUrl('salud', 'En tratamiento')).toBe('/animales?health_status=en_tratamiento')
    expect(animalsListUrl('sexo', 'sin sexo')).toBeNull()
  })

  it('a legend row opens the list filtered to it', () => {
    const open = vi.fn()
    render(
      <AnimalDonut
        animals={[{ type: 'bovino' }, { type: 'ovino' }, { type: 'ovino' }]}
        onOpenList={open}
      />,
    )
    fireEvent.click(screen.getByRole('link', { name: /Ver 2 Ovino/ }))
    expect(open).toHaveBeenCalledWith('/animales?type=ovino')
  })

  it('without a handler the slices are not links', () => {
    render(<AnimalDonut animals={[{ type: 'bovino' }]} />)
    expect(screen.queryByRole('link')).toBeNull()
  })
})
