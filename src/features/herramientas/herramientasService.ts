import type { BackendTool, Herramienta } from './types'
import { fetchWithAuth } from '@/services/auth'

const BASE = '/api/v1/inventory/tools'

const COND_MAP: Record<BackendTool['condition'], Herramienta['condicion']> = {
  bueno:             'Bueno',
  regular:           'Regular',
  en_mantenimiento:  'En mantenimiento',
  fuera_de_servicio: 'Fuera de servicio',
}

const COND_MAP_INV: Record<Herramienta['condicion'], BackendTool['condition']> = {
  'Bueno':             'bueno',
  'Regular':           'regular',
  'En mantenimiento':  'en_mantenimiento',
  'Fuera de servicio': 'fuera_de_servicio',
}

export function fromBackend(b: BackendTool): Herramienta {
  return {
    _uuid:               b.id,
    id:                  b.code,
    nombre:              b.name,
    condicion:           COND_MAP[b.condition as BackendTool['condition']] ?? 'Bueno',
    ultimoMantenimiento: b.last_maintenance ?? '',
    notas:               b.notes,
    purchase_cost:    b.purchase_cost    != null ? Number(b.purchase_cost)    : null,
    maintenance_cost: b.maintenance_cost != null ? Number(b.maintenance_cost) : null,
  }
}

export function toBackend(h: Partial<Herramienta>): Record<string, unknown> {
  return {
    code:             h.id,
    name:             h.nombre,
    condition:        h.condicion != null ? COND_MAP_INV[h.condicion] : undefined,
    last_maintenance: h.ultimoMantenimiento || null,
    notes:            h.notas,
    purchase_cost:    h.purchase_cost    ?? null,
    maintenance_cost: h.maintenance_cost ?? null,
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

export async function getHerramientas(): Promise<Herramienta[]> {
  const res = await fetchWithAuth(`${BASE}/?page_size=10000`)
  if (!res.ok) await throwApiError(res)
  const data = await res.json()
  const raw: BackendTool[] = data.results ?? data
  return raw.map(fromBackend)
}

export async function createHerramienta(h: Herramienta): Promise<Herramienta> {
  const res = await fetchWithAuth(`${BASE}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toBackend(h)),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function updateHerramienta(h: Herramienta): Promise<Herramienta> {
  const res = await fetchWithAuth(`${BASE}/${h._uuid}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toBackend(h)),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function deleteHerramienta(uuid: string): Promise<void> {
  const res = await fetchWithAuth(`${BASE}/${uuid}/`, {
    method: 'DELETE',
  })
  if (!res.ok) await throwApiError(res)
}

export async function importHerramientas(
  records: Herramienta[]
): Promise<{ created: number; errors: { row: number; detail: string }[]; total: number }> {
  const res = await fetchWithAuth(`${BASE}/import/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ records: records.map(r => toBackend(r)) }),
  })
  if (!res.ok) await throwApiError(res)
  return res.json()
}
