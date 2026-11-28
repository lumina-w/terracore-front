/**
 * The money records of Finanzas (Semilla): workers, the expenses and sales of
 * the farm, the hours worked and the payments that settle a sale, an expense
 * or a purchase. `Backend*` is the REST and `/sync/` shape; the rest is what
 * the screens use.
 */

export type WorkerPayType = 'salario' | 'jornal' | 'contratista'

export const WORKER_PAY_TYPE_LABEL: Record<WorkerPayType, string> = {
  salario: 'Salario',
  jornal: 'Jornal',
  contratista: 'Contratista',
}

export interface BackendWorker {
  id: string
  name: string
  facility: string | null
  document?: string
  phone?: string
  user?: string | null
  pay_type: WorkerPayType
  rate?: string | number | null
  is_active: boolean
  notes?: string
  created_at?: string
  _dirty?: boolean
}

export interface Worker {
  id: string
  name: string
  facility: string | null
  document: string
  phone: string
  /** Active TerraCore account that owns the worker's hours on new records. */
  user: string | null
  payType: WorkerPayType
  rate: number | null
  isActive: boolean
  notes: string
  createdAt?: string
  pending?: boolean
}

export type WorkerDraft = Omit<Worker, 'id' | 'createdAt' | 'pending'>

export type ExpenseCategory =
  | 'salario'
  | 'jornal'
  | 'contratista'
  | 'veterinario'
  | 'diagnostico'
  | 'transporte'
  | 'hospitalizacion'
  | 'general'

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  salario: 'Salario',
  jornal: 'Jornal',
  contratista: 'Pago a contratista',
  veterinario: 'Servicio veterinario',
  diagnostico: 'Diagnóstico y laboratorio',
  transporte: 'Transporte',
  hospitalizacion: 'Hospitalización',
  general: 'Gasto general',
}

/** Personnel categories: they go to "Gastos de personal" in the summary. */
export const PERSONNEL_CATEGORIES: readonly ExpenseCategory[] = ['salario', 'jornal', 'contratista']

export interface BackendExpense {
  id: string
  category: ExpenseCategory
  description: string
  facility: string | null
  date: string
  period_start?: string | null
  period_end?: string | null
  amount: string | number
  worker?: string | null
  supplier?: string | null
  batch?: string | null
  health_events?: string[]
  notes?: string
  created_at?: string
  _dirty?: boolean
}

export interface Expense {
  id: string
  category: ExpenseCategory
  description: string
  facility: string | null
  date: string
  periodStart: string | null
  periodEnd: string | null
  amount: number
  worker: string | null
  supplier: string | null
  /** Linked to a batch: part of its cost, not an expense of the month. */
  batch: string | null
  /** Health events it covered; split evenly among them for their direct cost. */
  healthEvents: string[]
  notes: string
  createdAt?: string
  pending?: boolean
}

export type ExpenseDraft = Omit<Expense, 'id' | 'createdAt' | 'pending'>

export interface BackendWorkLog {
  id: string
  worker: string
  facility: string | null
  date: string
  hours: string | number
  activity: string
  batch?: string | null
  health_event?: string | null
  notes?: string
  created_at?: string
  _dirty?: boolean
}

export interface WorkLog {
  id: string
  worker: string
  facility: string | null
  date: string
  hours: number
  activity: string
  batch: string | null
  healthEvent: string | null
  notes: string
  createdAt?: string
  pending?: boolean
}

export type WorkLogDraft = Omit<WorkLog, 'id' | 'createdAt' | 'pending'>

export interface BackendSale {
  id: string
  date: string
  customer?: string
  facility: string | null
  batch?: string | null
  product: string
  quantity: string | number
  unit?: string
  unit_price: string | number
  total?: string | number
  notes?: string
  created_at?: string
  _dirty?: boolean
}

export interface Sale {
  id: string
  date: string
  customer: string
  facility: string | null
  /** The production batch it came from: its quantity is taken out of what the batch has left. */
  batch: string | null
  product: string
  quantity: number
  unit: string
  unitPrice: number
  total: number
  notes: string
  createdAt?: string
  pending?: boolean
}

export type SaleDraft = Omit<Sale, 'id' | 'total' | 'createdAt' | 'pending'>

export type PaymentMethod = 'efectivo' | 'transferencia' | 'otro'

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  otro: 'Otro',
}

/** What a payment settles: a sale (a collection) or an expense or purchase (a payment). */
export type PaymentTarget = 'sale' | 'expense' | 'purchase'

export interface BackendPayment {
  id: string
  direction: 'cobro' | 'pago'
  facility: string | null
  sale: string | null
  expense: string | null
  purchase: string | null
  date: string
  amount: string | number
  method: PaymentMethod
  notes?: string
  created_at?: string
  _dirty?: boolean
}

export interface Payment {
  id: string
  direction: 'cobro' | 'pago'
  facility: string | null
  target: PaymentTarget
  targetId: string
  date: string
  amount: number
  method: PaymentMethod
  notes: string
  createdAt?: string
  pending?: boolean
}

export interface PaymentDraft {
  target: PaymentTarget
  targetId: string
  date: string
  amount: number
  method: PaymentMethod
  notes: string
}

/** A figure of the summary whose records can be listed (`/finance/summary/detail/`). */
export type DetailFigure =
  | 'ventas'
  | 'lotes_vendidos'
  | 'lotes_pecuarios_vendidos'
  | 'lotes_agricolas_vendidos'
  | 'insumos_vendidos'
  | 'herramientas_vendidas'
  | 'animales_vendidos'
  | 'compra_animales'
  | 'cultivos'
  | 'insumos'
  | 'costo_ventas'
  | 'personal'
  | 'otros_gastos'
  | 'salud'
  | 'cobros'
  | 'pagos'
  | 'por_cobrar'
  | 'por_pagar'
  | 'herramientas'
  | 'perdidas'

export interface DetailRow {
  model:
    | 'sale'
    | 'expense'
    | 'purchase'
    | 'payment'
    | 'animal'
    | 'health_event'
    | 'crop'
    | 'supply'
    | 'tool'
    | 'loss'
  id: string
  date: string | null
  label: string
  amount: number
  parent_model?: 'sale' | 'expense' | 'purchase'
  parent_id?: string
}

export interface DetailResponse {
  figure: DetailFigure
  period_start: string
  period_end: string
  count: number
  total: number
  results: DetailRow[]
}
