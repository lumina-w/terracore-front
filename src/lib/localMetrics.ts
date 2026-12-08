import { db } from '@/lib/db'
import { isNextDoseDueWithin, isNextDoseExpired } from '@/features/salud-animal/doseStatus'
import { roundQty } from '@/lib/quantity'
import { provisionalDeltas, withProvisionalStock } from '@/lib/localEffects'
import { todayInBogota } from '@/lib/dates'
import { readMovementLedger, type LedgerEntry } from '@/lib/localMovements'
import type {
  AnimalProfitabilityResponse,
  AnimalProfitabilityRow,
  BackendLoteCost,
  CropProfitabilityResponse,
  CropProfitabilityRow,
  BackendStatement,
  FinancePlanLevel,
  FinanceSummary,
} from '@/features/finance/types'

/**
 * What the server computes from the data, computed here from Dexie instead, so
 * the Panel and Finanzas keep working and reflect what was done offline.
 *
 * Every rule mirrors the backend one by one, and says which:
 * - `dashboardMetrics`  -> `dashboard/services.py::get_dashboard_metrics`
 * - `supplyStats`       -> `inventory/services.py::get_supply_stats`
 * - `financeSummary`    -> `finance/services.py::build_statement_data` and the
 *                          summary view (`FinanceSummaryView`)
 * - `loteCosts`         -> `finance/services.py::compute_lote_cost`
 *
 * The functions are pure: they take a snapshot of the tables and a facility
 * (`null` is the consolidated view) and answer the same shape the API does. A
 * record with no facility only counts in the consolidated view, like on the
 * server. What the user is not allowed to see never reached Dexie (the pull is
 * cut by their facility permissions), so nothing else is filtered here.
 */

type Row = Record<string, unknown>

export interface LocalSnapshot {
  animals: Row[]
  supplies: Row[]
  tools: Row[]
  batches: Row[]
  vaccines: Row[]
  purchases: Row[]
  losses: Row[]
  /** Crops, for the crop expenses and the profitability per crop. */
  crops?: Row[]
  /** Stock movements known on this device (`lib/localMovements.ts`), for the supplies consumed. */
  movements?: LedgerEntry[]
  /** Money records of Finanzas: sales, expenses and the payments that settle them. */
  sales?: Row[]
  expenses?: Row[]
  payments?: Row[]
  /** Every maintenance of the tools; without it the tool expense falls back to each tool's last one. */
  toolMaintenances?: Row[]
}

/** Live (not soft-deleted) rows of every table the metrics read. */
export async function readSnapshot(): Promise<LocalSnapshot> {
  const live = (rows: Row[]) => rows.filter((r) => !r.deleted_at)
  const deltas = await provisionalDeltas()
  const [
    animals,
    supplies,
    tools,
    batches,
    vaccines,
    purchases,
    losses,
    crops,
    movements,
    sales,
    expenses,
    payments,
    toolMaintenances,
  ] = await Promise.all([
    db.animals.toArray(),
    db.supplies.toArray(),
    db.tools.toArray(),
    db.production_batches.toArray(),
    db.vaccine_records.toArray(),
    db.purchases.toArray(),
    db.losses.toArray(),
    db.crops.toArray(),
    readMovementLedger(),
    db.sales.toArray(),
    db.expenses.toArray(),
    db.payments.toArray(),
    db.tool_maintenances.toArray(),
  ])
  return {
    animals: live(animals as Row[]),
    // Stock as the user sees it, with what is still waiting to sync on top.
    supplies: withProvisionalStock(live(supplies as Row[]), deltas),
    tools: live(tools as Row[]),
    batches: live(batches as Row[]),
    vaccines: live(vaccines as Row[]),
    purchases: live(purchases as Row[]),
    losses: live(losses as Row[]),
    crops: live(crops as Row[]),
    movements,
    sales: live(sales as Row[]),
    expenses: live(expenses as Row[]),
    payments: live(payments as Row[]),
    toolMaintenances: live(toolMaintenances as Row[]),
  }
}

// ── Small helpers ───────────────────────────────────────────────────────────

const num = (v: unknown): number => {
  const n = Number(v ?? 0)
  return Number.isFinite(n) ? n : 0
}

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100

/** The herd: animals still in the farm (not given de baja) and alive. */
export const isHerdAnimal = (a: { exit_reason?: unknown; health_status?: unknown }): boolean =>
  a.exit_reason == null && String(a.health_status ?? '') !== 'fallecido'

const inFacility = (row: Row, facilityId: string | null): boolean =>
  facilityId === null || String(row.facility ?? '') === facilityId

/** The calendar day of a date or a timestamp, in Colombia like the backend. */
function dayOf(value: unknown): string {
  if (typeof value !== 'string' || !value) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? value.slice(0, 10) : todayInBogota(d)
}

/**
 * Historical facility of a health event: uses the facility stamped on the event
 * when it occurred, falling back to the animal's facility for offline/legacy rows.
 */
function vaccineFacility(v: Row, animals: Row[]): string | null {
  if (typeof v.facility === 'string' && v.facility) return v.facility
  const animal = animals.find((a) => a.id === v.animal)
  return (animal?.facility as string | null | undefined) ?? null
}

function addDays(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d + days))
  return date.toISOString().slice(0, 10)
}

export function monthBounds(today: string): { start: string; end: string } {
  const [y, m] = today.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const mm = String(m).padStart(2, '0')
  return { start: `${y}-${mm}-01`, end: `${y}-${mm}-${String(last).padStart(2, '0')}` }
}

const MONTH_NAMES_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

export function monthLabel(today: string): string {
  const [y, m] = today.split('-').map(Number)
  return `${MONTH_NAMES_ES[m - 1]} ${y}`
}

// ── Panel ───────────────────────────────────────────────────────────────────

export interface DashboardMetrics {
  animals_active: number
  animals_this_month: number
  supplies_low_stock: number
  vaccines_expired: number
  vaccines_due_soon: number
  production_this_month: Record<string, number>
  production_last_month: Record<string, number>
}

function productionByType(
  batches: Row[],
  from: string,
  to: string,
  facilityId: string | null,
): Record<string, number> {
  const out: Record<string, number> = {}
  for (const b of batches) {
    const day = dayOf(b.date)
    // A voided batch produced nothing.
    if (b.voided_at || !inFacility(b, facilityId) || day < from || day > to) continue
    const type = String(b.product_type ?? '')
    out[type] = roundQty((out[type] ?? 0) + num(b.quantity))
  }
  return out
}

export function dashboardMetrics(
  snap: LocalSnapshot,
  facilityId: string | null,
  today: string = todayInBogota(),
): DashboardMetrics {
  const firstThisMonth = `${today.slice(0, 7)}-01`
  const lastMonthEnd = addDays(firstThisMonth, -1)
  const firstLastMonth = `${lastMonthEnd.slice(0, 7)}-01`
  const animals = snap.animals.filter((a) => inFacility(a, facilityId))

  // `get_filtered_vaccine_records`: only animals still in the herd. A next dose of
  // an animal given de baja, dead or deleted (absent from the live snapshot) will
  // never be applied, so it is neither expired nor due.
  const herdIds = new Set(snap.animals.filter(isHerdAnimal).map((a) => a.id))
  const animalFacility = new Map(
    snap.animals.map((a) => [a.id, (a.facility as string | null | undefined) ?? null]),
  )
  const vaccines = snap.vaccines.filter(
    (v) =>
      herdIds.has(v.animal) && (animalFacility.get(v.animal) === facilityId || facilityId === null),
  )
  // Next-dose rules, same as the backend: only the next-dose date and whether it
  // was applied count, never the result of the first dose.
  const dose = (v: Row) => ({
    proxima: dayOf(v.expires_at),
    proximaAplicada: v.next_dose_applied === true,
  })
  return {
    // The active herd: neither dead nor given de baja.
    animals_active: animals.filter(isHerdAnimal).length,
    animals_this_month: animals.filter((a) => dayOf(a.created_at) >= firstThisMonth).length,
    supplies_low_stock: snap.supplies.filter(
      (s) => inFacility(s, facilityId) && num(s.quantity) < num(s.min_quantity),
    ).length,
    vaccines_expired: vaccines.filter((v) => isNextDoseExpired(dose(v), today)).length,
    vaccines_due_soon: vaccines.filter((v) => isNextDoseDueWithin(dose(v), 30, today)).length,
    production_this_month: productionByType(snap.batches, firstThisMonth, today, facilityId),
    production_last_month: productionByType(snap.batches, firstLastMonth, lastMonthEnd, facilityId),
  }
}

/** `{categories, data}` of `GET /inventory/supplies/stats/`: stock summed per category. */
export function supplyStats(
  supplies: Row[],
  facilityId: string | null,
): { categories: string[]; data: number[] } {
  const totals = new Map<string, number>()
  for (const s of supplies) {
    if (!inFacility(s, facilityId)) continue
    const key = String(s.category ?? '')
    totals.set(key, roundQty((totals.get(key) ?? 0) + num(s.quantity)))
  }
  const categories = [...totals.keys()].sort()
  return { categories, data: categories.map((c) => totals.get(c)!) }
}

// ── Finanzas ────────────────────────────────────────────────────────────────

const LEVEL_ORDER: Record<FinancePlanLevel, number> = { semilla: 0, profesional: 1, enterprise: 2 }

export function planToLevel(plan: string | null | undefined): FinancePlanLevel {
  const p = (plan ?? '').toLowerCase()
  return p === 'profesional' || p === 'enterprise' ? p : 'semilla'
}

type Text = string | ((level: FinancePlanLevel) => string)

/** How each value is obtained, in plain Spanish, with the minimum level it shows at (`_METHODOLOGY`). */
const METHODOLOGY: [string, FinancePlanLevel, string, Text][] = [
  [
    'ingresos_mes',
    'semilla',
    'Ingresos del mes',
    'Lo que vendiste en el mes: las ventas de producción (cantidad x precio de venta de cada lote con precio) más las ventas de animales dados de baja en el mes (el valor de cada venta).',
  ],
  [
    'ingresos_produccion',
    'semilla',
    'Ingresos de producción',
    'Suma de cantidad x precio de venta de los lotes de producción del mes que tienen precio de venta.',
  ],
  [
    'ingresos_animales',
    'semilla',
    'Ventas de animales',
    'Suma del valor de venta de los animales dados de baja por venta con fecha de baja en el mes.',
  ],
  [
    'gastos_salud_mes',
    'semilla',
    'Gastos de salud',
    'Suma del costo de tratamiento de los registros de vacunación aplicados en el mes.',
  ],
  [
    'utilidad_estimada',
    'semilla',
    'Utilidad del mes',
    'Ingresos del mes menos el total de gastos que tu plan calcula.',
  ],
  [
    'valor_inventario',
    'semilla',
    'Valor del inventario',
    'Suma de cantidad x costo unitario de los insumos vigentes hoy, sin importar el mes.',
  ],
  [
    'valor_hato',
    'semilla',
    'Valor del hato',
    'Suma del precio de compra de los animales que siguen en el hato hoy. No cuentan los dados de baja ni los fallecidos.',
  ],
  [
    'valor_herramientas',
    'profesional',
    'Valor de herramientas',
    'Suma del costo de adquisición de las herramientas vigentes hoy. Solo aplica en Profesional y Enterprise, que incluyen el módulo Herramientas.',
  ],
  [
    'patrimonio_estimado',
    'semilla',
    'Patrimonio estimado',
    (level) =>
      level === 'semilla'
        ? 'Inventario + hato + producción en stock.'
        : 'Inventario + hato + producción en stock + herramientas.',
  ],
  [
    'gastos.animales',
    'semilla',
    'Animales',
    'Lo que pagaste por los animales que llegaron al hato en el mes, según su fecha de adquisición. Un animal sin fecha de adquisición no suma.',
  ],
  [
    'gastos.insumos',
    'semilla',
    'Insumos consumidos',
    'Insumos que salieron del stock en el período sin ir a un lote ni a un evento de salud, a su costo unitario. Comprarlos no es un gasto: es un pago.',
  ],
  [
    'gastos.salud',
    'semilla',
    'Salud animal',
    'Suma del costo de los eventos de salud del período: los insumos consumidos más el costo extra escrito en cada evento.',
  ],
  [
    'gastos.cultivos',
    'semilla',
    'Cultivos',
    'Costo de siembra más costo de ciclo de los cultivos sembrados en el mes. El valor completo cuenta en el mes de la siembra.',
  ],
  [
    'gastos.produccion',
    'semilla',
    'Costo de lo vendido',
    'Costo de las unidades vendidas en el período, al costo por unidad de su lote (insumos + costo adicional + gastos ligados).',
  ],
  [
    'gastos.personal',
    'semilla',
    'Gastos de personal',
    'Salarios, jornales y pagos a contratistas del período que no están ligados a un lote.',
  ],
  [
    'gastos.otros',
    'semilla',
    'Otros gastos',
    'Servicios veterinarios, diagnóstico, transporte, hospitalización y gastos generales del período que no están ligados a un lote.',
  ],
  [
    'gastos.herramientas',
    'profesional',
    'Mantenimiento de herramientas',
    'Suma del costo de cada mantenimiento de herramientas registrado con fecha del mes.',
  ],
  [
    'gastos.total',
    'semilla',
    'Total de gastos',
    (level) =>
      level === 'semilla'
        ? 'Animales + insumos + salud + cultivos + costo de lo vendido + personal + otros gastos.'
        : level === 'profesional'
          ? 'Animales + insumos + salud + cultivos + costo de lo vendido + personal + otros gastos + mantenimiento de herramientas.'
          : 'Animales + insumos + salud + cultivos + costo de lo vendido + personal + otros gastos + mantenimiento de herramientas + pérdidas.',
  ],
  [
    'caja.cobros',
    'semilla',
    'Cobros',
    'Abonos y pagos recibidos de ventas con fecha en el período, más la venta de los animales que salieron en el período.',
  ],
  [
    'caja.pagos',
    'semilla',
    'Pagos',
    (level) =>
      level === 'semilla'
        ? 'Pagos de gastos con fecha en el período, parciales o totales.'
        : 'Pagos de gastos y compras con fecha en el período, parciales o totales.',
  ],
  [
    'caja.neto',
    'semilla',
    'Movimiento de caja',
    'Cobros menos pagos del período. No es el resultado: una venta sin cobrar suma al resultado y no a la caja.',
  ],
  [
    'saldos.por_cobrar',
    'semilla',
    'Por cobrar',
    'Lo que falta cobrar de las ventas hasta el último día del período.',
  ],
  [
    'saldos.por_pagar',
    'semilla',
    'Por pagar',
    (level) =>
      level === 'semilla'
        ? 'Lo que falta pagar de los gastos hasta el último día del período.'
        : 'Lo que falta pagar de los gastos y de las compras no canceladas hasta el último día del período.',
  ],
  [
    'valor_produccion',
    'semilla',
    'Producción en stock',
    'Costo de producción de las unidades disponibles hoy en lotes vigentes, al costo por unidad de cada lote. Sin importar el mes.',
  ],
  [
    'horas_trabajadas',
    'semilla',
    'Horas registradas',
    'Suma de las horas trabajadas registradas en lotes de producción del período. Es un dato informativo: no suma aparte en gastos.',
  ],
  [
    'entradas_inventario',
    'semilla',
    'Entradas de inventario',
    'Valor de las entradas de insumos al stock en el período. Es un dato informativo: solo cuenta como gasto cuando el insumo se consume.',
  ],
  [
    'perdidas',
    'profesional',
    'Pérdidas',
    'Suma del valor estimado de las pérdidas registradas con fecha del mes.',
  ],
  [
    'costos_fijos',
    'enterprise',
    'Costos fijos',
    'Lo que se paga aunque la producción cambie: salarios, gastos generales y mantenimiento de herramientas del mes. Es una parte del total de gastos, no se suma otra vez.',
  ],
  [
    'costos_variables',
    'enterprise',
    'Costos variables',
    'El resto de los gastos del mes, que suben o bajan con la producción (animales, cultivos, salud, insumos, lotes, jornales y servicios), sin las pérdidas. Es una parte del total de gastos, no se suma otra vez.',
  ],
]

function methodology(level: FinancePlanLevel): Record<string, { label: string; formula: string }> {
  const rank = LEVEL_ORDER[level]
  return Object.fromEntries(
    METHODOLOGY.filter(([, min]) => LEVEL_ORDER[min] <= rank).map(([key, , label, formula]) => [
      key,
      { label, formula: typeof formula === 'function' ? formula(level) : formula },
    ]),
  )
}

/** The P&L figures of a period (`build_statement_data`), as numbers. */
export interface StatementData {
  revenue_total: number
  /** Production sales only (the product breakdown below adds up to this). */
  production_revenue: number
  revenue_by_product: Record<string, number>
  /** Sale value of the animals given de baja in the period; part of `revenue_total`. */
  animal_sales: number
  health_expenses: number
  inventory_value: number
  tools_value: number
  livestock_value: number
  estimated_equity: number
  /** Purchase price of the animals acquired in the period. */
  animal_expenses: number
  /** Planting and cycle cost of the crops planted in the period. */
  crop_expenses: number
  supply_expenses: number
  /** Cost of sales: the batch cost of the units sold in the period. */
  production_costs: number
  personnel_expenses: number
  other_expenses: number
  cash_in: number
  cash_out: number
  receivable: number
  payable: number
  tool_expenses: number
  fixed_costs: number
  variable_costs: number
  loss_total: number
  expenses_total: number
  net_profit: number
}

const sum = (rows: Row[], pick: (r: Row) => number): number =>
  round2(rows.reduce((acc, r) => acc + pick(r), 0))

// Consumption that already has a home: a batch (its cost) or a health event.
const ATTRIBUTED_REASONS = new Set(['Producción registrada', 'Vacuna registrada'])

/**
 * Supplies consumed outside a batch or a health event (`consumption_expense`):
 * the salidas of the period without a cost of their own, at the supply's unit
 * cost. Buying is a payment, not an expense. Out of the movements this device
 * knows (see `localMovements.ts`).
 */
function ledgerSupplyExpense(
  snap: LocalSnapshot,
  within: (day: string) => boolean,
  facilityId: string | null,
): number {
  const supplyOf = new Map(snap.supplies.map((s) => [String(s.id), s]))
  let total = 0
  for (const m of snap.movements ?? []) {
    if (!within(m.day) || m.tipo !== 'salida' || m.unit_cost != null) continue
    if (m.reason && ATTRIBUTED_REASONS.has(m.reason)) continue
    const supply = supplyOf.get(m.supply)
    if (!supply) continue
    if (facilityId !== null && !inFacility(supply, facilityId)) continue
    total += m.cantidad * num(supply.unit_cost)
  }
  return round2(total)
}

const PERSONNEL = new Set(['salario', 'jornal', 'contratista'])

/** What a batch costs (`compute_lote_cost`): supplies, its extra cost and the expenses linked to it. */
export function batchCost(
  b: Row,
  unitCost: Map<string, unknown>,
  expenses: Row[],
): { supplies: number; labor: number; other: number; total: number } {
  const supplies = batchSuppliesCost(b, unitCost)
  const linked = expenses.filter((e) => e.batch === b.id)
  const labor = sum(
    linked.filter((e) => PERSONNEL.has(String(e.category))),
    (e) => num(e.amount),
  )
  const other = round2(
    (b.cost != null ? num(b.cost) : 0) +
      sum(
        linked.filter((e) => !PERSONNEL.has(String(e.category))),
        (e) => num(e.amount),
      ),
  )
  return { supplies, labor, other, total: round2(supplies + labor + other) }
}

/** A sale's total: the server's, or quantity x unit price while it waits to sync. */
function saleTotalOf(s: Row): number {
  if (s.total == null || s._dirty === true) return round2(num(s.quantity) * num(s.unit_price))
  return num(s.total)
}

/** Live payments per record id, up to `until` (inclusive) when given. */
function paidById(payments: Row[], until?: string): Map<string, number> {
  const out = new Map<string, number>()
  for (const p of payments) {
    if (until && dayOf(p.date) > until) continue
    const id = String(p.sale ?? p.expense ?? p.purchase ?? '')
    if (id) out.set(id, (out.get(id) ?? 0) + num(p.amount))
  }
  return out
}

export function statementData(
  snap: LocalSnapshot,
  start: string,
  end: string,
  level: FinancePlanLevel,
  facilityId: string | null,
): StatementData {
  const isPro = LEVEL_ORDER[level] >= LEVEL_ORDER.profesional
  const isEnterprise = level === 'enterprise'
  const within = (day: string) => day !== '' && day >= start && day <= end

  // Revenue: only registered sales, at their real price.
  const sales = (snap.sales ?? []).filter((x) => inFacility(x, facilityId) && within(dayOf(x.date)))
  const production_revenue = sum(sales, saleTotalOf)
  const revenue_by_product: Record<string, number> = {}
  for (const x of sales) {
    const product = String(x.product ?? '')
    revenue_by_product[product] = round2((revenue_by_product[product] ?? 0) + saleTotalOf(x))
  }
  // Animals given de baja by sale: the sale value counts in the month of the exit.
  const animal_sales = sum(
    snap.animals.filter(
      (a) => inFacility(a, facilityId) && a.exit_reason === 'venta' && within(dayOf(a.exited_at)),
    ),
    (a) => num(a.sale_value),
  )
  if (animal_sales) {
    revenue_by_product.animales = round2((revenue_by_product.animales ?? 0) + animal_sales)
  }
  const revenue_total = round2(production_revenue + animal_sales)

  const vaccines = snap.vaccines.filter((v) => {
    const facility = vaccineFacility(v, snap.animals)
    return (facilityId === null || facility === facilityId) && within(dayOf(v.applied_at))
  })
  // Supplies consumed by each event plus the extra cost written on it.
  const health_expenses = sum(
    vaccines,
    (v) => num(v.treatment_cost) + num(v.dose_quantity) * num(v.dose_unit_cost),
  )

  const inventory_value = sum(
    snap.supplies.filter((s) => inFacility(s, facilityId)),
    (s) => num(s.quantity) * num(s.unit_cost),
  )
  // Semilla has no Herramientas: the value does not apply and is not in the equity.
  const tools_value =
    level === 'semilla'
      ? 0
      : sum(
          snap.tools.filter((t) => inFacility(t, facilityId)),
          (t) => num(t.purchase_cost),
        )
  // The herd: animals given de baja and the dead are no longer worth anything here.
  const livestock_value = sum(
    snap.animals.filter((a) => inFacility(a, facilityId) && isHerdAnimal(a)),
    (a) => num(a.purchase_price),
  )
  const estimated_equity = round2(inventory_value + tools_value + livestock_value)

  // Acquisitions of the month; an animal with no acquisition date counts in none.
  const animal_expenses = sum(
    snap.animals.filter((a) => inFacility(a, facilityId) && within(dayOf(a.acquired_at))),
    (a) => num(a.purchase_price),
  )
  const crop_expenses = sum(
    (snap.crops ?? []).filter((c) => inFacility(c, facilityId) && within(dayOf(c.planting_date))),
    (c) => num(c.planting_cost) + num(c.maintenance_cost),
  )
  const supply_expenses = ledgerSupplyExpense(snap, within, facilityId)

  // Cost of sales: the units sold at their batch's unit cost.
  const allExpenses = snap.expenses ?? []
  const unitCost = new Map(snap.supplies.map((x) => [String(x.id), x.unit_cost]))
  const batchById = new Map(snap.batches.map((b) => [String(b.id), b]))
  const production_costs = sum(sales, (x) => {
    const b = x.batch ? batchById.get(String(x.batch)) : undefined
    if (!b || !(num(b.quantity) > 0)) return 0
    return num(x.quantity) * (batchCost(b, unitCost, allExpenses).total / num(b.quantity))
  })

  // Expenses not linked to a batch, in the month of their date.
  const periodExpenses = allExpenses.filter(
    (e) => inFacility(e, facilityId) && within(dayOf(e.date)) && !e.batch,
  )
  const personnel_expenses = sum(
    periodExpenses.filter((e) => PERSONNEL.has(String(e.category))),
    (e) => num(e.amount),
  )
  const other_expenses = sum(
    periodExpenses.filter((e) => !PERSONNEL.has(String(e.category))),
    (e) => num(e.amount),
  )

  // Cash and balances. A payment takes the facility of what it settles.
  const payments = snap.payments ?? []
  const periodPayments = payments.filter((x) => inFacility(x, facilityId) && within(dayOf(x.date)))
  const cash_in = round2(
    sum(
      periodPayments.filter((x) => x.direction === 'cobro'),
      (x) => num(x.amount),
    ) + animal_sales,
  )
  const cash_out = sum(
    periodPayments.filter((x) => x.direction === 'pago'),
    (x) => num(x.amount),
  )
  const paid = paidById(payments, end)
  const owed = (rows: Row[], amount: (r: Row) => number) =>
    sum(rows, (r) => Math.max(amount(r) - (paid.get(String(r.id)) ?? 0), 0))
  const upToEnd = (r: Row) =>
    inFacility(r, facilityId) && dayOf(r.date) !== '' && dayOf(r.date) <= end
  const receivable = owed((snap.sales ?? []).filter(upToEnd), saleTotalOf)
  const payable = round2(
    owed(allExpenses.filter(upToEnd), (e) => num(e.amount)) +
      owed(
        snap.purchases.filter((x) => upToEnd(x) && String(x.status) !== 'cancelada'),
        purchaseTotal,
      ),
  )
  // Every maintenance in the period, like the server; a maintenance takes its tool's facility.
  const liveTools = new Map(snap.tools.map((t) => [String(t.id), t]))
  const tool_expenses = !isPro
    ? 0
    : snap.toolMaintenances
      ? sum(
          snap.toolMaintenances.filter((m) => {
            const tool = liveTools.get(String(m.tool))
            return !!tool && inFacility(tool, facilityId) && within(dayOf(m.date))
          }),
          (m) => num(m.cost),
        )
      : sum(
          snap.tools.filter(
            (t) =>
              inFacility(t, facilityId) &&
              within(dayOf(t.last_maintenance)) &&
              t.maintenance_cost != null,
          ),
          (t) => num(t.maintenance_cost),
        )
  const loss_total = isPro
    ? sum(
        snap.losses.filter((l) => inFacility(l, facilityId) && within(dayOf(l.occurred_at))),
        (l) => num(l.estimated_value),
      )
    : 0

  const expenses_total = round2(
    health_expenses +
      animal_expenses +
      crop_expenses +
      supply_expenses +
      production_costs +
      personnel_expenses +
      other_expenses +
      tool_expenses +
      loss_total,
  )
  // Enterprise splits the expenses (losses apart) in fixed and variable, as the server does.
  const byCategory = (c: string) =>
    sum(
      periodExpenses.filter((e) => String(e.category) === c),
      (e) => num(e.amount),
    )
  const fixed_costs = isEnterprise
    ? round2(byCategory('salario') + byCategory('general') + tool_expenses)
    : 0
  const variable_costs = isEnterprise ? round2(expenses_total - fixed_costs - loss_total) : 0
  return {
    revenue_total,
    production_revenue,
    revenue_by_product,
    animal_sales,
    health_expenses,
    inventory_value,
    tools_value,
    livestock_value,
    estimated_equity,
    animal_expenses,
    crop_expenses,
    supply_expenses,
    production_costs,
    personnel_expenses,
    other_expenses,
    cash_in,
    cash_out,
    receivable,
    payable,
    tool_expenses,
    fixed_costs,
    variable_costs,
    loss_total,
    expenses_total,
    net_profit: round2(revenue_total - expenses_total),
  }
}

/** A purchase's total: what the server derived, or the items when it is still pending. */
export function purchaseTotal(p: Row): number {
  if (Array.isArray(p.items) && p.items.length > 0 && p.total_amount == null) {
    return round2(
      (p.items as Row[]).reduce((acc, i) => acc + num(i.quantity) * num(i.unit_cost), 0),
    )
  }
  if (p._dirty === true && Array.isArray(p.items)) {
    // A purchase edited offline: the stored total predates the new items.
    return round2(
      (p.items as Row[]).reduce((acc, i) => acc + num(i.quantity) * num(i.unit_cost), 0),
    )
  }
  return num(p.total_amount)
}

/** `GET /finance/summary/` for the current month, from the local data. */
export function financeSummary(
  snap: LocalSnapshot,
  level: FinancePlanLevel,
  facilityId: string | null,
  today: string = todayInBogota(),
  range?: { start: string; end: string },
): FinanceSummary {
  const { start, end } = range ?? monthBounds(today)
  const d = statementData(snap, start, end, level, facilityId)
  const isPro = LEVEL_ORDER[level] >= LEVEL_ORDER.profesional
  const inFac = (r: Row) => facilityId === null || r.facility === facilityId
  const unitCostBySupply = new Map(snap.supplies.map((s) => [String(s.id), num(s.unit_cost)]))
  const soldByBatch = new Map<string, number>()
  for (const s of snap.sales ?? []) {
    if (!s.batch) continue
    const id = String(s.batch)
    soldByBatch.set(id, (soldByBatch.get(id) ?? 0) + num(s.quantity))
  }
  const valorProduccion = round2(
    snap.batches
      .filter((b) => inFac(b) && num(b.quantity) > 0)
      .reduce((acc, b) => {
        const avail =
          b.available_quantity != null
            ? num(b.available_quantity)
            : num(b.quantity) - (soldByBatch.get(String(b.id)) ?? 0)
        if (avail <= 0) return acc
        const unit = batchCost(b, unitCostBySupply, snap.expenses ?? []).total / num(b.quantity)
        return acc + avail * unit
      }, 0),
  )
  const horasTrabajadas = round2(
    snap.batches
      .filter((b) => inFac(b) && dayOf(b.date) >= start && dayOf(b.date) <= end)
      .reduce((acc, b) => acc + num(b.hours_worked), 0) +
      snap.vaccines
        .filter((v) => {
          const fac = vaccineFacility(v, snap.animals)
          return (
            (facilityId === null || fac === facilityId) &&
            dayOf(v.applied_at) >= start &&
            dayOf(v.applied_at) <= end
          )
        })
        .reduce((acc, v) => acc + num(v.hours_worked), 0),
  )
  const suppliesById = new Map(snap.supplies.map((s) => [String(s.id), s]))
  const entradasInventario = round2(
    (snap.movements ?? [])
      .filter((m) => {
        const sup = suppliesById.get(String(m.supply))
        return sup && inFac(sup) && m.tipo === 'entrada' && m.day >= start && m.day <= end
      })
      .reduce((acc, m) => {
        const sup = suppliesById.get(String(m.supply))!
        const cost = m.unit_cost != null ? m.unit_cost : num(sup.unit_cost)
        return acc + num(m.cantidad) * cost
      }, 0),
  )
  const summary: FinanceSummary = {
    mes: monthLabel(start),
    period_start: start,
    period_end: end,
    plan_level: level,
    ingresos_mes: d.revenue_total,
    ingresos_produccion: d.production_revenue,
    ingresos_animales: d.animal_sales,
    ingresos_detalle: d.revenue_by_product,
    gastos_salud_mes: d.health_expenses,
    utilidad_estimada: d.net_profit,
    valor_inventario: d.inventory_value,
    valor_herramientas: d.tools_value,
    herramientas_aplica: level !== 'semilla',
    valor_hato: d.livestock_value,
    valor_produccion: valorProduccion,
    patrimonio_estimado: round2(d.estimated_equity + valorProduccion),
    horas_trabajadas: horasTrabajadas,
    entradas_inventario: entradasInventario,
    // The five categories are in every plan; Herramientas starts at Profesional.
    gastos: {
      animales: d.animal_expenses,
      salud: d.health_expenses,
      insumos: d.supply_expenses,
      cultivos: d.crop_expenses,
      produccion: d.production_costs,
      personal: d.personnel_expenses,
      otros: d.other_expenses,
      ...(isPro ? { herramientas: d.tool_expenses } : {}),
      total: d.expenses_total,
    },
    caja: { cobros: d.cash_in, pagos: d.cash_out, neto: round2(d.cash_in - d.cash_out) },
    saldos: { por_cobrar: d.receivable, por_pagar: d.payable },
    calculo: methodology(level),
  }
  if (isPro) summary.perdidas = d.loss_total
  if (level === 'enterprise') {
    summary.costos_fijos = d.fixed_costs
    summary.costos_variables = d.variable_costs
  }
  return summary
}

/** A statement as the API serves it, from the figures of a period. */
function backendStatementOf(
  d: StatementData,
  level: FinancePlanLevel,
  meta: {
    id: string
    facility: string | null
    start: string
    end: string
    type: BackendStatement['period_type']
    closed: boolean
    now: string
  },
): BackendStatement {
  const money = (n: number) => n.toFixed(2)
  const isPro = LEVEL_ORDER[level] >= LEVEL_ORDER.profesional
  const isEnterprise = level === 'enterprise'
  return {
    id: meta.id,
    facility: meta.facility,
    period_start: meta.start,
    period_end: meta.end,
    period_type: meta.type,
    plan_level: level,
    revenue_total: money(d.revenue_total),
    revenue_by_product: Object.fromEntries(
      Object.entries(d.revenue_by_product).map(([k, v]) => [k, money(v)]),
    ),
    health_expenses: money(d.health_expenses),
    expenses_total: money(d.expenses_total),
    net_profit: money(d.net_profit),
    inventory_value: money(d.inventory_value),
    ...(isPro ? { tools_value: money(d.tools_value) } : {}),
    tools_applicable: isPro,
    livestock_value: money(d.livestock_value),
    estimated_equity: money(d.estimated_equity),
    animal_expenses: money(d.animal_expenses),
    crop_expenses: money(d.crop_expenses),
    animal_sales: money(d.animal_sales),
    // Supply and production costs are in every plan now; tools start at Profesional.
    supply_expenses: money(d.supply_expenses),
    production_costs: money(d.production_costs),
    personnel_expenses: money(d.personnel_expenses),
    other_expenses: money(d.other_expenses),
    cash_in: money(d.cash_in),
    cash_out: money(d.cash_out),
    receivable: money(d.receivable),
    payable: money(d.payable),
    ...(isPro ? { tool_expenses: money(d.tool_expenses), loss_total: money(d.loss_total) } : {}),
    ...(isEnterprise
      ? {
          fixed_costs: money(d.fixed_costs),
          variable_costs: money(d.variable_costs),
        }
      : {}),
    is_closed: meta.closed,
    generated_at: meta.now,
  }
}

/**
 * The statement of the current month as `GET /finance/statements/` serves it,
 * so the history shows this month while offline: the consolidated one with
 * `facilityId` null, the one of that facility otherwise (a record with no
 * facility only counts in the consolidated one, like on the server). `saved`
 * is the saved history of that same scope; `id` reuses its statement of the
 * same period when there is one.
 */
export function currentStatement(
  snap: LocalSnapshot,
  level: FinancePlanLevel,
  facilityId: string | null,
  saved: BackendStatement[],
  today: string = todayInBogota(),
  now: string = new Date().toISOString(),
): BackendStatement {
  const { start, end } = monthBounds(today)
  const d = statementData(snap, start, end, level, facilityId)
  const existing = saved.find(
    (s) => s.period_start === start && s.period_end === end && s.period_type === 'mensual',
  )
  return backendStatementOf(d, level, {
    id: existing?.id ?? `local-${start}`,
    facility: facilityId,
    start,
    end,
    type: 'mensual',
    closed: existing?.is_closed ?? false,
    now,
  })
}

/**
 * The statement of any date range (`GET /finance/statements/range/`), computed
 * here from Dexie: the flows (income, expenses by category) are exact for the
 * records on this device; Semilla's supply expense (built from stock movements)
 * and the equity (always the value of today) are approximate, and the screen
 * says so. Scoped like the endpoint: consolidated with `facilityId` null, that
 * facility otherwise, where a record with no facility does not count.
 */
export function rangeStatement(
  snap: LocalSnapshot,
  level: FinancePlanLevel,
  start: string,
  end: string,
  facilityId: string | null,
  now: string = new Date().toISOString(),
): BackendStatement {
  const d = statementData(snap, start, end, level, facilityId)
  return {
    ...backendStatementOf(d, level, {
      id: `range-${start}-${end}`,
      facility: facilityId,
      start,
      end,
      type: 'personalizado',
      closed: false,
      now,
    }),
    generated_at: null,
    equity_as_of: 'today',
  }
}

/** The cost of the supplies a batch used, at each supply's current unit cost (null cost = 0). */
function batchSuppliesCost(b: Row, unitCost: Map<string, unknown>): number {
  let total = 0
  for (const item of Array.isArray(b.supplies_used) ? (b.supplies_used as Row[]) : []) {
    if (!item || typeof item !== 'object') continue
    const supplyId = item.supply_id ? String(item.supply_id) : null
    // The cost frozen when the line was consumed wins, as on the server.
    const cost = item.unit_cost ?? (supplyId ? unitCost.get(supplyId) : undefined)
    if (cost == null) continue
    total += num(item.quantity) * num(cost)
  }
  return round2(total)
}

/**
 * Cost and margin per batch (`compute_lote_cost`), ranked like the endpoint:
 * margin percentage descending, batches with no revenue last. `supplies_cost`
 * is what its supplies cost, `labor_cost` the personnel expenses linked to it
 * and `other_cost` its own extra cost (`cost`) plus the other linked expenses.
 * Revenue is what its sales brought in, or the projected price until it sells.
 */
export function loteCosts(
  snap: LocalSnapshot,
  facilityId: string | null,
  now: string = new Date().toISOString(),
): BackendLoteCost[] {
  const unitCost = new Map(snap.supplies.map((s) => [String(s.id), s.unit_cost]))
  const out: BackendLoteCost[] = []
  for (const b of snap.batches) {
    if (!inFacility(b, facilityId)) continue
    const cost = batchCost(b, unitCost, snap.expenses ?? [])
    const suppliesCost = cost.supplies
    const otherCost = cost.other
    const totalCost = cost.total
    // What its sales brought in; until something is sold, the projected price.
    const sold = sum(
      (snap.sales ?? []).filter((x) => x.batch === b.id),
      saleTotalOf,
    )
    const revenue =
      sold ||
      (b.sale_price != null && b.quantity != null ? round2(num(b.quantity) * num(b.sale_price)) : 0)
    const margin = round2(revenue - totalCost)
    out.push({
      id: String(b.id),
      batch: String(b.id),
      batch_code: String(b.batch_code ?? ''),
      product_type: String(b.product_type ?? ''),
      supplies_cost: suppliesCost.toFixed(2),
      labor_cost: cost.labor.toFixed(2),
      health_cost: '0.00',
      other_cost: otherCost.toFixed(2),
      total_cost: totalCost.toFixed(2),
      revenue: revenue.toFixed(2),
      margin: margin.toFixed(2),
      margin_pct: revenue > 0 ? ((margin / revenue) * 100).toFixed(2) : null,
      is_over_budget: totalCost > revenue,
      computed_at: typeof b.updated_at === 'string' ? b.updated_at : now,
      quantity: b.quantity == null ? null : String(b.quantity),
      unit_cost: num(b.quantity) > 0 ? (totalCost / num(b.quantity)).toFixed(2) : null,
    })
  }
  return out.sort((a, b) => {
    if (a.margin_pct === null && b.margin_pct === null) return 0
    if (a.margin_pct === null) return 1
    if (b.margin_pct === null) return -1
    return Number(b.margin_pct) - Number(a.margin_pct)
  })
}

/**
 * Profitability per crop (`GET /finance/crop-profitability/`), Profesional and above.
 * Income is the registered sales of the batches linked to the crop; costs are the planting
 * and cycle costs of the crop plus the supplies those batches used at each
 * supply's current unit cost (allocated, not an extra expense). The batch's own
 * `cost` is NOT part of the crop figures. A null cost counts as 0.
 */
export function cropProfitability(
  snap: LocalSnapshot,
  facilityId: string | null,
): CropProfitabilityResponse {
  const unitCost = new Map(snap.supplies.map((s) => [String(s.id), s.unit_cost]))
  const results: CropProfitabilityRow[] = (snap.crops ?? [])
    .filter((c) => inFacility(c, facilityId))
    .map((c) => {
      const linked = snap.batches.filter((b) => String(b.crop ?? '') === String(c.id))
      // The registered sales of the crop's batches, at their real price.
      const linkedIds = new Set(linked.map((b) => b.id))
      const ingresos = sum(
        (snap.sales ?? []).filter((x) => linkedIds.has(x.batch)),
        saleTotalOf,
      )
      const costo_siembra = round2(num(c.planting_cost))
      const costo_mantenimiento = round2(num(c.maintenance_cost))
      const costo_insumos = round2(
        linked.reduce((acc, b) => acc + batchSuppliesCost(b, unitCost), 0),
      )
      const costos_total = round2(costo_siembra + costo_mantenimiento + costo_insumos)
      const utilidad = round2(ingresos - costos_total)
      return {
        crop: String(c.id),
        code: String(c.code ?? ''),
        type: String(c.type ?? ''),
        variety: String(c.variety ?? ''),
        status: String(c.status ?? ''),
        close_reason: (c.close_reason as string | null | undefined) ?? null,
        closed_at: (c.closed_at as string | null | undefined) ?? null,
        loss_cause: String(c.loss_cause ?? ''),
        planting_date: String(c.planting_date ?? ''),
        area_hectares: num(c.area_hectares),
        facility: (c.facility as string | null | undefined) ?? null,
        batches: linked.length,
        ingresos,
        costo_siembra,
        costo_mantenimiento,
        costo_insumos,
        costos_total,
        utilidad,
        margen_pct: ingresos > 0 ? round2((utilidad / ingresos) * 100) : null,
      }
    })
    // Best margin first, crops with no income last, like the endpoint.
    .sort((a, b) => {
      if (a.margen_pct === null && b.margen_pct === null) return a.code.localeCompare(b.code)
      if (a.margen_pct === null) return 1
      if (b.margen_pct === null) return -1
      return b.margen_pct - a.margen_pct
    })
  return {
    facility: facilityId,
    count: results.length,
    results,
    calculo: {
      ingresos:
        'Lo que vendiste de los lotes de producción ligados a este cultivo (cantidad x precio de venta).',
      costo_siembra: 'El costo de siembra que registraste en el cultivo.',
      costo_mantenimiento: 'El costo de ciclo o mantenimiento que registraste en el cultivo.',
      costo_insumos:
        'Lo que costaron los insumos usados en los lotes ligados al cultivo, al costo unitario actual de cada insumo. Es un reparto: no es un gasto adicional.',
      costos_total: 'Siembra + mantenimiento + insumos de los lotes del cultivo.',
      utilidad: 'Ingresos menos costos totales.',
      margen_pct: 'Utilidad dividida entre los ingresos. Sin ingresos no hay margen.',
    },
  }
}

export const ANIMAL_PROFITABILITY_NOTE =
  'Solo animales vendidos. Ingresos: el valor de venta. Costos: el precio de compra más insumos, costo extra y gastos vinculados de sus eventos de salud. Utilidad: ingresos menos costos. No incluye lo que el animal produjo (leche) ni lo que comió, porque esos registros no quedan ligados a un animal.'

/**
 * Profitability per sold animal (`GET /finance/animal-profitability/`),
 * Profesional and above, mirror of `finance/services.py::animal_profitability`: sale value
 * against purchase price plus the complete direct cost of its live health records.
 * Only animals that left by sale; newest exit first, then by code.
 */
export function animalProfitability(
  snap: LocalSnapshot,
  facilityId: string | null,
): AnimalProfitabilityResponse {
  const results: AnimalProfitabilityRow[] = snap.animals
    .filter((a) => a.exit_reason === 'venta' && inFacility(a, facilityId))
    .map((a) => {
      const ingresos = round2(num(a.sale_value))
      const costo_compra = round2(num(a.purchase_price))
      const healthEvents = snap.vaccines.filter((v) => String(v.animal) === String(a.id))
      const costo_salud = round2(
        healthEvents.reduce((total, event) => {
          const product =
            event.product_cost == null
              ? num(event.dose_quantity) * num(event.dose_unit_cost)
              : num(event.product_cost)
          const linked = (snap.expenses ?? [])
            .filter(
              (expense) =>
                !expense.deleted_at &&
                ((expense.health_events as string[] | undefined) ?? []).includes(String(event.id)),
            )
            .reduce(
              (sum, expense) =>
                sum +
                num(expense.amount) /
                  Math.max(1, (expense.health_events as string[] | undefined)?.length ?? 0),
              0,
            )
          return total + product + num(event.treatment_cost) + linked
        }, 0),
      )
      const costos_total = round2(costo_compra + costo_salud)
      const utilidad = round2(ingresos - costos_total)
      return {
        animal: String(a.id),
        code: String(a.code ?? ''),
        name: String(a.name ?? ''),
        type: String(a.type ?? ''),
        breed: String(a.breed ?? ''),
        acquired_at: a.acquired_at ? String(a.acquired_at) : null,
        exited_at: a.exited_at ? String(a.exited_at) : null,
        facility: (a.facility as string | null | undefined) ?? null,
        ingresos,
        costo_compra,
        costo_salud,
        costos_total,
        utilidad,
        margen_pct: ingresos > 0 ? round2((utilidad / ingresos) * 100) : null,
      }
    })
    .sort(
      (x, y) =>
        (y.exited_at ?? '').localeCompare(x.exited_at ?? '') || x.code.localeCompare(y.code),
    )
  return {
    facility: facilityId,
    count: results.length,
    results,
    calculo: ANIMAL_PROFITABILITY_NOTE,
  }
}
