import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
}))

import { fetchWithAuth } from '@/services/auth'
import { LoteCostsTab } from '@/features/finance/LoteCostsTab'
import { StatementsTab } from '@/features/finance/StatementsTab'
import type { BackendLoteCost, BackendStatement } from '@/features/finance/types'

const ENTERPRISE_ROW: BackendStatement = {
  id: 'stmt-ent',
  period_start: '2026-09-01',
  period_end: '2026-09-30',
  period_type: 'mensual',
  plan_level: 'enterprise',
  revenue_total: '500000.00',
  revenue_by_product: {},
  health_expenses: '0.00',
  expenses_total: '80000.00',
  net_profit: '420000.00',
  inventory_value: '0.00',
  tools_value: '0.00',
  livestock_value: '0.00',
  estimated_equity: '0.00',
  supply_expenses: '0.00',
  production_costs: '0.00',
  tool_expenses: '0.00',
  fixed_costs: '0.00',
  variable_costs: '0.00',
  loss_total: '80000.00',
  is_closed: false,
  generated_at: '2026-09-24T12:00:00Z',
}

// What a backend that still trims by the current plan returns for a row
// generated back when the tenant was on Semilla: every line, at 0.
const OLD_SEMILLA_ROW: BackendStatement = {
  ...ENTERPRISE_ROW,
  id: 'stmt-old',
  period_start: '2026-07-01',
  period_end: '2026-07-31',
  plan_level: 'semilla',
  loss_total: '0.00',
}

/** What the list endpoints answer: the hooks read the first page from `fetchWithAuth`. */
function listOf(rows: unknown[]): Response {
  return { ok: true, status: 200, json: async () => ({ results: rows, next: null }) } as Response
}

beforeEach(() => {
  vi.mocked(fetchWithAuth).mockResolvedValue(listOf([]))
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('StatementsTab', () => {
  it('shows fixed and variable costs after the total, as a split of it', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(listOf([ENTERPRISE_ROW]))
    render(<StatementsTab planLevel="enterprise" />)

    const fixed = (await screen.findByText('De ellos, costos fijos')).parentElement!
    expect(fixed).toHaveTextContent('$')
    expect(screen.getByText('De ellos, costos variables')).toBeInTheDocument()
    expect(screen.queryByText(/en desarrollo/i)).not.toBeInTheDocument()
    const losses = screen
      .getAllByText('Pérdidas')
      .find((element) => element.parentElement?.textContent?.includes('80.000'))
    expect(losses?.parentElement).toHaveTextContent('80.000')
  })

  it('hides the lines an older-plan row never computed and says why', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(listOf([OLD_SEMILLA_ROW]))
    render(<StatementsTab planLevel="enterprise" />)

    expect(await screen.findByRole('heading', { name: 'Gastos del período' })).toBeInTheDocument()
    expect(screen.queryByText('Insumos (compras)')).not.toBeInTheDocument()
    expect(screen.queryByText('De ellos, costos fijos')).not.toBeInTheDocument()
    expect(screen.queryByText('Pérdidas')).not.toBeInTheDocument()
    expect(screen.getByText(/se generó con el plan Semilla/)).toBeInTheDocument()
  })

  it('does not explain rows generated on the plan the tenant is on', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(listOf([{ ...OLD_SEMILLA_ROW, id: 's' }]))
    render(<StatementsTab planLevel="semilla" />)

    expect(await screen.findByRole('heading', { name: 'Gastos del período' })).toBeInTheDocument()
    expect(screen.queryByText(/se generó con el plan/)).not.toBeInTheDocument()
  })

  it('places Resultado, Gastos and Patrimonio cards in a responsive 3-column grid', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(listOf([ENTERPRISE_ROW]))
    render(<StatementsTab planLevel="enterprise" />)

    const resultadoCard = (
      await screen.findByRole('heading', { name: 'Resultado del período' })
    ).closest('section')
    const gastosCard = screen
      .getByRole('heading', { name: 'Gastos del período' })
      .closest('section')
    const patrimonioCard = screen
      .getByRole('heading', { name: 'Patrimonio al día de hoy' })
      .closest('section')

    expect(resultadoCard).not.toBeNull()
    expect(gastosCard).not.toBeNull()
    expect(patrimonioCard).not.toBeNull()

    const grid = resultadoCard!.parentElement
    expect(grid).toBe(gastosCard!.parentElement)
    expect(grid).toBe(patrimonioCard!.parentElement)
    expect(grid).toHaveClass('grid', 'grid-cols-1', 'md:grid-cols-2', 'lg:grid-cols-3')
  })
})

describe('LoteCostsTab', () => {
  const COST: BackendLoteCost = {
    id: 'lc-1',
    batch: 'b-1',
    batch_code: 'LOTE-001',
    product_type: 'leche',
    supplies_cost: '150000.00',
    labor_cost: '0.00',
    health_cost: '0.00',
    other_cost: '0.00',
    total_cost: '150000.00',
    revenue: '100000.00',
    margin: '-50000.00',
    margin_pct: '-50.00',
    is_over_budget: true,
    computed_at: '2026-09-24T12:00:00Z',
  }

  it('says the cost counts the supplies, the linked labor and expenses and the extra cost', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(listOf([COST]))
    render(<LoteCostsTab />)

    // The batch is named in the table and in the cost summary above it.
    expect((await screen.findAllByText('LOTE-001')).length).toBeGreaterThan(0)
    expect(
      screen.getByText(/suma los insumos que consumió el lote/, { exact: false }),
    ).toBeInTheDocument()
    expect(screen.getByText('Costo total')).toBeInTheDocument()
    expect(screen.getByText('Otros costos')).toBeInTheDocument()
    expect(screen.getByText('Sobrecosto')).toBeInTheDocument()
  })

  it('keeps the clarification when there is nothing to list yet', async () => {
    render(<LoteCostsTab />)
    expect((await screen.findAllByText('Sin lotes en este mes')).length).toBeGreaterThan(0)
    expect(
      screen.getByText('Cuando registres lotes de producción, su costo aparecerá aquí.'),
    ).toBeInTheDocument()
    expect(screen.getByText(/suma los insumos que consumió el lote/)).toBeInTheDocument()
  })
})
