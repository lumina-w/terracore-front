import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { KpiCard } from '@/components/molecules/kpi-card'
import { kpiSub } from '@/features/dashboard/kpiSub'

const Card = (props: ReturnType<typeof kpiSub>) => (
  <KpiCard label="Insumos" value="0" icon={null} density="compact" {...props} />
)

describe('kpiSub (Panel KPI subtitle)', () => {
  it('says there is nothing yet, italic and dimmed, when the count is 0', () => {
    render(<Card {...kpiSub(0, 'Sin insumos registrados', 'ítem en stock', 'ítems en stock')} />)
    const empty = screen.getByText('Sin insumos registrados')
    expect(empty).toHaveClass('italic', 'opacity-70')
  })

  it('switches to the description once there are records', () => {
    const { rerender } = render(
      <Card {...kpiSub(1, 'Sin insumos', 'ítem en stock', 'ítems en stock')} />,
    )
    expect(screen.getByText('ítem en stock')).toBeInTheDocument()
    rerender(<Card {...kpiSub(3, 'Sin insumos', 'ítem en stock', 'ítems en stock')} />)
    expect(screen.getByText('ítems en stock')).toBeInTheDocument()
    expect(screen.queryByText('Sin insumos')).toBeNull()
  })

  it('reads "nothing registered" from the module total when the figure is a subset', () => {
    const { rerender } = render(
      <Card {...kpiSub(0, 'Sin insumos registrados', 'insumo requiere', 'insumos requieren', 0)} />,
    )
    expect(screen.getByText('Sin insumos registrados')).toBeInTheDocument()
    // 0 critical out of 12 supplies: the description, never "nothing registered".
    rerender(
      <Card
        {...kpiSub(0, 'Sin insumos registrados', 'insumo requiere', 'insumos requieren', 12)}
      />,
    )
    expect(screen.queryByText('Sin insumos registrados')).toBeNull()
    expect(screen.getByText('insumos requieren')).toBeInTheDocument()
  })

  it('uses the one description for every count when no plural is given', () => {
    render(<Card {...kpiSub(5, 'Sin animales registrados', 'con buena salud')} />)
    expect(screen.getByText('con buena salud')).toBeInTheDocument()
  })
})
