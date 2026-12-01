import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { KpiCard } from '@/components/molecules/kpi-card'
import { kpiSub } from '@/features/dashboard/kpiSub'

const EMPTY = '(No hay registros en Insumos)'

const Card = ({ count, ...props }: ReturnType<typeof kpiSub> & { count: number }) => (
  <KpiCard label="Insumos" value={String(count)} icon={null} density="compact" {...props} />
)

describe('kpiSub (Panel KPI subtitle)', () => {
  it('marks the line empty when there are no records', () => {
    expect(kpiSub(0, 'Sin insumos registrados', 'ítem en stock', 'ítems en stock')).toEqual({
      sub: 'Sin insumos registrados',
      subEmpty: true,
    })
  })

  it('picks singular or plural once there are records', () => {
    expect(kpiSub(1, 'Sin insumos', 'ítem en stock', 'ítems en stock').sub).toBe('ítem en stock')
    expect(kpiSub(3, 'Sin insumos', 'ítem en stock', 'ítems en stock').sub).toBe('ítems en stock')
  })

  it('reads "nothing registered" from the module total when the figure is a subset', () => {
    expect(kpiSub(0, 'Sin insumos', 'insumo requiere', 'insumos requieren', 0).subEmpty).toBe(true)
    expect(kpiSub(0, 'Sin insumos', 'insumo requiere', 'insumos requieren', 12)).toEqual({
      sub: 'insumos requieren',
      subEmpty: false,
    })
  })

  it('uses the one description for every count when no plural is given', () => {
    expect(kpiSub(5, 'Sin animales registrados', 'con buena salud').sub).toBe('con buena salud')
  })
})

describe('KpiCard subtitle', () => {
  it('says the module has no records, italic and dimmed, when the count is 0', () => {
    render(<Card count={0} {...kpiSub(0, 'Sin insumos', 'ítem en stock', 'ítems en stock')} />)
    expect(screen.getByText(EMPTY)).toHaveClass('italic', 'opacity-70')
  })

  it('switches to the description once there are records', () => {
    const { rerender } = render(
      <Card count={1} {...kpiSub(1, 'Sin insumos', 'ítem en stock', 'ítems en stock')} />,
    )
    expect(screen.getByText('ítem en stock')).toBeInTheDocument()
    rerender(<Card count={3} {...kpiSub(3, 'Sin insumos', 'ítem en stock', 'ítems en stock')} />)
    expect(screen.getByText('ítems en stock')).toBeInTheDocument()
    expect(screen.queryByText(EMPTY)).toBeNull()
  })

  it('keeps empty italic text gray regardless of tone, and applies tone color once populated', () => {
    const { rerender } = render(
      <KpiCard
        label="Insumos"
        value="0"
        icon={null}
        density="compact"
        tone="info"
        {...kpiSub(0, 'Sin insumos registrados', 'registrado', 'registrados')}
      />,
    )
    const empty = screen.getByText(EMPTY)
    expect(empty).toHaveClass('text-muted-foreground', 'italic', 'opacity-70')
    expect(empty).not.toHaveClass('text-info-foreground')

    rerender(
      <KpiCard
        label="Insumos"
        value="2"
        icon={null}
        density="compact"
        tone="info"
        {...kpiSub(2, 'Sin insumos registrados', 'registrado', 'registrados')}
      />,
    )
    const filled = screen.getByText('registrados')
    expect(filled).toHaveClass('text-info-foreground')
    expect(filled).not.toHaveClass('italic')
  })
})
