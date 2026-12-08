import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import { withFacility } from '@/features/facilities/facilitiesService'
import type {
  BackendLossRecord,
  BackendLoteCost,
  BackendPurchase,
  BackendStatement,
  BackendSupplier,
  FinanceSummary,
  LossDraft,
  LossRecord,
  LoteCost,
  Purchase,
  PurchaseDraft,
  PurchaseItem,
  Statement,
  Supplier,
  SupplierDraft,
} from '@/features/finance/types'
import { ApiError, throwApiError } from '@/lib/apiError'
import { hasLevel } from '@/features/finance/tabs'

const BASE = '/api/v1/finance'

function num(v: string | number | null | undefined): number {
  return Number(v ?? 0)
}

/** Plan-trimmed fields arrive absent, which is not the same as zero. */
function optNum(v: string | number | null | undefined): number | null {
  return v === undefined || v === null ? null : Number(v)
}

function mapValues(raw: Record<string, string | number> | undefined): Record<string, number> {
  return Object.fromEntries(Object.entries(raw ?? {}).map(([k, v]) => [k, Number(v)]))
}

async function readJson<T>(res: Response): Promise<T> {
  if (!res.ok) await throwApiError(res)
  return res.json() as Promise<T>
}

// ── Summary ───────────────────────────────────────────────────────────────────

export async function getSummary(facilityId: string | null = null): Promise<FinanceSummary> {
  const res = await fetchWithAuth(withFacility(`${BASE}/summary/`, facilityId))
  return readJson<FinanceSummary>(res)
}

// ── Statements (read only) ────────────────────────────────────────────────────

/**
 * A line counts only if the row itself was generated at a plan level that
 * computes it. Rows from before an upgrade store those lines as 0 without ever
 * computing them, and older backends still send them, trimmed by the current
 * plan instead of the row's: reading them as `null` keeps a $0 that was never
 * calculated off the screen, whichever backend answers.
 */
export function statementFromBackend(b: BackendStatement): Statement {
  const pro = hasLevel(b.plan_level, 'profesional')
  const enterprise = hasLevel(b.plan_level, 'enterprise')
  return {
    id: b.id,
    periodStart: b.period_start,
    periodEnd: b.period_end,
    periodType: b.period_type,
    planLevel: b.plan_level,
    revenueTotal: num(b.revenue_total),
    revenueByProduct: mapValues(b.revenue_by_product),
    healthExpenses: num(b.health_expenses),
    expensesTotal: num(b.expenses_total),
    netProfit: num(b.net_profit),
    inventoryValue: num(b.inventory_value),
    toolsValue: num(b.tools_value),
    toolsApplicable: b.tools_applicable ?? pro,
    livestockValue: num(b.livestock_value),
    estimatedEquity: num(b.estimated_equity),
    // Statements saved before these categories existed show 0 in them.
    animalExpenses: num(b.animal_expenses),
    cropExpenses: num(b.crop_expenses),
    animalSales: num(b.animal_sales),
    // Supply and production costs are in every plan now; tools start at Profesional.
    supplyExpenses: num(b.supply_expenses),
    productionCosts: num(b.production_costs),
    toolExpenses: pro ? optNum(b.tool_expenses) : null,
    personnelExpenses: num(b.personnel_expenses),
    otherExpenses: num(b.other_expenses),
    cashIn: num(b.cash_in),
    cashOut: num(b.cash_out),
    receivable: num(b.receivable),
    payable: num(b.payable),
    fixedCosts: enterprise ? optNum(b.fixed_costs) : null,
    variableCosts: enterprise ? optNum(b.variable_costs) : null,
    lossTotal: pro ? optNum(b.loss_total) : null,
    costStructure: enterprise ? (b.cost_structure ? mapValues(b.cost_structure) : {}) : null,
    isClosed: Boolean(b.is_closed),
    generatedAt: b.generated_at,
    equityAsOf: b.equity_as_of === 'today' ? 'today' : null,
    equityNote: b.equity_note ?? null,
  }
}

/**
 * The saved history: the consolidated one, or the one of a facility with
 * `?facility=` (two lists the server never mixes). The screen loads it through
 * `loadStatements` (`localFinance.ts`), which also covers offline and a backend
 * from before the history existed per facility.
 */
export async function getStatements(facilityId: string | null = null): Promise<Statement[]> {
  let raw: BackendStatement[]
  try {
    raw = await fetchAllPages<BackendStatement>(withFacility(`${BASE}/statements/`, facilityId))
  } catch (e) {
    // `fetchAllPages` reports a failed page as an Error whose message is the status.
    const status = e instanceof Error && /^\d{3}$/.test(e.message) ? Number(e.message) : null
    if (status === 403) {
      throw new ApiError(403, 'Sin acceso al histórico de resultados.')
    }
    if (status !== null) {
      throw new ApiError(status, `El servidor respondió ${status}. Intenta de nuevo más tarde.`)
    }
    throw e
  }
  return raw.map(statementFromBackend)
}

// ── Lote costs (read only) ────────────────────────────────────────────────────

export function loteCostFromBackend(b: BackendLoteCost): LoteCost {
  return {
    id: b.id,
    batch: b.batch,
    batchCode: b.batch_code,
    productType: b.product_type,
    suppliesCost: num(b.supplies_cost),
    laborCost: num(b.labor_cost),
    healthCost: num(b.health_cost),
    otherCost: num(b.other_cost),
    totalCost: num(b.total_cost),
    revenue: num(b.revenue),
    margin: num(b.margin),
    marginPct: b.margin_pct === null ? null : Number(b.margin_pct),
    isOverBudget: Boolean(b.is_over_budget),
    computedAt: b.computed_at,
    quantity: b.quantity === undefined || b.quantity === null ? null : Number(b.quantity),
    unitCost: b.unit_cost === undefined || b.unit_cost === null ? null : Number(b.unit_cost),
  }
}

export async function getLoteCosts(facilityId: string | null = null): Promise<LoteCost[]> {
  const raw = await fetchAllPages<BackendLoteCost>(withFacility(`${BASE}/batch-costs/`, facilityId))
  return raw.map(loteCostFromBackend)
}

// ── Suppliers ─────────────────────────────────────────────────────────────────

export function supplierFromBackend(b: BackendSupplier): Supplier {
  return {
    id: b.id,
    name: b.name,
    nit: b.nit ?? '',
    contactName: b.contact_name ?? '',
    phone: b.phone ?? '',
    email: b.email ?? '',
    address: b.address ?? '',
    notes: b.notes ?? '',
    isActive: Boolean(b.is_active),
    createdAt: b.created_at,
    pending: b._dirty === true ? true : undefined,
  }
}

export function supplierToBackend(s: SupplierDraft): Record<string, unknown> {
  return {
    name: s.name.trim(),
    nit: s.nit.trim(),
    contact_name: s.contactName.trim(),
    phone: s.phone.trim(),
    email: s.email.trim(),
    address: s.address.trim(),
    notes: s.notes.trim(),
    is_active: s.isActive,
  }
}

export async function getSuppliers(): Promise<Supplier[]> {
  const raw = await fetchAllPages<BackendSupplier>(`${BASE}/suppliers/`)
  return raw.map(supplierFromBackend)
}

export async function createSupplier(draft: SupplierDraft): Promise<Supplier> {
  const res = await fetchWithAuth(`${BASE}/suppliers/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(supplierToBackend(draft)),
  })
  return supplierFromBackend(await readJson<BackendSupplier>(res))
}

export async function updateSupplier(id: string, draft: SupplierDraft): Promise<Supplier> {
  const res = await fetchWithAuth(`${BASE}/suppliers/${id}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(supplierToBackend(draft)),
  })
  return supplierFromBackend(await readJson<BackendSupplier>(res))
}

export async function deleteSupplier(id: string): Promise<void> {
  const res = await fetchWithAuth(`${BASE}/suppliers/${id}/`, { method: 'DELETE' })
  if (!res.ok) await throwApiError(res)
}

// ── Purchases ─────────────────────────────────────────────────────────────────

function itemsTotal(items: BackendPurchase['items']): number {
  return items.reduce((sum, i) => sum + num(i.quantity) * num(i.unit_cost), 0)
}

export function purchaseFromBackend(b: BackendPurchase): Purchase {
  return {
    id: b.id,
    supplier: b.supplier,
    supplierName: b.supplier_name ?? '',
    facility: b.facility ?? null,
    date: b.date,
    invoiceNumber: b.invoice_number ?? '',
    status: b.status,
    // Pending or edited offline, the row has no server total: it is the items'.
    totalAmount:
      b.total_amount === undefined || b.total_amount === null || b._dirty === true
        ? itemsTotal(b.items ?? [])
        : num(b.total_amount),
    notes: b.notes ?? '',
    createdAt: b.created_at ?? '',
    items: (b.items ?? []).map((i) => ({
      supply: i.supply,
      description: i.description ?? '',
      quantity: num(i.quantity),
      unitCost: num(i.unit_cost),
      subtotal:
        i.subtotal === undefined || i.subtotal === null
          ? num(i.quantity) * num(i.unit_cost)
          : num(i.subtotal),
    })),
    pending: b._dirty === true ? true : undefined,
  }
}

/**
 * Client-side preview of what the backend will store as `total_amount`: it
 * derives the total from the items, so the form never sends it.
 */
export function purchaseItemsTotal(items: PurchaseItem[]): number {
  return items.reduce((sum, i) => sum + i.quantity * i.unitCost, 0)
}

export function purchaseToBackend(p: PurchaseDraft): Record<string, unknown> {
  return {
    supplier: p.supplier,
    facility: p.facility,
    date: p.date,
    invoice_number: p.invoiceNumber.trim(),
    status: p.status,
    notes: p.notes.trim(),
    items: p.items.map((i) => ({
      supply: i.supply,
      description: i.description.trim(),
      quantity: String(i.quantity),
      unit_cost: String(i.unitCost),
    })),
  }
}

export async function getPurchases(facilityId: string | null = null): Promise<Purchase[]> {
  const raw = await fetchAllPages<BackendPurchase>(withFacility(`${BASE}/purchases/`, facilityId))
  return raw.map(purchaseFromBackend)
}

export async function createPurchase(draft: PurchaseDraft): Promise<Purchase> {
  const res = await fetchWithAuth(`${BASE}/purchases/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(purchaseToBackend(draft)),
  })
  return purchaseFromBackend(await readJson<BackendPurchase>(res))
}

/**
 * PUT, not PATCH: the serializer replaces the whole item list, and a PATCH
 * without `items` would leave the previous lines untouched while the rest of
 * the purchase changed.
 */
export async function updatePurchase(id: string, draft: PurchaseDraft): Promise<Purchase> {
  const res = await fetchWithAuth(`${BASE}/purchases/${id}/`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(purchaseToBackend(draft)),
  })
  return purchaseFromBackend(await readJson<BackendPurchase>(res))
}

export async function deletePurchase(id: string): Promise<void> {
  const res = await fetchWithAuth(`${BASE}/purchases/${id}/`, { method: 'DELETE' })
  if (!res.ok) await throwApiError(res)
}

// ── Losses ────────────────────────────────────────────────────────────────────

export function lossFromBackend(b: BackendLossRecord): LossRecord {
  return {
    id: b.id,
    cause: b.cause,
    facility: b.facility ?? null,
    description: b.description ?? '',
    notes: b.notes ?? '',
    estimatedValue: num(b.estimated_value),
    occurredAt: b.occurred_at,
    animal: b.animal,
    batch: b.batch,
    supply: b.supply,
    quantity: b.quantity === null ? null : Number(b.quantity),
    recordedByName: b.recorded_by_name ?? '',
    createdAt: b.created_at,
    pending: b._dirty === true ? true : undefined,
  }
}

export function lossToBackend(l: LossDraft): Record<string, unknown> {
  return {
    cause: l.cause,
    facility: l.facility,
    description: l.description.trim(),
    notes: l.notes.trim(),
    estimated_value: String(l.estimatedValue),
    occurred_at: l.occurredAt,
    animal: l.animal || null,
    batch: l.batch || null,
    supply: l.supply || null,
    quantity: l.quantity === null ? null : String(l.quantity),
  }
}

export async function getLosses(facilityId: string | null = null): Promise<LossRecord[]> {
  const raw = await fetchAllPages<BackendLossRecord>(withFacility(`${BASE}/losses/`, facilityId))
  return raw.map(lossFromBackend)
}

export async function createLoss(draft: LossDraft): Promise<LossRecord> {
  const res = await fetchWithAuth(`${BASE}/losses/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(lossToBackend(draft)),
  })
  return lossFromBackend(await readJson<BackendLossRecord>(res))
}

export async function updateLoss(id: string, draft: LossDraft): Promise<LossRecord> {
  const res = await fetchWithAuth(`${BASE}/losses/${id}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(lossToBackend(draft)),
  })
  return lossFromBackend(await readJson<BackendLossRecord>(res))
}

export async function deleteLoss(id: string): Promise<void> {
  const res = await fetchWithAuth(`${BASE}/losses/${id}/`, { method: 'DELETE' })
  if (!res.ok) await throwApiError(res)
}
