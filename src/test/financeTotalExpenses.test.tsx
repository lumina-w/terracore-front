import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SummaryTab } from '@/features/finance/SummaryTab'
import type { FinanceSummary } from '@/features/finance/types'

// Backend: finance/services.py build_statement_data adds `loss_total` (Enterprise
// only) into `expenses_total`, and finance/views.py FinanceSummaryView serves that
// as `gastos.total`. The four lines of `gastos` therefore do not add up to the
// total in Enterprise: the difference is `perdidas`, shown in its own card.
const SUMMARY: FinanceSummary = {
  mes: 'julio 2026',
  period_start: '2026-07-01',
  period_end: '2026-07-31',
  plan_level: 'semilla',
  ingresos_mes: 500_000,
  ingresos_detalle: { leche: 500_000 },
  gastos_salud_mes: 100_000,
  utilidad_estimada: 45_000,
  valor_inventario: 10_000,
  valor_herramientas: 20_000,
  valor_hato: 70_000,
  patrimonio_estimado: 100_000,
}

const LINES = { salud: 100_000, insumos: 200_000, produccion: 50_000, herramientas: 25_000 }

const PROFESIONAL: FinanceSummary = {
  ...SUMMARY,
  plan_level: 'profesional',
  gastos: { ...LINES, total: 375_000 },
}

const ENTERPRISE: FinanceSummary = {
  ...SUMMARY,
  plan_level: 'enterprise',
  gastos: { ...LINES, total: 455_000 }, // 375.000 of lines + 80.000 of losses
  costos_fijos: 0,
  costos_variables: 0,
  perdidas: 80_000,
}

const INCLUDES_LOSSES = /Las pérdidas ya están incluidas en este total: no se suman otra vez/

describe('SummaryTab total expenses in Enterprise', () => {
  it('says under "Total gastos" that the losses are already inside and how much they are', () => {
    render(<SummaryTab summary={ENTERPRISE} />)

    const total = screen.getByText('Total gastos').parentElement!
    expect(total).toHaveTextContent('455.000')

    const hint = screen.getByText(INCLUDES_LOSSES)
    expect(hint).toHaveTextContent('Suma las cuatro líneas de arriba más las pérdidas del período')
    expect(hint).toHaveTextContent('80.000')
    // Same block as the total, so it reads as its caption.
    expect(hint.parentElement).toContainElement(total)
  })

  it('tells the losses card that they are already counted in the total', () => {
    render(<SummaryTab summary={ENTERPRISE} />)

    const hint = screen.getByText(/Ya están incluidas en el total de gastos de arriba/)
    expect(hint).toHaveTextContent('no se suman otra vez')
    expect(hint.parentElement).toContainElement(screen.getByText('Pérdidas'))
    // The losses keep their own amount.
    expect(screen.getByText('Pérdidas').parentElement).toHaveTextContent('80.000')
  })

  it('shows the note with $0 of losses too, since the total still includes that line', () => {
    render(<SummaryTab summary={{ ...ENTERPRISE, perdidas: 0 }} />)
    expect(screen.getByText(INCLUDES_LOSSES)).toHaveTextContent('$ 0')
  })

  it('does not touch the fixed and variable costs "En desarrollo" notice', () => {
    render(<SummaryTab summary={ENTERPRISE} />)
    expect(screen.getByText('Costos fijos').parentElement).toHaveTextContent('En desarrollo')
    expect(screen.getByText('Costos variables').parentElement).toHaveTextContent('En desarrollo')
    expect(screen.getByText(/costos fijos y variables están en desarrollo/)).toBeInTheDocument()
  })
})

describe('SummaryTab total expenses below Enterprise', () => {
  it('profesional shows the total without any loss clarification', () => {
    render(<SummaryTab summary={PROFESIONAL} />)

    expect(screen.getByText('Total gastos').parentElement).toHaveTextContent('375.000')
    expect(screen.queryByText(/pérdidas/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/no se suman otra vez/)).not.toBeInTheDocument()
  })

  it('semilla has neither the total nor the clarification', () => {
    render(<SummaryTab summary={SUMMARY} />)

    expect(screen.queryByText('Total gastos')).not.toBeInTheDocument()
    expect(screen.queryByText(/no se suman otra vez/)).not.toBeInTheDocument()
  })
})
