import type {
  BackendExpense,
  BackendPayment,
  BackendSale,
  BackendWorkLog,
  BackendWorker,
  Expense,
  ExpenseDraft,
  Payment,
  PaymentDraft,
  Sale,
  SaleDraft,
  WorkLog,
  WorkLogDraft,
  Worker,
  WorkerDraft,
} from '@/features/finance/moneyTypes'

function num(v: string | number | null | undefined): number {
  return Number(v ?? 0)
}

function optNum(v: string | number | null | undefined): number | null {
  return v === undefined || v === null || v === '' ? null : Number(v)
}

const cents = (n: number) => Math.round(n * 100) / 100

export function workerFromBackend(b: BackendWorker): Worker {
  return {
    id: b.id,
    name: b.name,
    facility: b.facility ?? null,
    document: b.document ?? '',
    phone: b.phone ?? '',
    user: b.user ?? null,
    payType: b.pay_type,
    rate: optNum(b.rate),
    isActive: b.is_active,
    notes: b.notes ?? '',
    createdAt: b.created_at ?? '',
    pending: b._dirty === true ? true : undefined,
  }
}

export function workerToBackend(w: WorkerDraft): Record<string, unknown> {
  return {
    name: w.name.trim(),
    facility: w.facility,
    document: w.document.trim(),
    phone: w.phone.trim(),
    user: w.user || null,
    pay_type: w.payType,
    rate: w.rate === null ? null : String(w.rate),
    is_active: w.isActive,
    notes: w.notes.trim(),
  }
}

export function expenseFromBackend(b: BackendExpense): Expense {
  return {
    id: b.id,
    category: b.category,
    description: b.description,
    facility: b.facility ?? null,
    date: b.date,
    periodStart: b.period_start ?? null,
    periodEnd: b.period_end ?? null,
    amount: num(b.amount),
    worker: b.worker ?? null,
    supplier: b.supplier ?? null,
    batch: b.batch ?? null,
    healthEvents: b.health_events ?? [],
    notes: b.notes ?? '',
    createdAt: b.created_at ?? '',
    pending: b._dirty === true ? true : undefined,
  }
}

export function expenseToBackend(e: ExpenseDraft): Record<string, unknown> {
  return {
    category: e.category,
    description: e.description.trim(),
    facility: e.facility,
    date: e.date,
    period_start: e.periodStart || null,
    period_end: e.periodEnd || null,
    amount: String(e.amount),
    worker: e.worker || null,
    supplier: e.supplier || null,
    batch: e.batch || null,
    health_events: e.healthEvents,
    notes: e.notes.trim(),
  }
}

export function workLogFromBackend(b: BackendWorkLog): WorkLog {
  return {
    id: b.id,
    worker: b.worker,
    facility: b.facility ?? null,
    date: b.date,
    hours: num(b.hours),
    activity: b.activity,
    batch: b.batch ?? null,
    healthEvent: b.health_event ?? null,
    notes: b.notes ?? '',
    createdAt: b.created_at ?? '',
    pending: b._dirty === true ? true : undefined,
  }
}

export function workLogToBackend(w: WorkLogDraft): Record<string, unknown> {
  return {
    worker: w.worker,
    facility: w.facility,
    date: w.date,
    hours: String(w.hours),
    activity: w.activity.trim(),
    batch: w.batch || null,
    health_event: w.healthEvent || null,
    notes: w.notes.trim(),
  }
}

/** The total the server stores: quantity x unit price, to the cent. */
export function saleTotal(quantity: number, unitPrice: number): number {
  return cents(quantity * unitPrice)
}

export function saleFromBackend(b: BackendSale): Sale {
  const quantity = num(b.quantity)
  const unitPrice = num(b.unit_price)
  return {
    id: b.id,
    date: b.date,
    customer: b.customer ?? '',
    facility: b.facility ?? null,
    batch: b.batch ?? null,
    product: b.product,
    quantity,
    unit: b.unit ?? '',
    unitPrice,
    // Pending or edited offline, the row has no server total yet.
    total:
      b.total === undefined || b.total === null || b._dirty === true
        ? saleTotal(quantity, unitPrice)
        : num(b.total),
    notes: b.notes ?? '',
    createdAt: b.created_at ?? '',
    pending: b._dirty === true ? true : undefined,
  }
}

export function saleToBackend(s: SaleDraft): Record<string, unknown> {
  return {
    date: s.date,
    customer: s.customer.trim(),
    facility: s.facility,
    batch: s.batch || null,
    product: s.product.trim(),
    quantity: String(s.quantity),
    unit: s.unit.trim(),
    unit_price: String(s.unitPrice),
    notes: s.notes.trim(),
  }
}

export function paymentFromBackend(b: BackendPayment): Payment {
  const target = b.sale ? 'sale' : b.expense ? 'expense' : 'purchase'
  return {
    id: b.id,
    direction: b.direction,
    facility: b.facility ?? null,
    target,
    targetId: (b.sale ?? b.expense ?? b.purchase) as string,
    date: b.date,
    amount: num(b.amount),
    method: b.method,
    notes: b.notes ?? '',
    createdAt: b.created_at ?? '',
    pending: b._dirty === true ? true : undefined,
  }
}

export function paymentToBackend(p: PaymentDraft): Record<string, unknown> {
  return {
    sale: p.target === 'sale' ? p.targetId : null,
    expense: p.target === 'expense' ? p.targetId : null,
    purchase: p.target === 'purchase' ? p.targetId : null,
    date: p.date,
    amount: String(p.amount),
    method: p.method,
    notes: p.notes.trim(),
  }
}

/** What the server derives on a payment, written on the local row until it syncs. */
export function paymentLocalFields(
  p: PaymentDraft,
  facility: string | null,
): Record<string, unknown> {
  return { direction: p.target === 'sale' ? 'cobro' : 'pago', facility }
}

/** Live payments of one record, summed. */
export function paidFor(payments: Payment[], targetId: string): number {
  return cents(payments.filter((p) => p.targetId === targetId).reduce((s, p) => s + p.amount, 0))
}

/** What is still owed on a record, never below zero. */
export function outstandingFor(amount: number, payments: Payment[], targetId: string): number {
  return Math.max(cents(amount - paidFor(payments, targetId)), 0)
}

/**
 * What a batch still has to sell: its quantity minus its live sales (but
 * `except`), plus `movementsDelta`, what its exits and adjustments changed
 * (`batchMovementsDelta`), as `finance.ledger.available_quantity` does.
 */
export function availableToSell(
  batchQuantity: number,
  sales: Pick<Sale, 'id' | 'batch' | 'quantity'>[],
  batchId: string,
  except?: string,
  movementsDelta = 0,
): number {
  const sold = sales
    .filter((s) => s.batch === batchId && s.id !== except)
    .reduce((sum, s) => sum + s.quantity, 0)
  return Math.round((batchQuantity - sold + movementsDelta) * 1000) / 1000
}
