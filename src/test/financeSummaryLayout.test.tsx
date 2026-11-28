import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { DonutChart } from '@/components/molecules/donut-chart'
import { KpiCard, KpiDistribution } from '@/components/molecules/kpi-card'
import { Icon } from '@/components/ui/icon'
import { SummaryTab } from '@/features/finance/SummaryTab'
import { fmtMoneyCompact } from '@/features/finance/format'
import type { FinanceSummary } from '@/features/finance/types'

const summary: FinanceSummary = {
  mes: 'octubre 2026',
  period_start: '2026-10-01',
  period_end: '2026-10-31',
  plan_level: 'semilla',
  ingresos_mes: 1000,
  ingresos_detalle: {},
  gastos_salud_mes: 100,
  utilidad_estimada: 900,
  valor_inventario: 500,
  valor_herramientas: 0,
  herramientas_aplica: false,
  valor_hato: -200,
  patrimonio_estimado: 300,
  caja: { cobros: 1_000, pagos: 400, neto: 600 },
  saldos: { por_cobrar: 200, por_pagar: 50 },
}

const card = (title: string) =>
  screen.getByRole('heading', { name: new RegExp(`^${title}`) }).closest('section')!

describe('Resumen layout', () => {
  it('puts the two donuts and the trend in one 3-column row on desktop', () => {
    render(<SummaryTab summary={summary} trend={<div>trend</div>} />)
    const grid = card('Gastos').parentElement!
    expect(grid).toBe(card('Ingresos').parentElement)
    expect(within(grid).getByText('trend')).toBeInTheDocument()
    expect(grid.className).toContain('md:grid-cols-2')
    expect(grid.className).toContain('lg:grid-cols-3')
  })

  it('puts the breakdown, the cash and the pending balances in one row', () => {
    render(<SummaryTab summary={summary} />)
    const grid = card('Desglose del resultado').parentElement!
    expect(card('Dinero que ya se movió').parentElement).toBe(grid)
    expect(card('Pagos pendientes').parentElement).toBe(grid)
    expect(grid.className).toContain('lg:grid-cols-3')
  })

  it('shows the equity in a soft amber card, beside its donut, numbers by sign', () => {
    render(<SummaryTab summary={summary} />)
    const equity = card('Patrimonio al día de hoy')
    expect(equity.className).toContain('bg-accent-50')
    const donut = card('En qué está el valor de tu finca')
    expect(donut.parentElement).toBe(equity.parentElement)
    expect(equity.parentElement!.className).toContain('md:grid-cols-2')
    const amount = (label: string) =>
      within(equity).getByText(label).parentElement!.lastElementChild!
    expect(amount('Inventario').className).toContain('text-success-foreground')
    expect(amount('Hato').className).toContain('text-destructive-900')
    expect(within(donut).getByText('Inventario')).toBeInTheDocument()
  })
})

describe('DonutChart size', () => {
  it('large grows the ring and its viewBox together, so the text keeps its size', () => {
    const { container } = render(
      <DonutChart size="large" slices={[{ name: 'a', value: 1 }]} total="1" totalLabel="x" />,
    )
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('viewBox')).toBe('0 0 230 230')
    expect(svg.parentElement!.className).toContain('w-60')
  })

  it('gives dashboard donuts half of a card from the container breakpoint', () => {
    const { container } = render(
      <DonutChart size="dashboard" slices={[{ name: 'a', value: 1 }]} total="1" totalLabel="x" />,
    )
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('viewBox')).toBe('0 0 168 168')
    expect(svg.parentElement!.className).toContain('@lg:w-full')
    expect(svg.parentElement!.parentElement!.className).toContain('@lg:grid-cols-2')
  })
})

describe('KpiCard tint', () => {
  it('turns the note of a tinted card white', () => {
    render(
      <KpiCard
        label="Ingresos"
        value="$ 10"
        icon={<Icon name="dollar-sign" size={20} />}
        status={{ kind: 'good', count: 10 }}
      >
        <KpiDistribution open label="x" empty={null} items={[]} note="Nota" />
      </KpiCard>,
    )
    expect(screen.getByText('Nota').className).toContain('bg-white')
    expect(screen.getByText('Nota').className).not.toContain('bg-info-100')
  })
})

describe('fmtMoneyCompact', () => {
  it('writes the amounts of the Finanzas donuts short', () => {
    expect(fmtMoneyCompact(17_480_000)).toBe('$17.5M')
    expect(fmtMoneyCompact(850_000)).toBe('$850K')
    expect(fmtMoneyCompact(950)).toBe('$950')
    expect(fmtMoneyCompact(-2_000_000)).toBe('-$2M')
  })
})
