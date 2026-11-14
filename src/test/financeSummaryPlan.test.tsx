import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SummaryTab } from '@/features/finance/SummaryTab'
import { CalcExplainer } from '@/features/finance/CalcExplainer'
import { explain, splitEntriesByPlan } from '@/features/finance/calculationGuide'
import type { FinanceSummary } from '@/features/finance/types'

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
    expect(screen.queryByText('Valor herramientas')).toBeNull()
    // The backend already leaves tools out of the equity: 500 + 200 = 700.
    expect(screen.getAllByText(/700/)).toHaveLength(2)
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
    expect(screen.getByText('Valor herramientas')).toBeInTheDocument()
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
    // 3 KPIs + the Patrimonio card + patrimonio rows (inventario, hato, total)
    expect(screen.getAllByRole('button', { name: /¿Cómo se calcula\?/ })).toHaveLength(7)
    expect(screen.queryByText(/herramientas/i)).toBeNull()
    await user.click(screen.getAllByRole('button', { name: /¿Cómo se calcula\?/ })[2])
    expect(screen.getByText(/ingresos del período - total gastos del período/)).toBeInTheDocument()
    expect(screen.getByText(/No es la caja/)).toBeInTheDocument()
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
