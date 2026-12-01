import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { InfoCard } from '@/components/molecules/info-card'
import { KpiCard, KpiDistribution, KpiEmpty } from '@/components/molecules/kpi-card'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { SectionCard } from '@/components/molecules/section-card'
import { productionKpiProducts } from '@/features/dashboard/productionUnitsKpi'

const item = { key: 'a', label: 'Ingresos', count: '$10', value: 10, barClass: 'bg-success' }

describe('KpiCard colours', () => {
  it('turns the chips of a tinted card white, so they stand out', () => {
    render(
      <KpiCard
        label="Resultado"
        value="$10"
        icon={null}
        tone="success"
        tinted
        link={{ label: 'Ver', onClick: () => {} }}
      >
        <KpiDistribution open label="x" empty={<KpiEmpty>-</KpiEmpty>} items={[item]} />
      </KpiCard>,
    )
    expect(screen.getByText('Ingresos').closest('span[class*="rounded-pill"]')).toHaveClass(
      'bg-white',
    )
  })

  it('keeps the chip colour on a white card', () => {
    render(
      <KpiCard
        label="Insumos"
        value="3"
        icon={null}
        tone="neutral"
        link={{ label: 'Ver', onClick: () => {} }}
      >
        <KpiDistribution open label="x" empty={<KpiEmpty>-</KpiEmpty>} items={[item]} />
      </KpiCard>,
    )
    const chip = screen.getByText('Ingresos').closest('span[class*="rounded-pill"]')
    expect(chip).toHaveClass('bg-success-100')
    expect(chip).not.toHaveClass('bg-white')
  })

  it('colours the figure of a white card by its direction', () => {
    render(
      <KpiCard label="Variación" value="-8%" icon={null} tone="neutral" valueTone="negative" />,
    )
    expect(screen.getByText('-8%')).toHaveClass('text-destructive-900')
  })

  it('uses the idle chip when there is no data and switches to tone colour when tinted', () => {
    const { rerender } = render(
      <KpiCard
        label="Stock crítico"
        value="0"
        icon={<span data-testid="kpi-icon" />}
        status={{ kind: 'alert', count: 0 }}
      />,
    )
    const chipEmpty = screen.getByTestId('kpi-icon').parentElement
    expect(chipEmpty).toHaveClass('bg-idle-100', 'text-idle-foreground')

    rerender(
      <KpiCard
        label="Stock crítico"
        value="3"
        icon={<span data-testid="kpi-icon" />}
        status={{ kind: 'alert', count: 3 }}
      />,
    )
    const chipAlert = screen.getByTestId('kpi-icon').parentElement
    expect(chipAlert).toHaveClass('bg-white', 'text-destructive-900')
  })
})

describe('SummaryCards controlled', () => {
  it('reports the toggle to the page that owns the state', () => {
    const onOpenChange = vi.fn()
    render(
      <SummaryCards open={false} onOpenChange={onOpenChange}>
        {(open) => <span>{open ? 'abierto' : 'cerrado'}</span>}
      </SummaryCards>,
    )
    expect(screen.getByText('cerrado')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Ver resumen/ }))
    expect(onOpenChange).toHaveBeenCalledWith(true)
  })
})

describe('productionKpiProducts', () => {
  it('counts the batches of each line of the month', () => {
    const rows = productionKpiProducts(
      [
        { date: '2026-11-02', product_type: 'leche', quantity: 100, unit: 'L' },
        { date: '2026-11-05', product_type: 'leche', quantity: 50, unit: 'L' },
        { date: '2026-11-03', product_type: 'huevos', quantity: 30, unit: 'unidades' },
        { date: '2026-10-30', product_type: 'leche', quantity: 99, unit: 'L' },
      ],
      '2026-11-14',
    )
    expect(rows.map((r) => [r.label, r.total, r.lots])).toEqual([
      ['Leche', 150, 2],
      ['Huevos', 30, 1],
    ])
  })
})

describe('KpiDistribution chip cap', () => {
  const many = Array.from({ length: 13 }, (_, i) => ({
    key: `k${i}`,
    label: `Tipo ${i}`,
    count: i + 1,
    value: i + 1,
  }))

  it('shows ten chips and folds the rest into one', () => {
    render(<KpiDistribution open label="x" empty={null} items={many} />)
    expect(screen.getByText('Tipo 9')).toBeInTheDocument()
    expect(screen.queryByText('Tipo 10')).toBeNull()
    expect(screen.getByText('y 3 más')).toBeInTheDocument()
  })

  it('takes a lower cap', () => {
    render(<KpiDistribution open label="x" empty={null} items={many} max={3} />)
    expect(screen.getByText('y 10 más')).toBeInTheDocument()
  })

  it('needs no extra chip when everything fits', () => {
    render(<KpiDistribution open label="x" empty={null} items={many.slice(0, 4)} />)
    expect(screen.queryByText(/más$/)).toBeNull()
  })
})

describe('base card sizing', () => {
  it('a KPI card is as tall as its content, with a minimum', () => {
    const { container } = render(<KpiCard label="Insumos" value="3" icon={null} />)
    expect(container.firstChild).toHaveClass('h-fit', 'min-h-36')
  })

  it('a section card is as tall as its content, with a minimum', () => {
    const { container } = render(<SectionCard title="Stock bajo" />)
    expect(container.firstChild).toHaveClass('h-fit', 'min-h-64')
  })

  it('a section card with something to watch turns yellow', () => {
    const { container } = render(<SectionCard title="Stock bajo" tone="warning" />)
    expect(container.firstChild).toHaveClass('border-warning-300')
    expect(screen.getByText('Stock bajo')).toHaveClass('text-warning-foreground')
  })
})

describe('KpiDistribution bar colours', () => {
  it('keeps state colours and gives every category the next categorical colour', () => {
    render(
      <KpiDistribution
        open
        label="Partes"
        empty={null}
        items={[
          { key: 'a', label: 'A', count: 1, value: 1, barClass: 'bg-success' },
          { key: 'b', label: 'B', count: 1, value: 1, barClass: 'bg-primary' },
          { key: 'c', label: 'C', count: 1, value: 1 },
          { key: 'd', label: 'D', count: 1, value: 1, barClass: 'bg-muted-foreground' },
          { key: 'e', label: 'E', count: 1, value: 1, barClass: 'bg-danger' },
        ]}
      />,
    )
    const parts = [...screen.getByRole('img', { name: 'Partes' }).children].map((el) =>
      [...el.classList].find((c) => c.startsWith('bg-')),
    )
    expect(parts).toEqual(['bg-success', 'bg-cat-1', 'bg-cat-2', 'bg-idle-300', 'bg-destructive'])
    // The chip always matches its segment.
    expect(screen.getByText('B').closest('span.rounded-pill')).toHaveClass('bg-cat-1-100')
  })
})

describe('InfoCard inside KpiCard', () => {
  it('turns white inside a tinted KPI card and stays blue inside a white one', () => {
    const { rerender } = render(
      <KpiCard label="Ingresos" value="$100" icon={null} status={{ kind: 'good', count: 100 }}>
        <InfoCard lead="Explicación" />
      </KpiCard>,
    )
    expect(screen.getByText('Explicación').closest('div.rounded-lg')).toHaveClass('bg-white')

    rerender(
      <KpiCard label="Ingresos" value="$0" icon={null} status={{ kind: 'good', count: 0 }}>
        <InfoCard lead="Explicación" />
      </KpiCard>,
    )
    expect(screen.getByText('Explicación').closest('div.rounded-lg')).toHaveClass('bg-info-100')
  })
})
