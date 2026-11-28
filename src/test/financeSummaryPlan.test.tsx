import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SummaryTab } from '@/features/finance/SummaryTab'
import { CalcExplainer } from '@/features/finance/CalcExplainer'
import { explain, splitEntriesByPlan } from '@/features/finance/calculationGuide'
import type { FinanceSummary } from '@/features/finance/types'

/** The amber card of today's equity (its rows, not the donut beside it). */
const equityCard = () =>
  within(screen.getByRole('heading', { name: 'Patrimonio al día de hoy' }).closest('section')!)

const base: FinanceSummary = {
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
  valor_hato: 200,
  patrimonio_estimado: 700,
}

describe('SummaryTab plan gating', () => {
  it('hides the tools value on Semilla and shows the total the backend sends', () => {
    render(<SummaryTab summary={base} />)
    expect(screen.queryByText('Equipos')).toBeNull()
    // The backend already leaves tools out of the equity: 500 + 200 = 700.
    expect(equityCard().getAllByText(/700/)).toHaveLength(1)
  })

  it('shows the tools value on Profesional', () => {
    render(
      <SummaryTab
        summary={{
          ...base,
          plan_level: 'profesional',
          herramientas_aplica: true,
          valor_herramientas: 300,
          patrimonio_estimado: 1000,
          gastos: { salud: 1, insumos: 1, produccion: 1, herramientas: 1, total: 4 },
        }}
      />,
    )
    expect(equityCard().getByText('Equipos')).toBeInTheDocument()
  })

  it('shows cash and pending balances only when they have an amount', () => {
    const { rerender } = render(
      <SummaryTab
        summary={{
          ...base,
          caja: { cobros: 0, pagos: 0, neto: 0 },
          saldos: { por_cobrar: 0, por_pagar: 0 },
        }}
      />,
    )
    expect(screen.queryByText('Dinero que ya se movió')).toBeNull()
    expect(screen.queryByText('Pagos pendientes')).toBeNull()

    rerender(
      <SummaryTab
        summary={{
          ...base,
          caja: { cobros: 1_000, pagos: 400, neto: 600 },
          saldos: { por_cobrar: 200, por_pagar: 50 },
        }}
      />,
    )
    expect(screen.getByText('Dinero que ya se movió de este mes')).toBeInTheDocument()
    expect(screen.getByText('Pagos pendientes')).toBeInTheDocument()
    expect(screen.getByText('Cobrado')).toBeInTheDocument()
    expect(screen.getByText('Debes')).toBeInTheDocument()
  })
})

describe('calculation guide', () => {
  it('lists tools only from Profesional', () => {
    expect(splitEntriesByPlan('semilla').included.some((e) => e.key === 'herramientas')).toBe(false)
    expect(splitEntriesByPlan('profesional').included.some((e) => e.key === 'herramientas')).toBe(
      true,
    )
    expect(splitEntriesByPlan('enterprise').locked).toHaveLength(0)
  })

  it('narrows the text of a value to the plan', () => {
    const semilla = explain('patrimonio', 'semilla')
    expect(semilla?.formula).not.toMatch(/herramientas/i)
    expect(semilla?.sources).not.toMatch(/herramientas/i)
    expect(explain('patrimonio', 'profesional')?.formula).toMatch(/herramientas/i)
    expect(explain('gastos-total', 'semilla')?.formula).not.toMatch(/pérdidas/)
    expect(explain('gastos-total', 'semilla')?.formula).toMatch(/personal/)
    expect(explain('gastos-total', 'enterprise')?.formula).toMatch(/pérdidas/)
    expect(explain('nope', 'semilla')).toBeNull()
  })
})

describe('CalcExplainer', () => {
  it('toggles a panel linked by aria-controls', async () => {
    const user = userEvent.setup()
    render(<CalcExplainer items={[explain('ingresos', 'semilla')]} />)
    const btn = screen.getByRole('button', { name: /¿Cómo se calcula\?/ })
    expect(btn).toHaveAttribute('aria-expanded', 'false')
    const panel = document.getElementById(btn.getAttribute('aria-controls') ?? '')
    expect(panel).not.toBeNull()
    expect(panel).toHaveAttribute('inert')
    await user.click(btn)
    expect(btn).toHaveAttribute('aria-expanded', 'true')
    expect(panel).not.toHaveAttribute('inert')
    expect(screen.getByText(/valor de venta de los animales dados de baja/)).toBeInTheDocument()
    await user.keyboard('{Enter}')
    expect(btn).toHaveAttribute('aria-expanded', 'false')
  })
})

describe('SummaryTab explanations', () => {
  it('puts a dropdown in each card and keeps tools out of Semilla', async () => {
    const user = userEvent.setup()
    render(<SummaryTab summary={base} />)
    // Three main figures plus one explanation per secondary section.
    expect(screen.getAllByRole('button', { name: /¿Cómo se calcula\?/ })).toHaveLength(5)
    expect(screen.queryByText(/herramientas/i)).toBeNull()
    await user.click(screen.getAllByRole('button', { name: /¿Cómo se calcula\?/ })[2])
    expect(screen.getAllByText(/ingresos del período - total gastos del período/)).not.toHaveLength(
      0,
    )
    expect(screen.getAllByText(/No es la caja/)).not.toHaveLength(0)
  })

  it('explains the tools value on Profesional', () => {
    render(
      <SummaryTab
        summary={{
          ...base,
          plan_level: 'profesional',
          herramientas_aplica: true,
          valor_herramientas: 300,
          gastos: { salud: 1, insumos: 1, produccion: 1, herramientas: 1, total: 4 },
        }}
      />,
    )
    expect(screen.getByText(/costo de adquisición de cada herramienta/)).toBeInTheDocument()
  })

  it('uses the formula the backend serves in calculo when the entry has no plan note', () => {
    const calculo = { ingresos_mes: { label: 'Ingresos del mes', formula: 'Texto del servidor.' } }
    expect(explain('ingresos', 'semilla', calculo)?.formula).toBe('Texto del servidor.')
    // calculo has no utilidad here, so its own wording stays.
    expect(explain('utilidad', 'semilla', calculo)?.formula).toMatch(/total gastos/)
    expect(explain('ingresos', 'semilla')?.formula).toMatch(/precio unitario/)
  })
})

describe('statement mapper tools_applicable', () => {
  it('hides tools on a Semilla row without tools_value', async () => {
    const { statementFromBackend } = await import('@/features/finance/financeService')
    const row = statementFromBackend({
      id: '1',
      period_start: '2026-09-01',
      period_end: '2026-09-30',
      period_type: 'mensual',
      plan_level: 'semilla',
      revenue_total: '10',
      revenue_by_product: {},
      health_expenses: '1',
      expenses_total: '1',
      net_profit: '9',
      inventory_value: '5',
      livestock_value: '5',
      estimated_equity: '10',
      tools_applicable: false,
      is_closed: false,
      generated_at: '2026-10-01T00:00:00Z',
    })
    expect(row.toolsApplicable).toBe(false)
    expect(row.toolsValue).toBe(0)
  })
})
