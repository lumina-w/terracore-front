import { describe, expect, it } from 'vitest'
import {
  currentStatement,
  dashboardMetrics,
  financeSummary,
  loteCosts,
  monthBounds,
  monthLabel,
  planToLevel,
  purchaseTotal,
  rangeStatement,
  statementData,
  supplyStats,
  type LocalSnapshot,
} from '@/lib/localMetrics'

const TODAY = '2026-09-15'

const empty = (): LocalSnapshot => ({
  animals: [],
  supplies: [],
  tools: [],
  batches: [],
  vaccines: [],
  purchases: [],
  losses: [],
})

function fixture(): LocalSnapshot {
  return {
    animals: [
      {
        id: 'a1',
        health_status: 'sano',
        facility: 'f1',
        purchase_price: '1000.00',
        created_at: '2026-09-02T10:00:00Z',
      },
      {
        id: 'a2',
        health_status: 'fallecido',
        facility: 'f1',
        purchase_price: '500.00',
        created_at: '2026-08-20T10:00:00Z',
      },
      {
        id: 'a3',
        health_status: 'enfermo',
        facility: null,
        purchase_price: null,
        created_at: '2026-09-10T10:00:00Z',
      },
    ],
    supplies: [
      {
        id: 's1',
        category: 'alimento',
        quantity: '5.00',
        min_quantity: '10.00',
        unit_cost: '20.00',
        facility: 'f1',
      },
      {
        id: 's2',
        category: 'alimento',
        quantity: '30.00',
        min_quantity: '10.00',
        unit_cost: '2.50',
        facility: 'f2',
      },
      {
        id: 's3',
        category: 'vacuna',
        quantity: '4.00',
        min_quantity: '4.00',
        unit_cost: null,
        facility: null,
      },
    ],
    tools: [
      {
        id: 't1',
        purchase_cost: '300.00',
        last_maintenance: '2026-09-05',
        maintenance_cost: '40.00',
        facility: 'f1',
      },
      {
        id: 't2',
        purchase_cost: '100.00',
        last_maintenance: '2026-08-05',
        maintenance_cost: '90.00',
        facility: 'f1',
      },
    ],
    batches: [
      {
        id: 'b1',
        batch_code: 'L-1',
        date: '2026-09-03',
        product_type: 'leche',
        quantity: '10.00',
        sale_price: '3.00',
        cost: '8.00',
        facility: 'f1',
        supplies_used: [
          { supply_id: 's1', quantity: 2 },
          { name: 'Sal', quantity: 1, unit_cost: 7 },
        ],
      },
      {
        id: 'b2',
        batch_code: 'L-2',
        date: '2026-08-28',
        product_type: 'leche',
        quantity: '5.00',
        sale_price: '4.00',
        cost: null,
        facility: 'f1',
        supplies_used: [],
      },
      {
        id: 'b3',
        batch_code: 'L-3',
        date: '2026-09-09',
        product_type: 'huevo',
        quantity: '20.00',
        sale_price: null,
        cost: '5.00',
        facility: null,
        supplies_used: [],
      },
    ],
    vaccines: [
      {
        id: 'v1',
        animal: 'a1',
        applied_at: '2026-09-04T15:00:00Z',
        expires_at: '2026-09-01',
        result: 'pendiente',
        treatment_cost: '12.00',
      },
      {
        id: 'v2',
        animal: 'a1',
        applied_at: '2026-08-04T15:00:00Z',
        expires_at: '2026-09-30',
        result: 'pendiente',
        treatment_cost: '7.00',
      },
      {
        id: 'v3',
        animal: 'a3',
        applied_at: '2026-09-06T15:00:00Z',
        expires_at: '2026-09-05',
        next_dose_applied: true,
        result: 'exitoso',
        treatment_cost: '3.00',
      },
      {
        id: 'v4',
        animal: 'a1',
        applied_at: '2026-09-07T15:00:00Z',
        expires_at: '2026-12-01',
        result: 'pendiente',
        treatment_cost: '1.00',
      },
    ],
    purchases: [
      {
        id: 'p1',
        date: '2026-09-06',
        status: 'pagada',
        total_amount: '100.00',
        facility: 'f1',
        items: [],
      },
      {
        id: 'p2',
        date: '2026-09-07',
        status: 'cancelada',
        total_amount: '999.00',
        facility: 'f1',
        items: [],
      },
      {
        id: 'p3',
        date: '2026-08-07',
        status: 'pagada',
        total_amount: '50.00',
        facility: 'f1',
        items: [],
      },
    ],
    losses: [
      { id: 'l1', occurred_at: '2026-09-08', estimated_value: '25.50', facility: 'f1' },
      { id: 'l2', occurred_at: '2026-08-08', estimated_value: '10.00', facility: 'f1' },
    ],
    // The whole of b1 sold at 3: revenue 30, and its cost (2 x 20 + 7 + 8 = 55) as
    // cost of sales. p1 is paid; p3 is still owed.
    sales: [
      {
        id: 'sa1',
        date: '2026-09-03',
        product: 'leche',
        batch: 'b1',
        quantity: '10.00',
        unit_price: '3.00',
        total: '30.00',
        facility: 'f1',
      },
    ],
    expenses: [],
    payments: [
      {
        id: 'pay1',
        direction: 'pago',
        purchase: 'p1',
        date: '2026-09-06',
        amount: '100.00',
        facility: 'f1',
      },
    ],
  }
}

describe('dashboardMetrics (dashboard/services.py)', () => {
  it('counts the consolidated view like the server: deleted rows are already out, the dead are not active', () => {
    const m = dashboardMetrics(fixture(), null, TODAY)
    expect(m.animals_active).toBe(2)
    expect(m.animals_this_month).toBe(2)
    // quantity < min_quantity, strictly
    expect(m.supplies_low_stock).toBe(1)
    // next dose before today and not applied (an applied one in the past is ignored)
    expect(m.vaccines_expired).toBe(1)
    // from today to 30 days ahead
    expect(m.vaccines_due_soon).toBe(1)
    expect(m.production_this_month).toEqual({ leche: 10, huevo: 20 })
    expect(m.production_last_month).toEqual({ leche: 5 })
  })

  it('leaves a voided batch out of the production of the month', () => {
    const snap = fixture()
    snap.batches.push({
      id: 'void',
      date: TODAY,
      product_type: 'leche',
      quantity: 99,
      voided_at: TODAY,
    })
    expect(dashboardMetrics(snap, null, TODAY).production_this_month).toEqual({
      leche: 10,
      huevo: 20,
    })
  })

  it('cuts every metric by facility, and a vaccine follows its animal', () => {
    const m = dashboardMetrics(fixture(), 'f1', TODAY)
    expect(m.animals_active).toBe(1)
    expect(m.supplies_low_stock).toBe(1)
    expect(m.vaccines_expired).toBe(1)
    expect(m.production_this_month).toEqual({ leche: 10 })
    // a3 has no facility: its vaccine only counts in the consolidated view
    expect(dashboardMetrics(fixture(), 'f2', TODAY).vaccines_expired).toBe(0)
  })

  it('leaves out the vaccines of animals out of the herd (sold, dead or deleted)', () => {
    const snap = fixture()
    const counted = dashboardMetrics(snap, null, TODAY)
    const v = (animal: string, expires_at: string) => ({
      id: `v-${animal}-${expires_at}`,
      animal,
      expires_at,
      next_dose_applied: false,
    })
    snap.animals.push(
      { id: 'sold', exit_reason: 'venta', health_status: 'sano' },
      { id: 'dead', exit_reason: 'muerte', health_status: 'fallecido' },
    )
    // 'gone' is not in the live snapshot: a deleted animal.
    for (const id of ['sold', 'dead', 'gone']) {
      snap.vaccines.push(v(id, '2020-01-01'), v(id, TODAY))
    }
    const m = dashboardMetrics(snap, null, TODAY)
    expect(m.vaccines_expired).toBe(counted.vaccines_expired)
    expect(m.vaccines_due_soon).toBe(counted.vaccines_due_soon)
  })

  it('answers zeros for an empty device', () => {
    expect(dashboardMetrics(empty(), null, TODAY)).toEqual({
      animals_active: 0,
      animals_this_month: 0,
      supplies_low_stock: 0,
      vaccines_expired: 0,
      vaccines_due_soon: 0,
      production_this_month: {},
      production_last_month: {},
    })
  })
})

describe('supplyStats', () => {
  it('sums the stock per category, sorted, and respects the facility', () => {
    const { supplies } = fixture()
    expect(supplyStats(supplies, null)).toEqual({
      categories: ['alimento', 'vacuna'],
      data: [35, 4],
    })
    expect(supplyStats(supplies, 'f1')).toEqual({ categories: ['alimento'], data: [5] })
  })
})

describe('period helpers', () => {
  it('bounds the month and names it in Spanish', () => {
    expect(monthBounds('2026-02-10')).toEqual({ start: '2026-02-01', end: '2026-02-28' })
    expect(monthBounds('2028-02-10').end).toBe('2028-02-29')
    expect(monthLabel('2026-09-15')).toBe('septiembre 2026')
  })

  it('maps the tenant plan to a level, defaulting to semilla', () => {
    expect(planToLevel('PROFESIONAL')).toBe('profesional')
    expect(planToLevel('enterprise')).toBe('enterprise')
    expect(planToLevel(undefined)).toBe('semilla')
    expect(planToLevel('trial')).toBe('semilla')
  })
})

describe('financeSummary (build_statement_data)', () => {
  it('Semilla: the five expense categories, no tools, and the equity without tools', () => {
    const s = financeSummary(fixture(), 'semilla', null, TODAY)
    expect(s.mes).toBe('septiembre 2026')
    expect(s.ingresos_mes).toBe(30)
    expect(s.ingresos_detalle).toEqual({ leche: 30 })
    // the vaccines applied in the month: 12 + 1 + the exitoso one (3)
    expect(s.gastos_salud_mes).toBe(16)
    // Buying is not an expense; the cost of b1 reaches the result as it sells.
    expect(s.gastos).toEqual({
      animales: 0,
      salud: 16,
      insumos: 0,
      cultivos: 0,
      produccion: 55,
      personal: 0,
      otros: 0,
      total: 71,
    })
    expect(s.gastos?.herramientas).toBeUndefined()
    expect(s.utilidad_estimada).toBe(30 - 71)
    expect(s.caja).toEqual({ cobros: 0, pagos: 100, neto: -100 })
    expect(s.saldos).toEqual({ por_cobrar: 30, por_pagar: 50 })
    expect(s.valor_inventario).toBe(100 + 75)
    expect(s.valor_herramientas).toBe(0)
    expect(s.herramientas_aplica).toBe(false)
    // a2 is fallecido: it is not in the herd value
    expect(s.valor_hato).toBe(1000)
    // The summary adds the unsold stock of the batches at cost (views.py summary).
    expect(s.valor_produccion).toBe(5)
    expect(s.patrimonio_estimado).toBe(175 + 1000 + 5)
    expect(s.perdidas).toBeUndefined()
    const calculo = Object.keys(s.calculo ?? {})
    expect(calculo).toEqual(
      expect.arrayContaining([
        'gastos.animales',
        'gastos.insumos',
        'gastos.salud',
        'gastos.cultivos',
        'gastos.produccion',
        'gastos.total',
      ]),
    )
    expect(calculo).not.toContain('gastos.herramientas')
  })

  it('Profesional adds tool maintenance and the losses of the month', () => {
    const s = financeSummary(fixture(), 'profesional', null, TODAY)
    expect(s.gastos).toEqual({
      animales: 0,
      salud: 16,
      insumos: 0,
      cultivos: 0,
      produccion: 55,
      personal: 0,
      otros: 0,
      herramientas: 40,
      total: 136.5,
    })
    expect(s.utilidad_estimada).toBe(30 - 111 - 25.5)
    expect(s.valor_herramientas).toBe(400)
    expect(s.herramientas_aplica).toBe(true)
    expect(s.patrimonio_estimado).toBe(175 + 400 + 1000 + 5)
    expect(s.perdidas).toBe(25.5)
    expect(s.costos_fijos).toBeUndefined()
    expect(Object.keys(s.calculo ?? {})).toContain('gastos.total')
  })

  it('Enterprise adds the losses of the month and splits the rest in fixed and variable', () => {
    const s = financeSummary(fixture(), 'enterprise', null, TODAY)
    expect(s.perdidas).toBe(25.5)
    // Fixed + variable + losses is the total: the split adds nothing.
    expect((s.costos_fijos ?? 0) + (s.costos_variables ?? 0) + 25.5).toBeCloseTo(136.5)
    expect(s.costos_fijos).toBeGreaterThanOrEqual(0)
    // expenses_total of an Enterprise statement already includes the losses
    expect(s.gastos?.total).toBe(136.5)
    expect(s.utilidad_estimada).toBe(30 - 111 - 25.5)
  })

  it('cuts by facility: a record with no facility only counts in the consolidated view', () => {
    const s = financeSummary(fixture(), 'profesional', 'f1', TODAY)
    expect(s.ingresos_mes).toBe(30)
    expect(s.gastos?.produccion).toBe(55)
    expect(s.valor_hato).toBe(1000)
    // the vaccine of the animal without facility drops out of f1
    expect(s.gastos_salud_mes).toBe(13)
  })

  it('a purchase edited offline is owed by its items, the stored total predates them', () => {
    const snap = empty()
    snap.purchases = [
      {
        id: 'p',
        date: '2026-09-01',
        status: 'pendiente',
        total_amount: '10.00',
        _dirty: true,
        items: [{ quantity: '2', unit_cost: '30' }],
      },
    ]
    expect(financeSummary(snap, 'profesional', null, TODAY).saldos?.por_pagar).toBe(60)
    expect(purchaseTotal({ items: [{ quantity: 3, unit_cost: 4 }], total_amount: null })).toBe(12)
    expect(purchaseTotal({ items: [], total_amount: '7.5' })).toBe(7.5)
  })

  it('uses the Colombia day for timestamps, not the UTC one', () => {
    const snap = empty()
    // 2026-10-01 02:00 UTC is still 2026-09-30 in Bogota
    snap.vaccines = [
      {
        id: 'v',
        animal: 'x',
        applied_at: '2026-10-01T02:00:00Z',
        treatment_cost: '9.00',
        expires_at: '2027-01-01',
        result: 'pendiente',
      },
    ]
    snap.animals = [{ id: 'x', facility: null }]
    expect(statementData(snap, '2026-09-01', '2026-09-30', 'semilla', null).health_expenses).toBe(9)
    expect(statementData(snap, '2026-10-01', '2026-10-31', 'semilla', null).health_expenses).toBe(0)
  })
})

describe('currentStatement', () => {
  it('builds the month of the history with the lines the plan has', () => {
    const semilla = currentStatement(fixture(), 'semilla', null, [], TODAY, '2026-09-15T12:00:00Z')
    expect(semilla).toMatchObject({
      id: 'local-2026-09-01',
      facility: null,
      period_start: '2026-09-01',
      period_end: '2026-09-30',
      period_type: 'mensual',
      revenue_total: '30.00',
      tools_applicable: false,
      generated_at: '2026-09-15T12:00:00Z',
    })
    // Supply and production costs are in every plan; tools start at Profesional.
    expect(semilla.supply_expenses).toBe('0.00')
    expect(semilla.production_costs).toBe('55.00')
    expect(semilla.receivable).toBe('30.00')
    expect(semilla.tool_expenses).toBeUndefined()
    expect(semilla.animal_expenses).toBe('0.00')
    expect(semilla.crop_expenses).toBe('0.00')
    expect(semilla.animal_sales).toBe('0.00')

    const enterprise = currentStatement(fixture(), 'enterprise', null, [], TODAY)
    expect(enterprise).toMatchObject({
      supply_expenses: '0.00',
      loss_total: '25.50',
      tools_value: '400.00',
    })
  })

  it('reuses the id and the closed flag of the saved statement of the same period', () => {
    const saved = [
      {
        id: 'srv-1',
        period_start: '2026-09-01',
        period_end: '2026-09-30',
        period_type: 'mensual',
        is_closed: true,
      },
    ] as never
    const stmt = currentStatement(fixture(), 'semilla', null, saved, TODAY)
    expect(stmt.id).toBe('srv-1')
    expect(stmt.is_closed).toBe(true)
  })

  it('with a facility it is that facility alone, the same figures as its summary', () => {
    const all = currentStatement(fixture(), 'profesional', null, [], TODAY)
    const f1 = currentStatement(fixture(), 'profesional', 'f1', [], TODAY)
    const summary = financeSummary(fixture(), 'profesional', 'f1', TODAY)

    expect(f1.facility).toBe('f1')
    expect(Number(f1.revenue_total)).toBe(summary.ingresos_mes)
    expect(Number(f1.expenses_total)).toBe(summary.gastos?.total)
    expect(Number(f1.net_profit)).toBe(summary.utilidad_estimada)
    expect(Number(f1.estimated_equity)).toBe(summary.patrimonio_estimado)
    // b3 (cost 5) and the vaccine of a3 (3) have no facility: consolidated only.
    expect(all.production_costs).toBe('55.00')
    expect(f1.production_costs).toBe('55.00')
    expect(all.health_expenses).toBe('16.00')
    expect(f1.health_expenses).toBe('13.00')
  })

  it('only charges production cost to the facility where the sold batch belongs', () => {
    const cost = (facility: string | null) =>
      Number(currentStatement(fixture(), 'profesional', facility, [], TODAY).production_costs)
    expect(cost('f1')).toBe(cost(null))
    expect(cost('f2')).toBe(0)
    // a facility with nothing in the period is all zeros, not the consolidated figures
    expect(cost('f-none')).toBe(0)
  })
})

describe('rangeStatement', () => {
  const range = ['2026-09-01', '2026-09-30'] as const

  it('is consolidated with no facility and scoped with one', () => {
    const all = rangeStatement(fixture(), 'profesional', ...range, null)
    const f1 = rangeStatement(fixture(), 'profesional', ...range, 'f1')
    const f2 = rangeStatement(fixture(), 'profesional', ...range, 'f2')

    expect(all).toMatchObject({ facility: null, period_type: 'personalizado', generated_at: null })
    expect(f1).toMatchObject({ facility: 'f1', equity_as_of: 'today' })
    expect(all.production_costs).toBe('55.00')
    expect(f1.production_costs).toBe('55.00')
    expect(f2.production_costs).toBe('0.00')
    // the equity is cut the same way: only the supplies of that facility
    expect(f1.inventory_value).toBe('100.00')
    expect(f2.inventory_value).toBe('75.00')
    expect(all.inventory_value).toBe('175.00')
  })

  it('scoped to the month it matches the month statement of that facility', () => {
    const month = currentStatement(fixture(), 'enterprise', 'f1', [], TODAY)
    const ranged = rangeStatement(fixture(), 'enterprise', ...range, 'f1')
    for (const field of ['revenue_total', 'expenses_total', 'net_profit', 'loss_total'] as const)
      expect(ranged[field]).toBe(month[field])
  })
})

describe('loteCosts (compute_lote_cost)', () => {
  it('costs the supplies at the supply price, falls back to the line price, and ranks by margin', () => {
    const rows = loteCosts(fixture(), null)
    const byCode = Object.fromEntries(rows.map((r) => [r.batch_code, r]))
    // 2 x 20 (supply s1) + 1 x 7 (line price) = 47; revenue 10 x 3 = 30
    // other_cost is the batch's own extra cost (8), the total is both: 47 + 8 = 55
    expect(byCode['L-1']).toMatchObject({
      supplies_cost: '47.00',
      other_cost: '8.00',
      total_cost: '55.00',
      revenue: '30.00',
      margin: '-25.00',
      margin_pct: '-83.33',
      is_over_budget: true,
      labor_cost: '0.00',
    })
    expect(byCode['L-2']).toMatchObject({
      other_cost: '0.00',
      revenue: '20.00',
      margin: '20.00',
      margin_pct: '100.00',
      is_over_budget: false,
    })
    // no sale price: no revenue, no percentage; its own cost (5) is still a cost
    expect(byCode['L-3']).toMatchObject({
      other_cost: '5.00',
      total_cost: '5.00',
      revenue: '0.00',
      margin_pct: null,
      is_over_budget: true,
    })
    expect(rows.map((r) => r.batch_code)).toEqual(['L-2', 'L-1', 'L-3'])
  })

  it('cuts by facility', () => {
    expect(
      loteCosts(fixture(), 'f1')
        .map((r) => r.batch_code)
        .sort(),
    ).toEqual(['L-1', 'L-2'])
  })
})

describe('tool expenses and the Enterprise split, offline', () => {
  it('counts every maintenance in the month and classes salaries, general and tools as fixed', () => {
    const snap = empty()
    snap.tools = [{ id: 't1', facility: null, last_maintenance: '2026-09-20', maintenance_cost: 7 }]
    snap.toolMaintenances = [
      { id: 'm1', tool: 't1', date: '2026-09-02', cost: '5' },
      { id: 'm2', tool: 't1', date: '2026-09-20', cost: '7' },
      { id: 'm3', tool: 't1', date: '2026-08-30', cost: '100' },
    ]
    snap.expenses = [
      { id: 'e1', category: 'salario', amount: '300', date: '2026-09-05', facility: null },
      { id: 'e2', category: 'general', amount: '50', date: '2026-09-06', facility: null },
      { id: 'e3', category: 'transporte', amount: '40', date: '2026-09-07', facility: null },
    ]
    const s = financeSummary(snap, 'enterprise', null, TODAY)
    expect(s.gastos?.herramientas).toBe(12)
    expect(s.costos_fijos).toBe(362)
    expect(s.costos_variables).toBe(40)
  })
})

describe('figure detail for tools and losses, offline', () => {
  it('lists each maintenance of the period and each loss', async () => {
    const { localFigureDetail } = await import('@/features/finance/figureDetail')
    const snap = empty()
    snap.tools = [{ id: 't1', name: 'Guadaña', facility: null }]
    snap.toolMaintenances = [
      { id: 'm1', tool: 't1', date: '2026-09-02', cost: '5' },
      { id: 'm2', tool: 't1', date: '2026-08-02', cost: '9' },
    ]
    snap.losses = [
      {
        id: 'l1',
        facility: null,
        cause: 'robo',
        description: 'Bulto',
        estimated_value: '4',
        occurred_at: '2026-09-03',
      },
    ]
    const tools = localFigureDetail(snap, 'herramientas', '2026-09-01', '2026-09-30', null)
    expect(tools.results).toEqual([
      expect.objectContaining({
        model: 'tool',
        id: 't1',
        amount: 5,
        label: 'Mantenimiento: Guadaña',
      }),
    ])
    const losses = localFigureDetail(snap, 'perdidas', '2026-09-01', '2026-09-30', null)
    expect(losses.total).toBe(4)
  })
})
