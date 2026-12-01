import { describe, it, expect } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { CropDonut } from '@/components/dashboard/CropDonut'
import { FinanceBarChart } from '@/components/dashboard/FinanceBarChart'
import { groupCrops, type DonutCrop } from '@/components/dashboard/cropBreakdown'
import type { LocalSnapshot } from '@/lib/localMetrics'

const crop = (over: Partial<DonutCrop>): DonutCrop => ({
  type: 'frutales',
  name: 'Mango',
  area_hectares: '2',
  partial_losses: [],
  close_reason: null,
  ...over,
})

const CROPS = [
  crop({}),
  crop({ name: 'Aguacate', area_hectares: '3' }),
  crop({ type: 'cereales', name: 'Maíz', area_hectares: '1.5' }),
  crop({ type: 'cereales', name: 'Arroz', close_reason: 'cosecha_final' }),
]

describe('groupCrops', () => {
  it('counts the cycles in course by type, leaving the closed ones out', () => {
    expect(groupCrops(CROPS, 'tipo')).toEqual([
      { name: 'Frutales', value: 2 },
      { name: 'Cereales', value: 1 },
    ])
  })

  it('adds up the hectares in course, without the partial losses', () => {
    const lossy = [
      ...CROPS,
      crop({
        name: 'Limón',
        area_hectares: '4',
        partial_losses: [{ area_hectares: '1' } as DonutCrop['partial_losses'][number]],
      }),
    ]
    expect(groupCrops(lossy, 'area')).toEqual([
      { name: 'Frutales', value: 8 },
      { name: 'Cereales', value: 1.5 },
    ])
  })

  it('counts every crop by how its cycle ended', () => {
    expect(groupCrops(CROPS, 'ciclo')).toEqual([
      { name: 'En curso', value: 3 },
      { name: 'Cosecha final', value: 1 },
    ])
  })

  it('breaks one type down by what is planted', () => {
    expect(groupCrops(CROPS, 'tipo', 'frutales')).toEqual([
      { name: 'Aguacate', value: 1 },
      { name: 'Mango', value: 1 },
    ])
  })
})

describe('CropDonut', () => {
  it('shows the cycles in course and switches to hectares', () => {
    render(<CropDonut crops={CROPS} />)
    expect(screen.getByText('en curso')).toBeInTheDocument()
    expect(screen.getByText('Frutales')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Área' }))
    expect(screen.getByText('hectáreas')).toBeInTheDocument()
    expect(screen.getByText('5 ha')).toBeInTheDocument()
  })

  it('says there are no crops yet', () => {
    render(<CropDonut crops={[]} />)
    expect(screen.getByText('Sin cultivos registrados')).toBeInTheDocument()
  })
})

const EMPTY: LocalSnapshot = {
  animals: [],
  supplies: [],
  tools: [],
  batches: [],
  vaccines: [],
  purchases: [],
  losses: [],
}

describe('FinanceBarChart', () => {
  it('says there is nothing to show while no money moved', () => {
    render(
      <FinanceBarChart snapshot={EMPTY} level="semilla" facilityId={null} today="2026-11-14" />,
    )
    expect(screen.getByText('Sin movimientos registrados')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Periodo del gráfico' })).toHaveTextContent('6 meses')
  })

  it('offers only the expense categories of the plan', async () => {
    render(
      <FinanceBarChart snapshot={EMPTY} level="semilla" facilityId={null} today="2026-11-14" />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Categoría de gasto' }))
    expect(await screen.findByText('Insumos consumidos')).toBeInTheDocument()
    expect(screen.queryByText('Herramientas')).toBeNull()
  })

  it('leaves the empty state once a sale of the period exists', () => {
    const withSale = {
      ...EMPTY,
      sales: [
        {
          id: 's1',
          date: '2026-10-10',
          quantity: 2,
          unit_price: 50000,
          total: '100000',
          facility: null,
          deleted_at: null,
        },
      ],
    }
    const { container } = render(
      <FinanceBarChart
        snapshot={withSale}
        level="semilla"
        facilityId={null}
        today="2026-11-14"
        tall
      />,
    )
    expect(screen.queryByText('Sin movimientos registrados')).toBeNull()
    expect(container.querySelector('.md\\:h-80')).not.toBeNull()
  })
})
