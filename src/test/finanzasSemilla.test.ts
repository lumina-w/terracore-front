import { describe, expect, it } from 'vitest'
import {
  cropProfitability,
  currentStatement,
  dashboardMetrics,
  financeSummary,
  statementData,
  type LocalSnapshot,
} from '@/lib/localMetrics'

// Semilla now has income from animal sales and the five expense categories.
// The offline mirror follows the backend rule per category, by month.
const TODAY = '2026-09-15'

function snapshot(): LocalSnapshot {
  return {
    animals: [
      // acquired in the month: an expense of 1000, still in the herd
      {
        id: 'a1',
        health_status: 'sano',
        facility: 'f1',
        purchase_price: 1000,
        acquired_at: '2026-09-02',
        created_at: '2026-09-02T10:00:00Z',
      },
      // acquired in August, sold in September: income of 1500 in September, out of the herd
      {
        id: 'a2',
        health_status: 'sano',
        facility: 'f1',
        purchase_price: 800,
        acquired_at: '2026-08-10',
        exit_reason: 'venta',
        sale_value: 1500,
        exited_at: '2026-09-05',
        created_at: '2026-08-10T10:00:00Z',
      },
      // no acquisition date: no expense in any month, but it is still herd value
      {
        id: 'a3',
        health_status: 'sano',
        facility: 'f1',
        purchase_price: 300,
        created_at: '2026-09-03T10:00:00Z',
      },
      // died in September: a loss of the herd, no income
      {
        id: 'a4',
        health_status: 'fallecido',
        facility: 'f1',
        purchase_price: 200,
        acquired_at: '2026-09-10',
        exit_reason: 'muerte',
        sale_value: 0,
        exited_at: '2026-09-12',
        created_at: '2026-09-10T10:00:00Z',
      },
    ],
    supplies: [{ id: 's1', quantity: 10, min_quantity: 1, unit_cost: 20, facility: 'f1' }],
    tools: [],
    batches: [
      {
        id: 'b1',
        batch_code: 'L-1',
        date: '2026-09-03',
        product_type: 'cafe',
        quantity: '10',
        sale_price: '3',
        cost: '8',
        crop: 'c1',
        facility: 'f1',
        supplies_used: [{ supply_id: 's1', quantity: 1.25 }],
      },
      {
        id: 'b2',
        batch_code: 'L-2',
        date: '2026-08-28',
        product_type: 'cafe',
        quantity: '5',
        sale_price: '4',
        cost: null,
        crop: 'c1',
        facility: 'f1',
        supplies_used: [],
      },
    ],
    vaccines: [
      {
        id: 'v1',
        animal: 'a1',
        applied_at: '2026-09-07T15:00:00Z',
        treatment_cost: '40.00',
        expires_at: '2027-01-01',
        result: 'exitoso',
      },
    ],
    purchases: [
      {
        id: 'p1',
        date: '2026-09-05',
        status: 'pagada',
        total_amount: '300.00',
        facility: 'f1',
        items: [],
      },
    ],
    losses: [],
    crops: [
      {
        id: 'c1',
        code: 'CAF-001',
        type: 'cafe',
        variety: 'Castillo',
        status: 'activo',
        area_hectares: '2.50',
        planting_date: '2026-09-01',
        planting_cost: '450.00',
        maintenance_cost: '100.00',
        facility: 'f1',
      },
      {
        id: 'c2',
        code: 'CAF-002',
        type: 'cafe',
        variety: '',
        status: 'activo',
        area_hectares: '1',
        planting_date: '2026-08-20',
        planting_cost: '999.00',
        maintenance_cost: null,
        facility: 'f1',
      },
    ],
    movements: [
      { supply: 's1', tipo: 'entrada', cantidad: 10, unit_cost: 20, day: '2026-09-04' },
      // another month: not in September
      { supply: 's1', tipo: 'entrada', cantidad: 2, unit_cost: 5, day: '2026-08-30' },
      // a salida with a cost gives back what it cost
      { supply: 's1', tipo: 'salida', cantidad: 1, unit_cost: 20, day: '2026-09-06' },
      // no cost: it does not count either way
      { supply: 's1', tipo: 'entrada', cantidad: 4, unit_cost: null, day: '2026-09-08' },
      { supply: 's1', tipo: 'salida', cantidad: 3, unit_cost: null, day: '2026-09-09' },
      // the batch's own consumption is part of its cost, not a supply expense
      {
        supply: 's1',
        tipo: 'salida',
        cantidad: 1.25,
        unit_cost: null,
        day: '2026-09-03',
        reason: 'Producción registrada',
      },
    ],
    // Revenue is the registered sales: all of b1 in September, all of b2 in August.
    sales: [
      {
        id: 'sa1',
        date: '2026-09-03',
        product: 'cafe',
        batch: 'b1',
        quantity: '10',
        unit_price: '3',
        total: '30.00',
        facility: 'f1',
      },
      {
        id: 'sa2',
        date: '2026-08-28',
        product: 'cafe',
        batch: 'b2',
        quantity: '5',
        unit_price: '4',
        total: '20.00',
        facility: 'f1',
      },
    ],
    expenses: [],
    payments: [],
  }
}

describe('statement figures by category and month', () => {
  const d = (level: 'semilla' | 'profesional' = 'semilla') =>
    statementData(snapshot(), '2026-09-01', '2026-09-30', level, null)

  it('income is the registered sales plus the sale value of animals given de baja by exit month', () => {
    const data = d()
    expect(data.production_revenue).toBe(30)
    expect(data.animal_sales).toBe(1500)
    expect(data.revenue_total).toBe(1530)
    // the August batch and the August acquisition do not leak into September
    expect(data.revenue_by_product).toEqual({ cafe: 30, animales: 1500 })
  })

  it('animal expense counts purchase_price by acquisition month, none without a date', () => {
    expect(d().animal_expenses).toBe(1000 + 200)
    expect(
      statementData(snapshot(), '2026-08-01', '2026-08-31', 'semilla', null).animal_expenses,
    ).toBe(800)
  })

  it('crop expense is planting plus cycle cost, whole in the planting month', () => {
    expect(d().crop_expenses).toBe(450 + 100)
    expect(
      statementData(snapshot(), '2026-08-01', '2026-08-31', 'semilla', null).crop_expenses,
    ).toBe(999)
  })

  it('the supply expense is what was consumed outside a batch, at unit cost', () => {
    // only the 3 kg exit with no cost: entries are not expenses, the exit with a
    // cost reverses an entry and the batch's own consumption is in its cost
    expect(d().supply_expenses).toBe(60)
  })

  it('a purchase is owed, not an expense, on every plan', () => {
    expect(d('profesional').supply_expenses).toBe(60)
    expect(d('profesional').payable).toBe(300)
  })

  it('health is by applied month and the cost of what was sold counts in every plan', () => {
    const data = d()
    expect(data.health_expenses).toBe(40)
    // b1 cost 1.25 x 20 + 8, all of it sold
    expect(data.production_costs).toBe(33)
  })

  it('the herd value leaves out animals given de baja and the dead', () => {
    expect(d().livestock_value).toBe(1000 + 300)
  })

  it('totals the five categories and the profit', () => {
    const data = d()
    expect(data.expenses_total).toBe(1200 + 60 + 40 + 550 + 33)
    expect(data.net_profit).toBe(1530 - 1883)
  })
})

describe('Semilla summary', () => {
  it('shows income by origin and the five categories, with an explanation of each', () => {
    const s = financeSummary(snapshot(), 'semilla', null, TODAY)
    expect(s.ingresos_mes).toBe(1530)
    expect(s.ingresos_produccion).toBe(30)
    expect(s.ingresos_animales).toBe(1500)
    expect(s.gastos).toEqual({
      animales: 1200,
      salud: 40,
      insumos: 60,
      cultivos: 550,
      produccion: 33,
      personal: 0,
      otros: 0,
      total: 1883,
    })
    expect(s.utilidad_estimada).toBe(-353)
    expect(s.valor_hato).toBe(1300)
    // inventory 10 x 20 and the herd, no tools
    expect(s.patrimonio_estimado).toBe(200 + 1300)
    expect(s.herramientas_aplica).toBe(false)
    for (const key of [
      'gastos.animales',
      'gastos.insumos',
      'gastos.salud',
      'gastos.cultivos',
      'gastos.produccion',
      'gastos.total',
    ]) {
      expect(s.calculo?.[key]?.formula).toBeTruthy()
    }
    expect(s.calculo?.['gastos.herramientas']).toBeUndefined()
  })

  it('cuts by facility', () => {
    const snap = snapshot()
    snap.animals.push({
      id: 'a5',
      health_status: 'sano',
      facility: 'f2',
      purchase_price: 700,
      acquired_at: '2026-09-04',
    })
    expect(financeSummary(snap, 'semilla', 'f1', TODAY).gastos?.animales).toBe(1200)
    expect(financeSummary(snap, 'semilla', null, TODAY).gastos?.animales).toBe(1900)
  })

  it('the statement of the month carries the new categories', () => {
    const stmt = currentStatement(snapshot(), 'semilla', null, [], TODAY)
    expect(stmt).toMatchObject({
      animal_expenses: '1200.00',
      crop_expenses: '550.00',
      animal_sales: '1500.00',
      supply_expenses: '60.00',
      production_costs: '33.00',
      revenue_total: '1530.00',
    })
    expect(stmt.tool_expenses).toBeUndefined()
  })

  it('the Panel counts the active herd: no dead, no animals given de baja', () => {
    expect(dashboardMetrics(snapshot(), null, TODAY).animals_active).toBe(2)
  })
})

describe('cropProfitability', () => {
  it('income minus planting, cycle and the supplies of its batches, with the margin', () => {
    const { results, count, facility } = cropProfitability(snapshot(), null)
    expect(count).toBe(2)
    expect(facility).toBeNull()
    const c1 = results.find((r) => r.code === 'CAF-001')!
    // its two sales, 30 + 20 = 50 of income; 1.25 x 20 = 25 of supplies; the batch cost (8) is not here
    expect(c1).toMatchObject({
      batches: 2,
      ingresos: 50,
      costo_siembra: 450,
      costo_mantenimiento: 100,
      costo_insumos: 25,
      costos_total: 575,
      utilidad: -525,
      margen_pct: -1050,
    })
  })

  it('a crop with no income has no margin, and a null cost counts as 0', () => {
    const { results } = cropProfitability(snapshot(), null)
    const c2 = results.find((r) => r.code === 'CAF-002')!
    expect(c2).toMatchObject({
      batches: 0,
      ingresos: 0,
      costo_siembra: 999,
      costo_mantenimiento: 0,
      costos_total: 999,
      utilidad: -999,
      margen_pct: null,
    })
    // crops with no margin go last
    expect(results.map((r) => r.code)).toEqual(['CAF-001', 'CAF-002'])
  })

  it('is cut by facility', () => {
    const snap = snapshot()
    expect(cropProfitability(snap, 'f2').results).toEqual([])
    expect(cropProfitability(snap, 'f1').count).toBe(2)
  })
})
