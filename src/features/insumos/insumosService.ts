import type { BackendSupply, BackendStockMovement, Insumo, StockMovement } from './types'
import { fetchWithAuth } from '@/services/auth'

const BASE = '/api/v1/inventory/supplies'

const CAT_MAP: Record<BackendSupply['category'], Insumo['categoria']> = {
  alimento:     'Alimento',
  medicamento:  'Medicamento',
  vacuna:       'Vacuna',
  fertilizante: 'Fertilizante',
  pesticida:    'Pesticida',
  combustible:  'Combustible',
  forraje:      'Forraje',
  semillas:     'Semillas',
  limpieza:     'Limpieza',
  suplementos:  'Suplementos',
  otro:         'Otro',
}

const CAT_MAP_INV: Record<Insumo['categoria'], BackendSupply['category']> = {
  Alimento:     'alimento',
  Medicamento:  'medicamento',
  Vacuna:       'vacuna',
  Fertilizante: 'fertilizante',
  Pesticida:    'pesticida',
  Combustible:  'combustible',
  Forraje:      'forraje',
  Semillas:     'semillas',
  Limpieza:     'limpieza',
  Suplementos:  'suplementos',
  Otro:         'otro',
}

export function fromBackend(b: BackendSupply): Insumo {
  return {
    _uuid:        b.id,
    id:           b.code,
    nombre:       b.name,
    categoria:    CAT_MAP[b.category.toLowerCase() as BackendSupply['category']],
    cantidad:     Number(b.quantity ?? 0),
    minimo:       Number(b.min_quantity ?? 0),
    unidad:       b.unit,
    proveedor:    b.supplier,
    ultimaCompra: b.last_purchase ?? '',
    unit_cost:    b.unit_cost != null ? Number(b.unit_cost) : null,
    nota:         b.nota ?? null,
  }
}

export function toBackend(i: Partial<Insumo>): Record<string, unknown> {
  return {
    code:          i.id,
    name:          i.nombre,
    category:      i.categoria != null ? CAT_MAP_INV[i.categoria] : undefined,
    quantity:      i.cantidad != null ? String(i.cantidad) : undefined,
    min_quantity:  i.minimo   != null ? String(i.minimo)   : undefined,
    unit:          i.unidad,
    supplier:      i.proveedor,
    last_purchase: i.ultimaCompra || null,
    unit_cost:     i.unit_cost ?? null,
    nota:          i.nota ?? null,
  }
}

async function throwApiError(response: Response): Promise<never> {
  let message = String(response.status)
  try {
    const body = await response.json()
    if (typeof body === 'object' && body !== null) {
      const first = Object.values(body)[0]
      message = Array.isArray(first) ? first[0] : String(first)
    }
  } catch { /* usar status */ }
  throw new Error(message)
}

export async function getInsumos(): Promise<Insumo[]> {
  const res = await fetchWithAuth(`${BASE}/?page_size=10000`)
  if (!res.ok) await throwApiError(res)
  const data = await res.json()
  const raw: BackendSupply[] = data.results ?? data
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
    body: JSON.stringify(toBackend(i)),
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

const KNOWN_REASONS = ['inventario_inicial', 'ajuste_manual', 'vacuna_registrada', 'produccion_registrada']

const REASON_HUMAN_TO_KEY: Record<string, string> = {
  'Ajuste manual':         'ajuste_manual',
  'Inventario inicial':    'inventario_inicial',
  'Vacuna registrada':     'vacuna_registrada',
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
    id:               m.id,
    tipo:             m.tipo,
    cantidad:         Number(m.cantidad),
    cantidadAnterior: Number(m.cantidad_anterior),
    cantidadNueva:    Number(m.cantidad_nueva),
    nota:             notaIsReason ? '' : rawNota,
    reason:           notaIsReason ? rawNota : (reasonIsKnown ? rawReason : (rawReason || undefined)),
    userName:         formatDisplayName(m.user_name),
    userFullName:     m.user_full_name ? formatDisplayName(m.user_full_name) : null,
    createdAt:        m.created_at,
  }
}

export type GlobalMovement = StockMovement & { supplyName: string; supplyCode: string; supplyUuid: string; supplyQty: number; supplyUnit: string }

export const StockReason = {
  INVENTARIO_INICIAL:    "inventario_inicial",
  AJUSTE_MANUAL:         "ajuste_manual",
  VACUNA_REGISTRADA:     "vacuna_registrada",
  PRODUCCION_REGISTRADA: "produccion_registrada",
} as const

export const STOCK_REASON_LABELS: Record<string, string> = {
  inventario_inicial:    "Inventario inicial",
  ajuste_manual:         "Ajuste manual",
  vacuna_registrada:     "Vacuna registrada",
  produccion_registrada: "Producción registrada",
}
export type StockReason = typeof StockReason[keyof typeof StockReason]

export async function adjustStock(
  uuid: string,
  tipo: 'entrada' | 'salida',
  cantidad: number,
  nota: string,
  reason: StockReason = StockReason.AJUSTE_MANUAL,
): Promise<void> {
  const endpoint = tipo === 'entrada' ? 'adjust-stock' : 'decrease-stock'
  const body = tipo === 'entrada'
    ? { tipo, cantidad, nota, reason }
    : { tipo, quantity: cantidad, nota, reason }
  const res = await fetchWithAuth(`${BASE}/${uuid}/${endpoint}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) await throwApiError(res)
}

export async function getStockMovements(uuid: string): Promise<StockMovement[]> {
  const res = await fetchWithAuth(`${BASE}/${uuid}/movements/`)
  if (!res.ok) await throwApiError(res)
  const data = await res.json()
  const raw: BackendStockMovement[] = data.results ?? data
  return raw.map(movementFromBackend)
}

export async function getAllStockMovements(): Promise<GlobalMovement[]> {
  const supplies = await getInsumos()
  const results = await Promise.all(
    supplies.map(async s => {
      try {
        const movs = await getStockMovements(s._uuid)
        return movs.map(m => ({ ...m, supplyName: s.nombre, supplyCode: s.id, supplyUuid: s._uuid, supplyQty: s.cantidad, supplyUnit: s.unidad }))
      } catch {
        return []
      }
    })
  )
  return results.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function deleteStockMovement(supplyUuid: string, movId: string): Promise<void> {
  const res = await fetchWithAuth(`${BASE}/${supplyUuid}/movements/${movId}/`, {
    method: 'DELETE',
  })
  if (!res.ok) await throwApiError(res)
}

const BASE_MOV = '/api/v1/inventory/movements'

/** POST /inventory/movements/{id}/invertir/ — crea movimiento opuesto */
export async function invertStockMovement(movId: string): Promise<void> {
  const res = await fetchWithAuth(`${BASE_MOV}/${movId}/invertir/`, { method: 'POST' })
  if (!res.ok) await throwApiError(res)
}

/** DELETE /inventory/movements/{id}/ — valida roles en backend */
export async function deleteMovimiento(movId: string): Promise<void> {
  const res = await fetchWithAuth(`${BASE_MOV}/${movId}/`, { method: 'DELETE' })
  if (!res.ok) await throwApiError(res)
}

export async function importInsumos(
  records: Insumo[]
): Promise<{ created: number; errors: { row: number; detail: string }[]; total: number }> {
  const res = await fetchWithAuth(`${BASE}/import/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ records: records.map(r => toBackend(r)) }),
  })
  if (!res.ok) await throwApiError(res)
  return res.json()
}
