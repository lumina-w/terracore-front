export type FinancePlanLevel = 'semilla' | 'profesional' | 'enterprise'

/**
 * GET /finance/summary/ payload. It is already numeric and named for the UI, so
 * it is consumed as-is: the optional blocks are the plan gate (`gastos` from
 * profesional, `costos_*`/`perdidas` from enterprise).
 */
export interface ExpenseBreakdown {
  /** What was paid for the animals acquired in the month. */
  animales?: number
  salud: number
  /** Supplies consumed outside a batch or a health event, at their unit cost. */
  insumos: number
  /** Planting and cycle cost of the crops planted in the month. */
  cultivos?: number
  /** Cost of sales: the batch cost of the units sold in the period. */
  produccion: number
  /** Salaries, day wages and contractors not linked to a batch. */
  personal?: number
  /** Every other expense not linked to a batch (vet, diagnosis, transport...). */
  otros?: number
  /** Profesional and Enterprise only (Semilla has no Herramientas). */
  herramientas?: number
  total: number
}

export interface FinanceSummary {
  mes: string
  period_start: string
  period_end: string
  plan_level: FinancePlanLevel
  /** All sales recorded in the month: production lots, animals, supplies and tools. */
  ingresos_mes: number
  ingresos_produccion?: number
  ingresos_lotes_pecuarios?: number
  ingresos_lotes_agricolas?: number
  ingresos_animales?: number
  ingresos_insumos?: number
  ingresos_herramientas?: number
  ingresos_detalle: Record<string, number>
  gastos_salud_mes: number
  utilidad_estimada: number
  valor_inventario: number
  valor_herramientas: number
  /** False on Semilla: the plan has no Herramientas, so the value is 0 and is not in the equity. */
  herramientas_aplica?: boolean
  valor_hato: number
  valor_produccion?: number
  patrimonio_estimado: number
  horas_trabajadas?: number
  entradas_inventario?: number
  /** Every plan, since Semilla now has the five categories. */
  gastos?: ExpenseBreakdown
  costos_fijos?: number
  costos_variables?: number
  perdidas?: number
  /** Collections minus payments of the period. Never part of the result. */
  caja?: CashMovement
  /** What is still owed at the end of the period. */
  saldos?: Balances
  /** How the backend computes each value the plan shows, keyed by field (`gastos.total`...). */
  calculo?: Record<string, { label: string; formula: string }>
}

export interface CashMovement {
  cobros: number
  pagos: number
  neto: number
}

export interface Balances {
  por_cobrar: number
  por_pagar: number
}

export type StatementPeriodType = 'mensual' | 'trimestral' | 'anual' | 'personalizado'

export interface BackendStatement {
  id: string
  /**
   * Whose statement it is: a facility id, or `null` for the consolidated one.
   * Absent on a backend from before the history existed per facility, where
   * every statement is consolidated.
   */
  facility?: string | null
  period_start: string
  period_end: string
  period_type: StatementPeriodType
  plan_level: FinancePlanLevel
  revenue_total: string
  revenue_by_product: Record<string, string>
  health_expenses: string
  expenses_total: string
  net_profit: string
  inventory_value: string
  /** Absent on Semilla, where Herramientas does not apply. */
  tools_value?: string
  tools_applicable?: boolean
  livestock_value: string
  estimated_equity: string
  /** New in every plan: acquisitions of animals and the cost of the crops of the period. */
  animal_expenses?: string
  crop_expenses?: string
  /** Animal sales, already included in `revenue_total`. */
  animal_sales?: string
  supply_expenses?: string
  production_costs?: string
  tool_expenses?: string
  personnel_expenses?: string
  other_expenses?: string
  cash_in?: string
  cash_out?: string
  receivable?: string
  payable?: string
  fixed_costs?: string
  variable_costs?: string
  loss_total?: string
  cost_structure?: Record<string, string>
  is_closed: boolean
  /** Null on a ranged statement: it is computed on demand, not saved. */
  generated_at: string | null
  /** Only on a ranged statement: the text to show under the equity figures. */
  equity_note?: string
  /** Only on a ranged statement: the equity figures are the value of today, not of the range's end. */
  equity_as_of?: 'today'
}

/** Fields the caller's plan does not include arrive absent and stay `null`. */
export interface Statement {
  id: string
  periodStart: string
  periodEnd: string
  periodType: StatementPeriodType
  planLevel: FinancePlanLevel
  revenueTotal: number
  revenueByProduct: Record<string, number>
  healthExpenses: number
  expensesTotal: number
  netProfit: number
  inventoryValue: number
  toolsValue: number
  /** False when the plan has no Herramientas: the value is hidden and not in the equity. */
  toolsApplicable: boolean
  livestockValue: number
  estimatedEquity: number
  /** Statements saved before these categories existed show 0. */
  animalExpenses: number
  cropExpenses: number
  animalSales: number
  supplyExpenses: number | null
  productionCosts: number | null
  toolExpenses: number | null
  personnelExpenses: number | null
  otherExpenses: number | null
  cashIn: number | null
  cashOut: number | null
  receivable: number | null
  payable: number | null
  fixedCosts: number | null
  variableCosts: number | null
  lossTotal: number | null
  costStructure: Record<string, number> | null
  isClosed: boolean
  generatedAt: string | null
  /** The server's note about the equity of a ranged statement. */
  equityNote: string | null
  /** 'today' on a ranged statement: the patrimonio is today's, not the range end's. */
  equityAsOf: 'today' | null
}

export interface BackendLoteCost {
  id: string
  batch: string
  batch_code: string
  product_type: string
  supplies_cost: string
  labor_cost: string
  health_cost: string
  other_cost: string
  total_cost: string
  revenue: string
  margin: string
  margin_pct: string | null
  is_over_budget: boolean
  computed_at: string
  /** Quantity produced and total cost per unit; absent on an older backend. */
  quantity?: string | null
  unit_cost?: string | null
}

export interface LoteCost {
  id: string
  batch: string
  batchCode: string
  productType: string
  suppliesCost: number
  laborCost: number
  healthCost: number
  otherCost: number
  totalCost: number
  revenue: number
  margin: number
  marginPct: number | null
  isOverBudget: boolean
  computedAt: string
  /** Units produced by the lot; null when the backend did not provide it. */
  quantity: number | null
  /** Total cost per unit produced; null when the batch has no quantity. */
  unitCost: number | null
}

export interface BackendSupplier {
  id: string
  name: string
  nit: string
  contact_name: string
  phone: string
  email: string
  address: string
  notes: string
  is_active: boolean
  created_at: string
  /** Set on rows read from Dexie: the change has not reached the server yet. */
  _dirty?: boolean
}

export interface Supplier {
  id: string
  name: string
  nit: string
  contactName: string
  phone: string
  email: string
  address: string
  notes: string
  isActive: boolean
  createdAt: string
  /** True while a change of this supplier waits to sync. */
  pending?: boolean
}

export type SupplierDraft = Omit<Supplier, 'id' | 'createdAt' | 'pending'>

export type PurchaseStatus = 'pendiente' | 'recibida' | 'pagada' | 'cancelada'

export interface BackendPurchaseItem {
  id: string
  supply: string | null
  description: string
  quantity: string
  unit_cost: string
  subtotal?: string
}

export interface BackendPurchase {
  id: string
  supplier: string
  supplier_name?: string
  facility: string | null
  date: string
  invoice_number: string
  status: PurchaseStatus
  total_amount?: string
  notes: string
  items: BackendPurchaseItem[]
  created_at?: string
  _dirty?: boolean
}

export interface PurchaseItem {
  supply: string | null
  description: string
  quantity: number
  unitCost: number
  subtotal: number
}

export interface Purchase {
  id: string
  supplier: string
  supplierName: string
  /** null means the purchase is unassigned: it only shows in the consolidated view. */
  facility: string | null
  date: string
  invoiceNumber: string
  status: PurchaseStatus
  totalAmount: number
  notes: string
  items: PurchaseItem[]
  createdAt?: string
  /** True while a change of this purchase waits to sync. */
  pending?: boolean
}

/** `total_amount` is derived by the backend from the items, never sent. */
export type PurchaseDraft = Omit<
  Purchase,
  'id' | 'supplierName' | 'totalAmount' | 'createdAt' | 'pending'
>

export type LossCause = 'enfermedad' | 'mortalidad' | 'desperdicio' | 'robo' | 'clima' | 'otro'

export interface BackendLossRecord {
  id: string
  cause: LossCause
  facility: string | null
  description: string
  /** Missing on a record saved by a backend from before the field. */
  notes?: string
  estimated_value: string
  occurred_at: string
  animal: string | null
  batch: string | null
  supply: string | null
  quantity: string | null
  recorded_by: string | null
  recorded_by_name: string | null
  created_at: string
  _dirty?: boolean
}

export interface LossRecord {
  id: string
  cause: LossCause
  /** null means the record is unassigned: it only shows in the consolidated view. */
  facility: string | null
  description: string
  notes: string
  estimatedValue: number
  occurredAt: string
  animal: string | null
  batch: string | null
  supply: string | null
  quantity: number | null
  recordedByName: string
  createdAt: string
  /** True while a change of this record waits to sync. */
  pending?: boolean
}

export type LossDraft = Omit<LossRecord, 'id' | 'recordedByName' | 'createdAt' | 'pending'>

/** One crop of `GET /finance/crop-profitability/`, Profesional and above. Money arrives as numbers or decimal text. */
export interface CropProfitabilityRow {
  crop: string
  code: string
  type: string
  /** Free-text crop name; empty on rows from before the categories. */
  name?: string
  variety: string
  status: string
  /** How the cycle ended; null (or absent on an older backend) while it is open. */
  close_reason?: string | null
  closed_at?: string | null
  loss_cause?: string
  planting_date: string
  area_hectares: number | string
  facility: string | null
  /** How many batches of production are linked to the crop. */
  batches: number
  ingresos: number | string
  costo_siembra: number | string
  costo_mantenimiento: number | string
  costo_insumos: number | string
  costos_total: number | string
  utilidad: number | string
  margen_pct: number | string | null
}

/** One sold animal of `GET /finance/animal-profitability/`, Profesional and above. */
export interface AnimalProfitabilityRow {
  animal: string
  code: string
  name: string
  type: string
  breed: string
  acquired_at: string | null
  exited_at: string | null
  facility: string | null
  ingresos: number | string
  costo_compra: number | string
  costo_salud: number | string
  costos_total: number | string
  utilidad: number | string
  margen_pct: number | string | null
}

export interface AnimalProfitabilityResponse {
  facility: string | null
  count: number
  results: AnimalProfitabilityRow[]
  /** Plain-Spanish explanation of the figures. */
  calculo?: string
}

export interface CropProfitabilityResponse {
  facility: string | null
  count: number
  results: CropProfitabilityRow[]
  /** Plain-Spanish explanation of the figures (string from API, or per-figure map offline). */
  calculo?: string | Record<string, string>
}
