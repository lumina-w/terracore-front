import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { resolveActiveTab, visibleFinanceTabs, type FinanceTabKey } from '@/features/finance/tabs'
import {
  loteCostFromBackend,
  purchaseFromBackend,
  purchaseItemsTotal,
  purchaseToBackend,
  statementFromBackend,
} from '@/features/finance/financeService'
import { SummaryTab } from '@/features/finance/SummaryTab'
import type {
  BackendLoteCost,
  BackendPurchase,
  BackendStatement,
  FinancePlanLevel,
  FinanceSummary,
} from '@/features/finance/types'

// ── Tab gating ────────────────────────────────────────────────────────────────

const keys = (level: FinancePlanLevel) => visibleFinanceTabs(level).map((t) => t.key)

describe('finance tabs by plan level', () => {
  const SEMILLA = ['resumen', 'ventas', 'gastos', 'personal', 'historico', 'rentabilidad']
  const PROFESIONAL = [
    'resumen',
    'ventas',
    'gastos',
    'compras',
    'proveedores',
    'personal',
    'historico',
    'rentabilidad',
  ]

  it('semilla gets the money records, the history, the profitability and its guide', () => {
    expect(keys('semilla')).toEqual([...SEMILLA, 'recursos'])
  })

  it('profesional adds purchases and suppliers', () => {
    expect(keys('profesional')).toEqual(PROFESIONAL)
  })

  it('enterprise adds losses', () => {
    expect(keys('enterprise')).toEqual([...PROFESIONAL, 'perdidas'])
  })

  it('falls back to the summary when the requested tab is above the plan', () => {
    expect(resolveActiveTab('semilla', 'perdidas')).toBe('resumen')
    expect(resolveActiveTab('profesional', 'perdidas')).toBe('resumen')
    expect(resolveActiveTab('semilla', 'compras')).toBe('resumen')
    expect(resolveActiveTab('semilla', 'proveedores')).toBe('resumen')
    expect(resolveActiveTab('profesional', 'compras')).toBe('compras')
    expect(resolveActiveTab('enterprise', 'perdidas')).toBe('perdidas')
  })

  it('keeps every tab reachable from some plan', () => {
    const levels: FinancePlanLevel[] = ['semilla', 'profesional', 'enterprise']
    const reachable = new Set<FinanceTabKey>(levels.flatMap(keys))
    expect(reachable.size).toBe(10)
  })
})

// ── Summary blocks ────────────────────────────────────────────────────────────

const BASE_SUMMARY: FinanceSummary = {
  mes: 'julio 2026',
  period_start: '2026-07-01',
  period_end: '2026-07-31',
  plan_level: 'semilla',
  ingresos_mes: 500_000,
  ingresos_detalle: { leche: 500_000 },
  gastos_salud_mes: 100_000,
  utilidad_estimada: 400_000,
  valor_inventario: 10_000,
  valor_herramientas: 20_000,
  valor_hato: 70_000,
  patrimonio_estimado: 100_000,
}

const GASTOS = {
  salud: 100_000,
  insumos: 200_000,
  produccion: 50_000,
  herramientas: 25_000,
  total: 375_000,
}

describe('SummaryTab plan gating', () => {
  it('semilla sees neither the expense breakdown nor the enterprise block', () => {
    render(<SummaryTab summary={BASE_SUMMARY} />)
    expect(screen.getByText('Patrimonio estimado')).toBeInTheDocument()
    expect(screen.queryByText('Gastos detallados')).not.toBeInTheDocument()
    expect(screen.queryByText('Estructura de costos y pérdidas')).not.toBeInTheDocument()
  })

  it('profesional sees the expense breakdown only', () => {
    render(<SummaryTab summary={{ ...BASE_SUMMARY, plan_level: 'profesional', gastos: GASTOS }} />)
    expect(screen.getByText('Gastos detallados')).toBeInTheDocument()
    expect(screen.queryByText('Estructura de costos y pérdidas')).not.toBeInTheDocument()
  })

  it('enterprise sees the expense breakdown and the cost/loss block', () => {
    render(
      <SummaryTab
        summary={{
          ...BASE_SUMMARY,
          plan_level: 'enterprise',
          gastos: GASTOS,
          costos_fijos: 0,
          costos_variables: 0,
          perdidas: 80_000,
        }}
      />,
    )
    expect(screen.getByText('Gastos detallados')).toBeInTheDocument()
    expect(screen.getByText('Estructura de costos y pérdidas')).toBeInTheDocument()
    expect(screen.getByText('Pérdidas')).toBeInTheDocument()
  })

  it('flags fixed and variable costs as not computed instead of showing $0', () => {
    render(
      <SummaryTab
        summary={{
          ...BASE_SUMMARY,
          plan_level: 'enterprise',
          gastos: GASTOS,
          costos_fijos: 0,
          costos_variables: 0,
          perdidas: 80_000,
        }}
      />,
    )
    const fixed = screen.getByText('Costos fijos').parentElement!
    const variable = screen.getByText('Costos variables').parentElement!
    expect(fixed).toHaveTextContent('En desarrollo')
    expect(variable).toHaveTextContent('En desarrollo')
    expect(fixed).not.toHaveTextContent('$')
    expect(variable).not.toHaveTextContent('$')
    expect(screen.getByText(/costos fijos y variables están en desarrollo/)).toBeInTheDocument()
    // Losses are real data and keep their amount.
    expect(screen.getByText('Pérdidas').parentElement).toHaveTextContent('80.000')
  })

  it('shows the total patrimonio the backend computed, not a client-side sum', () => {
    render(
      <SummaryTab
        summary={{ ...BASE_SUMMARY, plan_level: 'profesional', patrimonio_estimado: 123_456 }}
      />,
    )
    // The Patrimonio card on top and the total row of its detail card.
    expect(screen.getAllByText(/123\.456/)).toHaveLength(2)
  })

  it('labels income rows with the production product names', () => {
    render(<SummaryTab summary={{ ...BASE_SUMMARY, ingresos_detalle: { huevo: 1000 } }} />)
    expect(screen.getByText('Huevos')).toBeInTheDocument()
  })
})

// ── Mappers ───────────────────────────────────────────────────────────────────

const SEMILLA_STATEMENT: BackendStatement = {
  id: 'stmt-1',
  period_start: '2026-07-01',
  period_end: '2026-07-31',
  period_type: 'mensual',
  plan_level: 'semilla',
  revenue_total: '500000.00',
  revenue_by_product: { leche: '500000.00' },
  health_expenses: '100000.00',
  expenses_total: '100000.00',
  net_profit: '400000.00',
  inventory_value: '10000.00',
  tools_value: '20000.00',
  livestock_value: '70000.00',
  estimated_equity: '100000.00',
  is_closed: false,
  generated_at: '2026-07-24T12:00:00Z',
}

describe('statementFromBackend', () => {
  it('keeps plan-trimmed fields null instead of zero', () => {
    const stmt = statementFromBackend(SEMILLA_STATEMENT)
    expect(stmt.revenueTotal).toBe(500_000)
    expect(stmt.revenueByProduct).toEqual({ leche: 500_000 })
    // Supply and production costs are in every plan now; an old row shows 0 in the
    // categories that did not exist when it was generated.
    expect(stmt.supplyExpenses).toBe(0)
    expect(stmt.animalExpenses).toBe(0)
    expect(stmt.cropExpenses).toBe(0)
    expect(stmt.animalSales).toBe(0)
    expect(stmt.toolExpenses).toBeNull()
    expect(stmt.fixedCosts).toBeNull()
    expect(stmt.lossTotal).toBeNull()
  })

  it('reads the new categories of a statement that has them', () => {
    const stmt = statementFromBackend({
      ...SEMILLA_STATEMENT,
      animal_expenses: '1200000.00',
      crop_expenses: '450000.50',
      animal_sales: '3000000.00',
      supply_expenses: '90000.00',
      production_costs: '15000.00',
    })
    expect(stmt).toMatchObject({
      animalExpenses: 1_200_000,
      cropExpenses: 450_000.5,
      animalSales: 3_000_000,
      supplyExpenses: 90_000,
      productionCosts: 15_000,
    })
  })

  it('drops lines the row never computed, even if an older backend sends them', () => {
    // Before the backend trimmed by the row's plan_level, a semilla row read by
    // an enterprise tenant arrived with every line at 0.
    const stmt = statementFromBackend({
      ...SEMILLA_STATEMENT,
      supply_expenses: '0.00',
      production_costs: '0.00',
      tool_expenses: '0.00',
      fixed_costs: '0.00',
      variable_costs: '0.00',
      loss_total: '0.00',
    })
    // Supply and production costs show in every plan; tools and the enterprise lines do not.
    expect(stmt.supplyExpenses).toBe(0)
    expect(stmt.productionCosts).toBe(0)
    expect(stmt.toolExpenses).toBeNull()
    expect(stmt.fixedCosts).toBeNull()
    expect(stmt.variableCosts).toBeNull()
    expect(stmt.lossTotal).toBeNull()
  })

  it('keeps the profesional lines of a profesional row and drops the enterprise ones', () => {
    const stmt = statementFromBackend({
      ...SEMILLA_STATEMENT,
      plan_level: 'profesional',
      supply_expenses: '200000.00',
      production_costs: '0.00',
      tool_expenses: '0.00',
      loss_total: '0.00',
    })
    expect(stmt.supplyExpenses).toBe(200_000)
    expect(stmt.productionCosts).toBe(0)
    expect(stmt.lossTotal).toBeNull()
  })

  it('reads the enterprise detail when the backend sends it', () => {
    const stmt = statementFromBackend({
      ...SEMILLA_STATEMENT,
      plan_level: 'enterprise',
      supply_expenses: '200000.00',
      production_costs: '0.00',
      tool_expenses: '0.00',
      fixed_costs: '0.00',
      variable_costs: '0.00',
      loss_total: '80000.00',
    })
    expect(stmt.supplyExpenses).toBe(200_000)
    expect(stmt.productionCosts).toBe(0)
    expect(stmt.lossTotal).toBe(80_000)
  })
})

describe('loteCostFromBackend', () => {
  it('keeps a null margin percentage null and reads the over-budget flag', () => {
    const raw: BackendLoteCost = {
      id: 'lc-1',
      batch: 'b-1',
      batch_code: 'LOTE-001',
      product_type: 'leche',
      supplies_cost: '150000.00',
      labor_cost: '0.00',
      health_cost: '0.00',
      other_cost: '0.00',
      total_cost: '150000.00',
      revenue: '0.00',
      margin: '-150000.00',
      margin_pct: null,
      is_over_budget: true,
      computed_at: '2026-07-24T12:00:00Z',
    }
    const cost = loteCostFromBackend(raw)
    expect(cost.marginPct).toBeNull()
    expect(cost.margin).toBe(-150_000)
    expect(cost.isOverBudget).toBe(true)
  })
})

describe('purchases', () => {
  const raw: BackendPurchase = {
    id: 'p-1',
    supplier: 's-1',
    supplier_name: 'Agroinsumos del Valle',
    facility: null,
    date: '2026-07-10',
    invoice_number: 'FV-100',
    status: 'recibida',
    total_amount: '350000.00',
    notes: '',
    items: [
      {
        id: 'i-1',
        supply: 'sup-1',
        description: 'Concentrado',
        quantity: '10.00',
        unit_cost: '30000.00',
        subtotal: '300000.00',
      },
      {
        id: 'i-2',
        supply: null,
        description: 'Flete',
        quantity: '1.00',
        unit_cost: '50000.00',
        subtotal: '50000.00',
      },
    ],
  }

  it('maps items and totals to numbers', () => {
    const purchase = purchaseFromBackend(raw)
    expect(purchase.totalAmount).toBe(350_000)
    expect(purchase.items).toHaveLength(2)
    expect(purchase.items[0].quantity).toBe(10)
    expect(purchase.items[1].supply).toBeNull()
  })

  it('previews the same total the backend derives from the items', () => {
    const purchase = purchaseFromBackend(raw)
    expect(purchaseItemsTotal(purchase.items)).toBe(purchase.totalAmount)
  })

  it('never sends total_amount or subtotal, which the backend derives', () => {
    const purchase = purchaseFromBackend(raw)
    const payload = purchaseToBackend({
      supplier: purchase.supplier,
      facility: purchase.facility,
      date: purchase.date,
      invoiceNumber: purchase.invoiceNumber,
      status: purchase.status,
      notes: purchase.notes,
      items: purchase.items,
    })
    expect(payload).not.toHaveProperty('total_amount')
    expect(payload.items).toEqual([
      { supply: 'sup-1', description: 'Concentrado', quantity: '10', unit_cost: '30000' },
      { supply: null, description: 'Flete', quantity: '1', unit_cost: '50000' },
    ])
  })
})
