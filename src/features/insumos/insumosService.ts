import type { BackendSupply, Insumo } from './types'
import { getAuthHeader } from '@/services/auth'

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
  const res = await fetch(`${BASE}/`, { headers: getAuthHeader() })
  if (!res.ok) await throwApiError(res)
  const data = await res.json()
  const raw: BackendSupply[] = data.results ?? data
  return raw.map(fromBackend)
}

export async function createInsumo(i: Insumo): Promise<Insumo> {
  const res = await fetch(`${BASE}/`, {
    method: 'POST',
    headers: { ...getAuthHeader(), 'Content-Type': 'application/json' },
    body: JSON.stringify(toBackend(i)),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function updateInsumo(i: Insumo): Promise<Insumo> {
  const res = await fetch(`${BASE}/${i._uuid}/`, {
    method: 'PATCH',
    headers: { ...getAuthHeader(), 'Content-Type': 'application/json' },
    body: JSON.stringify(toBackend(i)),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function deleteInsumo(uuid: string): Promise<void> {
  const res = await fetch(`${BASE}/${uuid}/`, {
    method: 'DELETE',
    headers: getAuthHeader(),
  })
  if (!res.ok) await throwApiError(res)
}

export async function importInsumos(
  records: Insumo[]
): Promise<{ created: number; errors: { row: number; detail: string }[]; total: number }> {
  const res = await fetch(`${BASE}/import/`, {
    method: 'POST',
    headers: { ...getAuthHeader(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ records: records.map(r => toBackend(r)) }),
  })
  if (!res.ok) await throwApiError(res)
  return res.json()
}
