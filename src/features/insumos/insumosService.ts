import { assertRowsHaveFacility } from '@/lib/facilityGuard'
import { roundQty } from '@/lib/quantity'
import {
  importWithFallback,
  isNetworkError,
  isOffline,
  queueImportedRows,
} from '@/lib/offlineImport'
import { wasQueued } from '@/lib/pendingActions'
import { addToOutbox } from '@/lib/outbox'
import type {
  BackendSupply,
  BackendStockMovement,
  Insumo,
  StockMovement,
} from '@/features/insumos/types'
import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import { throwApiError } from '@/lib/apiError'
import { db } from '@/lib/db'
import { applyServerAnswer } from '@/lib/sync'
import { provisionalDeltaOf, settleSentEffects, shownQuantity } from '@/lib/localEffects'
import { withFacility } from '@/features/facilities/facilitiesService'

const BASE = '/api/v1/inventory/supplies'
const BASE_MOV = '/api/v1/inventory/movements'

const CAT_MAP: Record<BackendSupply['category'], Insumo['categoria']> = {
  alimento: 'Alimento',
  medicamento: 'Medicamento',
  vacuna: 'Vacuna',
  fertilizante: 'Fertilizante',
  pesticida: 'Pesticida',
  combustible: 'Combustible',
  forraje: 'Forraje',
  semillas: 'Semillas',
  limpieza: 'Limpieza',
  suplementos: 'Suplementos',
  otro: 'Otro',
}

const CAT_MAP_INV: Record<Insumo['categoria'], BackendSupply['category']> = {
  Alimento: 'alimento',
  Medicamento: 'medicamento',
  Vacuna: 'vacuna',
  Fertilizante: 'fertilizante',
  Pesticida: 'pesticida',
  Combustible: 'combustible',
  Forraje: 'forraje',
  Semillas: 'semillas',
  Limpieza: 'limpieza',
  Suplementos: 'suplementos',
  Otro: 'otro',
}

export function fromBackend(b: BackendSupply): Insumo {
  return {
    _uuid: b.id,
    id: b.code,
    nombre: b.name,
    categoria: CAT_MAP[b.category.toLowerCase() as BackendSupply['category']],
    cantidad: Number(b.quantity ?? 0),
    minimo: Number(b.min_quantity ?? 0),
    unidad: b.unit,
    proveedor: b.supplier,
    ubicacion: b.location ?? '',
    ultimaCompra: b.last_purchase ?? '',
    unit_cost: b.unit_cost != null ? Number(b.unit_cost) : null,
    nota: b.nota ?? null,
    facility: b.facility ?? null,
    contenidoPorUnidad: b.content_per_unit != null ? Number(b.content_per_unit) : null,
    contenidoUnidad: b.content_unit ?? '',
    createdAt: b.created_at ?? '',
    _dirty: (b as unknown as Record<string, unknown>)._dirty as boolean | undefined,
  }
}

export function toBackend(i: Partial<Insumo>): Record<string, unknown> {
  return {
    code: i.id,
    name: i.nombre,
    category: i.categoria != null ? CAT_MAP_INV[i.categoria] : undefined,
    quantity: i.cantidad != null ? String(i.cantidad) : undefined,
    min_quantity: i.minimo != null ? String(i.minimo) : undefined,
    unit: i.unidad,
    supplier: i.proveedor,
    location: i.ubicacion,
    last_purchase: i.ultimaCompra || null,
    unit_cost: i.unit_cost ?? null,
    nota: i.nota || '',
    // Only when the caller carries them: a form that does not show the
    // equivalence must not wipe it.
    ...(i.contenidoPorUnidad !== undefined && {
      content_per_unit: i.contenidoPorUnidad != null ? String(i.contenidoPorUnidad) : null,
      content_unit: i.contenidoUnidad ?? '',
    }),
  }
}

/**
 * Payload for an update. `quantity` stays out: after the create, stock only
 * moves through adjust-stock/decrease-stock, which leave a movement, and the
 * backend ignores `quantity` on update anyway. Sending the local copy could
 * only ever overwrite a newer stock with a stale one.
 */
export function toBackendUpdate(i: Partial<Insumo>): Record<string, unknown> {
  const payload = toBackend(i)
  delete payload.quantity
  return payload
}

export async function getInsumos(facilityId: string | null = null): Promise<Insumo[]> {
  const raw = await fetchAllPages<BackendSupply>(withFacility(`${BASE}/`, facilityId))
  return raw.map(fromBackend)
}

export async function createInsumo(i: Insumo): Promise<Insumo> {
  const res = await fetchWithAuth(`${BASE}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toBackend(i)),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function updateInsumo(i: Insumo): Promise<Insumo> {
  const res = await fetchWithAuth(`${BASE}/${i._uuid}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toBackendUpdate(i)),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function deleteInsumo(uuid: string): Promise<void> {
  const res = await fetchWithAuth(`${BASE}/${uuid}/`, {
    method: 'DELETE',
  })
  if (!res.ok) await throwApiError(res)
}

export async function sellInsumo(
  uuid: string,
  sale: { quantity: number; unitPrice: number; saleDate: string; customer?: string; note?: string },
): Promise<Insumo> {
  const res = await fetchWithAuth(`${BASE}/${uuid}/sell/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      quantity: String(sale.quantity),
      unit_price: String(sale.unitPrice),
      sale_date: sale.saleDate,
      customer: sale.customer ?? '',
      nota: sale.note ?? '',
    }),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend((await res.json()).supply)
}

export async function bulkDeleteInsumos(uuids: string[]): Promise<void> {
  const res = await fetchWithAuth(`${BASE}/bulk-delete/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids: uuids }),
  })
  if (!res.ok) await throwApiError(res)
}

export async function patchInsumoNote(uuid: string, nota: string): Promise<Insumo> {
  const res = await fetchWithAuth(`${BASE}/${uuid}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nota: nota }),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

function formatDisplayName(raw: string | null): string | null {
  if (!raw) return null
  if (!raw.includes('@')) return raw
  return raw.split('@')[0]
}

const KNOWN_REASONS = [
  'inventario_inicial',
  'ajuste_manual',
  'vacuna_registrada',
  'produccion_registrada',
]

const REASON_HUMAN_TO_KEY: Record<string, string> = {
  'Ajuste manual': 'ajuste_manual',
  'Inventario inicial': 'inventario_inicial',
  'Vacuna registrada': 'vacuna_registrada',
  'Producción registrada': 'produccion_registrada',
}

function normalizeReason(r: string): string {
  return REASON_HUMAN_TO_KEY[r] ?? r
}

function movementFromBackend(m: BackendStockMovement): StockMovement {
  const rawNota = m.nota ? m.nota.trim() : ''
  const notaIsReason = KNOWN_REASONS.includes(rawNota)
  const rawReason = normalizeReason(typeof m.reason === 'string' ? m.reason.trim() : '')
  const reasonIsKnown = KNOWN_REASONS.includes(rawReason)
  return {
    id: m.id,
    tipo: m.tipo,
    cantidad: Number(m.cantidad),
    cantidadAnterior: Number(m.cantidad_anterior),
    cantidadNueva: Number(m.cantidad_nueva),
    nota: notaIsReason ? '' : rawNota,
    reason: notaIsReason ? rawNota : reasonIsKnown ? rawReason : rawReason || undefined,
    userId: m.user_id != null ? String(m.user_id) : null,
    userEmail: m.user_name ?? null,
    userName: formatDisplayName(m.user_name),
    userFullName: m.user_full_name ? formatDisplayName(m.user_full_name) : null,
    unitCost: m.unit_cost != null && m.unit_cost !== '' ? Number(m.unit_cost) : null,
    saleDate: m.sale_date ?? null,
    saleUnitPrice: m.sale_unit_price != null ? Number(m.sale_unit_price) : null,
    saleTotal: m.sale_total != null ? Number(m.sale_total) : null,
    saleCustomer: m.sale_customer ?? '',
    createdAt: m.created_at,
  }
}

export type GlobalMovement = StockMovement & {
  supplyName: string
  supplyCode: string
  supplyUuid: string
  supplyQty: number
  supplyUnit: string
}

export const StockReason = {
  INVENTARIO_INICIAL: 'inventario_inicial',
  AJUSTE_MANUAL: 'ajuste_manual',
  VACUNA_REGISTRADA: 'vacuna_registrada',
  PRODUCCION_REGISTRADA: 'produccion_registrada',
} as const

export const STOCK_REASON_LABELS: Record<string, string> = {
  inventario_inicial: 'Inventario inicial',
  ajuste_manual: 'Ajuste manual',
  vacuna_registrada: 'Vacuna registrada',
  produccion_registrada: 'Producción registrada',
}
export type StockReason = (typeof StockReason)[keyof typeof StockReason]

export interface StockAdjustResult {
  /** Stock the server left the supply with, or null if the answer did not say. */
  quantity: number | null
  movement: StockMovement | null
}

type StockResponse = {
  supply?: Partial<BackendSupply>
  cantidad_nueva?: number | string
  /** decrease-stock answers the supply's new `version` at the root. */
  version?: number
  movement?: BackendStockMovement
}

function toNumberOrNull(v: unknown): number | null {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * Writes the stock the server answered into Dexie, so the list shows it now
 * instead of after the next /sync/ pull. Only touches a row that is already
 * there: a supply that never reached Dexie is left for the pull to bring.
 *
 * The `version` goes with it (a stock movement moves it): without it an
 * offline edit made before the next pull would go out on the old one and come
 * back as a conflict. A backend that does not answer it leaves the row's.
 */
async function storeServerStock(
  uuid: string,
  quantity: number,
  supply?: Partial<BackendSupply>,
  version?: unknown,
): Promise<void> {
  // adjust-stock returns the whole supply (an entrada also moves
  // last_purchase, and it carries `version`); decrease-stock the new quantity
  // and `version` at the root.
  const fields: Record<string, unknown> = supply ? { ...supply } : {}
  delete fields.id
  const answer = { ...fields, quantity, ...(typeof version === 'number' ? { version } : {}) }
  // An offline adjustment of this supply may still wait in the outbox: it stays
  // counted on top of the new stock (`applyServerAnswer`).
  // The stock of the answer is the server's: what it accepted from this device
  // is already in it.
  await settleSentEffects([uuid])
  if (await applyServerAnswer('supplies', uuid, answer, { whole: supply !== undefined })) return
  await db.supplies.update(uuid, answer)
}

/**
 * `entrada` goes to adjust-stock, `salida` to decrease-stock; both keep the
 * note on the movement they create. The server's resulting stock is written to
 * Dexie before returning. It is the manual adjustment of Insumos: a batch or a
 * vaccine record never calls it, the server moves their stock with the record.
 */
export async function adjustStock(
  uuid: string,
  tipo: 'entrada' | 'salida',
  cantidad: number,
  nota: string,
  reason: StockReason = StockReason.AJUSTE_MANUAL,
): Promise<StockAdjustResult> {
  // Without a connection the adjustment is saved on this device and `/sync/`
  // applies the difference on top of the server's stock when it returns.
  if (isOffline()) return queueStockAdjustment(uuid, tipo, cantidad)
  const endpoint = tipo === 'entrada' ? 'adjust-stock' : 'decrease-stock'
  const notaVal = nota || ''
  const body =
    tipo === 'entrada'
      ? { tipo, cantidad, nota: notaVal }
      : { quantity: cantidad, reason, nota: notaVal }
  let res: Response
  try {
    res = await fetchWithAuth(`${BASE}/${uuid}/${endpoint}/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch (e) {
    // The connection dropped before the answer: nothing reached the server.
    if (!isNetworkError(e)) throw e
    return queueStockAdjustment(uuid, tipo, cantidad)
  }
  if (!res.ok) await throwApiError(res)

  const data = (await res.json().catch(() => null)) as StockResponse | null
  const quantity =
    toNumberOrNull(data?.supply?.quantity) ??
    toNumberOrNull(data?.cantidad_nueva) ??
    toNumberOrNull(data?.movement?.cantidad_nueva)
  if (quantity != null) await storeServerStock(uuid, quantity, data?.supply, data?.version)
  return { quantity, movement: data?.movement ? movementFromBackend(data.movement) : null }
}

/**
 * Offline stock adjustment: the quantity changes in Dexie and the outbox keeps
 * `quantity_base`, the stock this device knew before its first adjustment, so
 * `/sync/` applies the difference on top of what the server has by then instead
 * of overwriting what another device moved. `adjustment_id` makes a retried
 * push count once. The movement itself (who, when, why) is written by the
 * server when it applies the adjustment.
 */
export async function queueStockAdjustment(
  uuid: string,
  tipo: 'entrada' | 'salida',
  cantidad: number,
): Promise<StockAdjustResult> {
  const supply = (await db.supplies.get(uuid)) as unknown as Record<string, unknown> | undefined
  // What the row holds is the server's figure plus this device's own manual
  // adjustments. The provisional effects of records still waiting to sync
  // (`lib/localEffects.ts`) are shown on top of it but are not part of it: the
  // adjustment is computed from what the user sees and written on the row, so
  // those effects are never folded into what is sent as an adjustment.
  const current = Number(supply?.quantity ?? 0)
  const shown = (await shownQuantity(uuid)) ?? current
  const delta = await provisionalDeltaOf(uuid)
  const target = roundQty(tipo === 'entrada' ? shown + cantidad : Math.max(0, shown - cantidad))
  const next = roundQty(target - delta)
  await db.supplies.update(uuid, { quantity: next, _dirty: true })
  if (supply) {
    await addToOutbox('supplies', 'update', uuid, {
      ...supply,
      quantity: next,
      quantity_base: current,
      adjustment_id: crypto.randomUUID(),
      id: uuid,
    })
  }
  return { quantity: target, movement: null }
}

export async function getStockMovements(uuid: string): Promise<StockMovement[]> {
  const raw = await fetchAllPages<BackendStockMovement>(`${BASE}/${uuid}/movements/`)
  return raw.map(movementFromBackend)
}

function globalMovementFromBackend(m: BackendStockMovement): GlobalMovement {
  return {
    ...movementFromBackend(m),
    supplyName: m.supply_name ?? '',
    supplyCode: m.supply_code ?? '',
    supplyUuid: m.supply ?? '',
    supplyQty: Number(m.supply_quantity ?? 0),
    supplyUnit: m.supply_unit ?? '',
  }
}

/**
 * Every movement of the supplies in scope, newest first, in one listing:
 * each movement carries its supply. `facilityId` null is the consolidated view.
 */
export async function getAllStockMovements(
  facilityId: string | null = null,
): Promise<GlobalMovement[]> {
  const raw = await fetchAllPages<BackendStockMovement>(
    withFacility(`${BASE_MOV}/?page_size=500`, facilityId),
  )
  // A backend that predates the supply fields on the movement (and ignores
  // `?facility=` there) cannot say whose movement each one is: fall back to one
  // listing per supply of the facility. Safe to drop once every environment
  // serves `supply` on /inventory/movements/.
  if (raw.length > 0 && raw[0].supply === undefined) return getMovementsPerSupply(facilityId)
  return raw.map(globalMovementFromBackend)
}

async function getMovementsPerSupply(facilityId: string | null): Promise<GlobalMovement[]> {
  const supplies = await getInsumos(facilityId)
  const results = await Promise.all(
    supplies.map(async (s) => {
      try {
        const movs = await getStockMovements(s._uuid)
        return movs.map((m) => ({
          ...m,
          supplyName: s.nombre,
          supplyCode: s.id,
          supplyUuid: s._uuid,
          supplyQty: s.cantidad,
          supplyUnit: s.unidad,
        }))
      } catch {
        return []
      }
    }),
  )
  return results.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/** Resolves to true when there was no connection and the action was saved to send later. */
export async function deleteStockMovement(_supplyUuid: string, movId: string): Promise<boolean> {
  const res = await fetchWithAuth(`${BASE_MOV}/${movId}/`, {
    method: 'DELETE',
  })
  if (!res.ok) await throwApiError(res)
  return wasQueued(res)
}

/** POST /inventory/movements/{id}/reverse/: crea movimiento opuesto */
export async function invertStockMovement(movId: string): Promise<boolean> {
  const res = await fetchWithAuth(`${BASE_MOV}/${movId}/reverse/`, { method: 'POST' })
  if (!res.ok) await throwApiError(res)
  if (wasQueued(res)) return true
  // The new movement says which supply it moved and where it left the stock.
  const m = (await res.json().catch(() => null)) as BackendStockMovement | null
  const quantity = toNumberOrNull(m?.cantidad_nueva)
  if (m?.supply && quantity != null) await storeServerStock(m.supply, quantity)
  return false
}

/** DELETE /inventory/movements/{id}/ (the backend checks the role) */
export async function deleteMovimiento(movId: string): Promise<boolean> {
  const res = await fetchWithAuth(`${BASE_MOV}/${movId}/`, { method: 'DELETE' })
  if (!res.ok) await throwApiError(res)
  return wasQueued(res)
}

/**
 * `facilityId` stamps every imported row with the facility on screen, unless
 * the row already carries its own (a future CSV "sede" column, resolved to an
 * id before calling this). Without it, imported supplies land unassigned and
 * disappear from the very view the import ran from.
 */
/**
 * Each row travels with its stock, online and offline: the server's
 * `create_supply` records that stock as the initial-inventory movement in the
 * same transaction as the supply, so no follow-up adjustment can fail apart.
 */
export async function importInsumos(
  records: Insumo[],
  facilityId: string | null = null,
): Promise<{
  created: number
  errors: { row: number; detail: string }[]
  total: number
  /** True when the rows were saved on this device and will sync later. */
  offline?: boolean
}> {
  const payloads = records.map((r) => ({
    ...toBackend(r),
    facility: r.facility ?? facilityId ?? undefined,
  }))
  // A facility is mandatory: refused before any request or outbox entry.
  assertRowsHaveFacility(payloads)
  return importWithFallback(
    async () => {
      const res = await fetchWithAuth(`${BASE}/import/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: payloads }),
      })
      if (!res.ok) await throwApiError(res)
      return res.json()
    },
    async () => {
      // Offline each row is saved like a manual create (with its initial stock)
      // and `/sync/` validates it again when the connection returns.
      await queueImportedRows('supplies', payloads)
      return { created: payloads.length, errors: [], total: payloads.length, offline: true }
    },
  )
}
