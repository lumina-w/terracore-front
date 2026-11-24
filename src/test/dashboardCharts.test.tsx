import { describe, it, expect } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AnimalDonut } from '@/components/dashboard/AnimalDonut'
import { ProductionLineChart } from '@/components/dashboard/ProductionLineChart'
import { todayInBogota } from '@/lib/dates'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { CHART_COLORS, chartColor } from '@/lib/chartColors'

// The Panel charts share one empty state (EmptyState), one tooltip and one palette.
describe('Panel charts', () => {
  it('production shows the shared empty state with no batches', () => {
    const { container } = render(<ProductionLineChart batches={[]} />)
    expect(screen.getByText('Sin producción registrada')).toBeInTheDocument()
    // The chart's outline stays under the icon.
    expect(container.querySelector('svg[aria-hidden="true"] line')).not.toBeNull()
  })

  it('the donut shows the shared empty state with no animals', () => {
    const { container } = render(<AnimalDonut animals={[]} />)
    expect(screen.getByText('Sin animales registrados')).toBeInTheDocument()
    expect(container.querySelector('svg[aria-hidden="true"] circle')).not.toBeNull()
    // The module icon (in its tone chip) sits on the title's line, before the text.
    const title = screen.getByText('Sin animales registrados')
    expect(title.firstElementChild?.firstElementChild?.tagName.toLowerCase()).toBe('svg')
  })

  it('the donut counts the herd by type, with its share', () => {
    render(<AnimalDonut animals={[{ type: 'bovino' }, { type: 'bovino' }, { type: 'ovino' }]} />)
    expect(screen.getByText('Bovino')).toBeInTheDocument()
    expect(screen.getByText('67%')).toBeInTheDocument()
    expect(screen.getByText('33%')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
  })

  it('the tooltip lists a title and one row per series', () => {
    render(
      <ChartTooltip
        title="Marzo"
        rows={[
          { label: 'Leche', value: '120 L', color: '#000' },
          { label: 'Huevo', value: '30 uds' },
        ]}
      />,
    )
    expect(screen.getByText('Marzo')).toBeInTheDocument()
    expect(screen.getByText('120 L')).toBeInTheDocument()
    expect(screen.getByText('30 uds')).toBeInTheDocument()
  })

  it('the palette wraps around', () => {
    expect(chartColor(CHART_COLORS.length)).toBe(CHART_COLORS[0])
  })

  it('the donut regroups the herd by sex and filters by type', async () => {
    render(
      <AnimalDonut
        animals={[
          { type: 'bovino', sex: 'hembra' },
          { type: 'bovino', sex: 'macho' },
          { type: 'ovino', sex: 'hembra' },
        ]}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Sexo' }))
    expect(screen.getByText('Hembra')).toBeInTheDocument()
    expect(screen.getByText('67%')).toBeInTheDocument()
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Especie' }))
    })
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Ovino' }))
    })
    expect(screen.getByText('100%')).toBeInTheDocument()
    expect(screen.queryByText('Macho')).toBeNull()
  })

  it('production chips pick the period and hide a product', () => {
    const now = todayInBogota()
    const { container } = render(
      <ProductionLineChart
        tall
        batches={[
          { date: now, product_type: 'leche', quantity: 5 },
          { date: now, product_type: 'huevo', quantity: 3 },
        ]}
      />,
    )
    expect(container.querySelector('.md\\:h-80')).not.toBeNull()
    expect(screen.getByRole('button', { name: '6 meses' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '12 meses' }))
    expect(screen.getByRole('button', { name: '12 meses' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Leche' }))
    fireEvent.click(screen.getByRole('button', { name: 'Huevos' }))
    expect(screen.getByText('Aquí verás los productos que elijas arriba.')).toBeInTheDocument()
  })
})
