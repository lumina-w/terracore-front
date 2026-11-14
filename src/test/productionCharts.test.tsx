import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ChartChipGroup, ChartFilterBar } from '@/components/molecules/chart-filter-bar'
import { DonutChart } from '@/components/molecules/donut-chart'
import { productionTypeColor } from '@/components/ui/production-icons'
import { MonthComparisonTable } from '@/features/produccion/MonthComparisonTable'

describe('production charts', () => {
  it('gives each production type the colour of its chip bar', () => {
    expect(productionTypeColor('leche')).toBe('var(--color-animal-ovino-foreground)')
    expect(productionTypeColor('unknown')).toBe('var(--color-crop-otro-foreground)')
  })

  it('renders a filter bar without a dropdown', () => {
    render(
      <ChartFilterBar>
        <ChartChipGroup label="Agrupar por">Semana</ChartChipGroup>
      </ChartFilterBar>,
    )
    expect(screen.getByRole('group', { name: 'Agrupar por' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('shows a slice detail in the donut legend instead of its value', () => {
    render(
      <DonutChart
        slices={[{ name: 'Leche', value: 3, color: '#123', detail: '240 L' }]}
        total={3}
        totalLabel="LOTES"
      />,
    )
    expect(screen.getByText('240 L')).toBeInTheDocument()
  })

  it('marks a product with no previous month as new', () => {
    render(
      <MonthComparisonTable
        rows={[{ producto: 'Leche', unidad: 'L', actual: 10, anterior: 0, delta: 100 }]}
        current="noviembre"
        previous="octubre"
      />,
    )
    expect(screen.getByText('Nuevo')).toBeInTheDocument()
  })
})
