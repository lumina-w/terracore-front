import { db } from './db'
import { isNextDoseDueWithin, isNextDoseExpired } from '@/features/salud-animal/doseStatus'
import { roundQty } from '@/lib/quantity'
import { provisionalDeltas, withProvisionalStock } from './localEffects'
import { todayInBogota } from './dates'
import { readMovementLedger, type LedgerEntry } from './localMovements'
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
  /** Stock movements known on this device (`lib/localMovements.ts`), for Semilla's supply expense. */
  movements?: LedgerEntry[]
}

/** Live (not soft-deleted) rows of every table the metrics read. */
export async function readSnapshot(): Promise<LocalSnapshot> {
  const live = (rows: Row[]) => rows.filter((r) => !r.deleted_at)
  const deltas = await provisionalDeltas()
  const [animals, supplies, tools, batches, vaccines, purchases, losses, crops, movements] =
    await Promise.all([
      db.animals.toArray(),
      db.supplies.toArray(),
      db.tools.toArray(),
      db.production_batches.toArray(),
      db.vaccine_records.toArray(),
      db.purchases.toArray(),
      db.losses.toArray(),
      db.crops.toArray(),
      readMovementLedger(),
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
  }
}

// ── Small helpers ───────────────────────────────────────────────────────────

const num = (v: unknown): number => {
  const n = Number(v ?? 0)
  return Number.isFinite(n) ? n : 0
}

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100

/** An animal that is still in the herd: not given de baja and not fallecido. */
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

/** Vaccines inherit the facility of their animal, which is the single source of truth. */
function vaccineFacility(v: Row, animals: Row[]): string | null {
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
    if (!inFacility(b, facilityId) || day < from || day > to) continue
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

  // `get_filtered_vaccine_records`: `exitoso` never counts as expired or due.
  const vaccines = snap.vaccines.filter(
    (v) => vaccineFacility(v, snap.animals) === facilityId || facilityId === null,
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
    'Inventario + hato + herramientas (esta última solo si tu plan incluye Herramientas).',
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
    'Insumos',
    (level) =>
      LEVEL_ORDER[level] >= LEVEL_ORDER.profesional
        ? 'Total de las compras del mes, sin contar las canceladas.'
        : 'Las entradas de stock del mes valoradas al costo unitario que tenía el insumo en ese momento, menos las salidas con costo.',
  ],
  [
    'gastos.salud',
    'semilla',
    'Salud animal',
    'Suma del costo de tratamiento de los registros de vacunación aplicados en el mes.',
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
    'Producción',
    'Suma del costo extra (sin insumos) registrado en los lotes de producción del mes.',
  ],
  [
    'gastos.herramientas',
    'profesional',
    'Mantenimiento de herramientas',
    'Suma del costo de mantenimiento de las herramientas cuyo último mantenimiento fue en el mes.',
  ],
  [
    'gastos.total',
    'semilla',
    'Total de gastos',
    (level) =>
      level === 'semilla'
        ? 'Animales + insumos + salud + cultivos + producción.'
        : level === 'profesional'
          ? 'Animales + insumos + salud + cultivos + producción + mantenimiento de herramientas.'
          : 'Animales + insumos + salud + cultivos + producción + mantenimiento de herramientas + pérdidas.',
  ],
  [
    'perdidas',
    'enterprise',
    'Pérdidas',
    'Suma del valor estimado de las pérdidas registradas con fecha del mes.',
  ],
  [
    'costos_fijos',
    'enterprise',
    'Costos fijos',
    'Todavía no hay una fuente de datos para costos fijos: se muestra en 0.',
  ],
  [
    'costos_variables',
    'enterprise',
    'Costos variables',
    'Todavía no hay una fuente de datos para costos variables: se muestra en 0.',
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
  production_costs: number
  tool_expenses: number
  fixed_costs: number
  variable_costs: number
  loss_total: number
  expenses_total: number
  net_profit: number
}

const sum = (rows: Row[], pick: (r: Row) => number): number =>
  round2(rows.reduce((acc, r) => acc + pick(r), 0))

/**
 * Semilla's supply expense: the entradas of the period at the unit cost they
 * carried, minus the salidas that carry one. Out of the movements this device
 * knows (see `localMovements.ts`).
 */
function ledgerSupplyExpense(
  snap: LocalSnapshot,
  within: (day: string) => boolean,
  facilityId: string | null,
): number {
  const facilityOf = new Map(snap.supplies.map((s) => [String(s.id), s]))
  let total = 0
  for (const m of snap.movements ?? []) {
    if (!within(m.day) || m.unit_cost == null) continue
    const supply = facilityOf.get(m.supply)
    if (facilityId !== null && (!supply || !inFacility(supply, facilityId))) continue
    const value = m.cantidad * m.unit_cost
    total += m.tipo === 'entrada' ? value : -value
  }
  return round2(total)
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

  const batches = snap.batches.filter(
    (b) => inFacility(b, facilityId) && within(dayOf(b.date)) && b.sale_price != null,
  )
  const production_revenue = sum(batches, (b) => num(b.quantity) * num(b.sale_price))
  const revenue_by_product: Record<string, number> = {}
  for (const b of batches) {
    const type = String(b.product_type ?? '')
    revenue_by_product[type] = round2(
      (revenue_by_product[type] ?? 0) + num(b.quantity) * num(b.sale_price),
    )
  }
  // Animals given de baja: the sale value counts in the month of the exit.
  const animal_sales = sum(
    snap.animals.filter(
      (a) => inFacility(a, facilityId) && a.exit_reason != null && within(dayOf(a.exited_at)),
    ),
    (a) => num(a.sale_value),
  )
  const revenue_total = round2(production_revenue + animal_sales)

  const vaccines = snap.vaccines.filter((v) => {
    const facility = vaccineFacility(v, snap.animals)
    return (facilityId === null || facility === facilityId) && within(dayOf(v.applied_at))
  })
  const health_expenses = sum(vaccines, (v) => num(v.treatment_cost))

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
  const supply_expenses = isPro
    ? sum(
        snap.purchases.filter(
          (p) =>
            inFacility(p, facilityId) && within(dayOf(p.date)) && String(p.status) !== 'cancelada',
        ),
        (p) => purchaseTotal(p),
      )
    : ledgerSupplyExpense(snap, within, facilityId)
  // The extra cost of a batch (without its supplies) counts in every plan now.
  const production_costs = sum(
    snap.batches.filter(
      (b) => inFacility(b, facilityId) && within(dayOf(b.date)) && b.cost != null,
    ),
    (b) => num(b.cost),
  )
  const tool_expenses = isPro
    ? sum(
        snap.tools.filter(
          (t) =>
            inFacility(t, facilityId) &&
            within(dayOf(t.last_maintenance)) &&
            t.maintenance_cost != null,
        ),
        (t) => num(t.maintenance_cost),
      )
    : 0
  const loss_total = isEnterprise
    ? sum(
        snap.losses.filter((l) => inFacility(l, facilityId) && within(dayOf(l.occurred_at))),
        (l) => num(l.estimated_value),
      )
    : 0

  const fixed_costs = 0
  const variable_costs = 0
  const expenses_total = round2(
    health_expenses +
      animal_expenses +
      crop_expenses +
      supply_expenses +
      production_costs +
      tool_expenses +
      fixed_costs +
      variable_costs +
      loss_total,
  )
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
): FinanceSummary {
  const { start, end } = monthBounds(today)
  const d = statementData(snap, start, end, level, facilityId)
  const isPro = LEVEL_ORDER[level] >= LEVEL_ORDER.profesional
  const summary: FinanceSummary = {
    mes: monthLabel(today),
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
    patrimonio_estimado: d.estimated_equity,
    // The five categories are in every plan; Herramientas starts at Profesional.
    gastos: {
      animales: d.animal_expenses,
      salud: d.health_expenses,
      insumos: d.supply_expenses,
      cultivos: d.crop_expenses,
      produccion: d.production_costs,
      ...(isPro ? { herramientas: d.tool_expenses } : {}),
      total: d.expenses_total,
    },
    calculo: methodology(level),
  }
  if (level === 'enterprise') {
    summary.costos_fijos = d.fixed_costs
    summary.costos_variables = d.variable_costs
    summary.perdidas = d.loss_total
  }
  return summary
}

/** A statement as the API serves it, from the figures of a period. */
function backendStatementOf(
  d: StatementData,
  level: FinancePlanLevel,
  meta: {
    id: string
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
    ...(isPro ? { tool_expenses: money(d.tool_expenses) } : {}),
    ...(isEnterprise
      ? {
          fixed_costs: money(d.fixed_costs),
          variable_costs: money(d.variable_costs),
          loss_total: money(d.loss_total),
        }
      : {}),
    is_closed: meta.closed,
    generated_at: meta.now,
  }
}

/**
 * The statement of the current month as `GET /finance/statements/` serves it
 * (consolidated, company-wide), so the history shows this month while offline.
 * `id` reuses the saved statement of the same period when there is one.
 */
export function currentStatement(
  snap: LocalSnapshot,
  level: FinancePlanLevel,
  saved: BackendStatement[],
  today: string = todayInBogota(),
  now: string = new Date().toISOString(),
): BackendStatement {
  const { start, end } = monthBounds(today)
  const d = statementData(snap, start, end, level, null)
  const existing = saved.find(
    (s) => s.period_start === start && s.period_end === end && s.period_type === 'mensual',
  )
  return backendStatementOf(d, level, {
    id: existing?.id ?? `local-${start}`,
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
 * says so. Consolidated, like the endpoint.
 */
export function rangeStatement(
  snap: LocalSnapshot,
  level: FinancePlanLevel,
  start: string,
  end: string,
  now: string = new Date().toISOString(),
): BackendStatement {
  const d = statementData(snap, start, end, level, null)
  return {
    ...backendStatementOf(d, level, {
      id: `range-${start}-${end}`,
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
    const cost = (supplyId ? unitCost.get(supplyId) : undefined) ?? item.unit_cost
    if (cost == null) continue
    total += num(item.quantity) * num(cost)
  }
  return round2(total)
}

/**
 * Cost and margin per batch (`compute_lote_cost`), ranked like the endpoint:
 * margin percentage descending, batches with no revenue last. `other_cost` is
 * the batch's own extra cost (`cost`), `supplies_cost` what its supplies cost,
 * and the total is the two. Labor and health are 0 on the server too.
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
    const suppliesCost = batchSuppliesCost(b, unitCost)
    const otherCost = b.cost != null ? round2(num(b.cost)) : 0
    const totalCost = round2(suppliesCost + otherCost)
    const revenue =
      b.sale_price != null && b.quantity != null ? round2(num(b.quantity) * num(b.sale_price)) : 0
    const margin = round2(revenue - totalCost)
    out.push({
      id: String(b.id),
      batch: String(b.id),
      batch_code: String(b.batch_code ?? ''),
      product_type: String(b.product_type ?? ''),
      supplies_cost: suppliesCost.toFixed(2),
      labor_cost: '0.00',
      health_cost: '0.00',
      other_cost: otherCost.toFixed(2),
      total_cost: totalCost.toFixed(2),
      revenue: revenue.toFixed(2),
      margin: margin.toFixed(2),
      margin_pct: revenue > 0 ? ((margin / revenue) * 100).toFixed(2) : null,
      is_over_budget: totalCost > revenue,
      computed_at: typeof b.updated_at === 'string' ? b.updated_at : now,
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
 * Profitability per crop (`GET /finance/crop-profitability/`), every plan.
 * Income is what the batches linked to the crop sold; costs are the planting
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
      const ingresos = sum(linked, (b) =>
        b.sale_price != null && b.quantity != null ? num(b.quantity) * num(b.sale_price) : 0,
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
  'Solo animales vendidos. Ingresos: el valor de venta. Costos: el precio de compra más el costo de tratamiento de sus registros de salud. Utilidad: ingresos menos costos. No incluye lo que el animal produjo (leche) ni lo que comió, porque esos registros no quedan ligados a un animal.'

/**
 * Profitability per sold animal (`GET /finance/animal-profitability/`), every
 * plan, mirror of `finance/services.py::animal_profitability`: sale value
 * against purchase price plus the treatment cost of its live health records.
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
      const costo_salud = round2(
        sum(
          snap.vaccines.filter((v) => String(v.animal) === String(a.id)),
          (v) => num(v.treatment_cost),
        ),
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
