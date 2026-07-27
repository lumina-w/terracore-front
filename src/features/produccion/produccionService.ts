import type { BackendBatch, LoteProd } from './types'
import { fetchWithAuth, fetchAllPages } from '@/services/auth'

const BASE = '/api/v1/production/batches'

export const PRODUCT_TYPE_LABELS: Record<BackendBatch['product_type'], string> = {
  leche:      'Leche',
  huevo:      'Huevos',
  cultivo:    'Cultivo',
  carne:      'Carne',
  queso:      'Queso',
  miel:       'Miel',
  lana:       'Lana',
  frutas:     'Frutas',
  hortalizas: 'Hortalizas',
  cafe:       'Café',
  otro:       'Otro',
}

const TYPE_MAP_INV: Record<string, BackendBatch['product_type']> = {
  Leche:      'leche',
  Huevos:     'huevo',
  Cultivo:    'cultivo',
  Carne:      'carne',
  Queso:      'queso',
  Miel:       'miel',
  Lana:       'lana',
  Frutas:     'frutas',
  Hortalizas: 'hortalizas',
  Café:       'cafe',
  Otro:       'otro',
}

/**
 * Display label back to the value the backend stores. `LoteProd` carries the
 * label, so any rule expressed in backend terms (the category groups) has to
 * cross this bridge first.
 */
export function productTypeFromLabel(label: string): BackendBatch['product_type'] {
  return TYPE_MAP_INV[label] ?? 'otro'
}

export function fromBackend(b: BackendBatch): LoteProd {
  return {
    _uuid:        b.id,
    id:           b.batch_code,
    fecha:        b.date,
    producto:     PRODUCT_TYPE_LABELS[b.product_type.toLowerCase() as BackendBatch['product_type']] ?? b.product_type,
    cantidad:     Number(b.quantity ?? 0),
    unidad:       b.unit,
    suppliesUsed: b.supplies_used ?? [],
    responsable:  b.responsible,
    horas:        b.hours_worked != null ? Number(b.hours_worked) : null,
    costo:        b.cost         != null ? Number(b.cost)         : null,
    notas:        b.notes,
    sale_price:   b.sale_price   != null ? Number(b.sale_price)   : null,
    _dirty:       (b as Record<string, unknown>)._dirty as boolean | undefined,
  }
}

export function toBackend(l: Partial<LoteProd>): Record<string, unknown> {
  return {
    batch_code:    l.id || undefined,
    date:          l.fecha,
    product_type:  l.producto != null ? (TYPE_MAP_INV[l.producto] ?? 'otro') : undefined,
    quantity:      l.cantidad != null ? String(l.cantidad) : undefined,
    unit:          l.unidad,
    supplies_used: l.suppliesUsed ?? [],
    responsible:   l.responsable,
    hours_worked:  l.horas      != null ? String(l.horas)      : null,
    cost:          l.costo      != null ? String(l.costo)      : null,
    notes:         l.notas || '',
    sale_price:    l.sale_price != null ? String(l.sale_price) : null,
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

export async function getLotes(): Promise<LoteProd[]> {
  const raw = await fetchAllPages<BackendBatch>(`${BASE}/`)
  return raw.map(fromBackend)
}

export async function createLote(l: LoteProd): Promise<LoteProd> {
  const res = await fetchWithAuth(`${BASE}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toBackend(l)),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function updateLote(l: LoteProd): Promise<LoteProd> {
  const res = await fetchWithAuth(`${BASE}/${l._uuid}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toBackend(l)),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function deleteLote(uuid: string): Promise<void> {
  const res = await fetchWithAuth(`${BASE}/${uuid}/`, {
    method: 'DELETE',
  })
  if (!res.ok) await throwApiError(res)
}

export async function bulkDeleteLotes(uuids: string[]): Promise<void> {
  const res = await fetchWithAuth(`${BASE}/bulk-delete/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids: uuids }),
  })
  if (!res.ok) await throwApiError(res)
}

export async function importLotes(
  records: LoteProd[]
): Promise<{ created: number; errors: { row: number; detail: string }[]; total: number }> {
  const res = await fetchWithAuth(`${BASE}/import/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ records: records.map(r => toBackend(r)) }),
  })
  if (!res.ok) await throwApiError(res)
  return res.json()
}
