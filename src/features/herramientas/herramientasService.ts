import { assertRowsHaveFacility } from '@/lib/facilityGuard'
import { importWithFallback, queueImportedRows } from '@/lib/offlineImport'
import type { BackendTool, Herramienta } from '@/features/herramientas/types'
import { fetchWithAuth } from '@/services/auth'
import { throwApiError } from '@/lib/apiError'
import { db } from '@/lib/db'
import { isNetworkError } from '@/lib/offlineMutation'
import { addToOutbox } from '@/lib/outbox'

const BASE = '/api/v1/inventory/tools'

const COND_MAP: Record<BackendTool['condition'], Herramienta['condicion']> = {
  bueno: 'Bueno',
  regular: 'Regular',
  en_mantenimiento: 'En mantenimiento',
  fuera_de_servicio: 'Fuera de servicio',
}

const COND_MAP_INV: Record<Herramienta['condicion'], BackendTool['condition']> = {
  Bueno: 'bueno',
  Regular: 'regular',
  'En mantenimiento': 'en_mantenimiento',
  'Fuera de servicio': 'fuera_de_servicio',
}

export function fromBackend(b: BackendTool): Herramienta {
  return {
    _uuid: b.id,
    id: b.code,
    nombre: b.name,
    condicion: COND_MAP[b.condition as BackendTool['condition']] ?? 'Bueno',
    ultimoMantenimiento: b.last_maintenance ?? '',
    notas: b.notes,
    purchase_cost: b.purchase_cost != null ? Number(b.purchase_cost) : null,
    maintenance_cost: b.maintenance_cost != null ? Number(b.maintenance_cost) : null,
    facility: b.facility ?? null,
    createdAt: b.created_at ?? '',
    motivoSalida: b.exit_reason ?? null,
    fechaSalida: b.exited_at ?? null,
    valorVenta: b.sale_value != null ? Number(b.sale_value) : null,
    notaSalida: b.exit_note ?? '',
    _dirty: (b as unknown as Record<string, unknown>)._dirty as boolean | undefined,
  }
}

export function toBackend(h: Partial<Herramienta>): Record<string, unknown> {
  return {
    code: h.id,
    name: h.nombre,
    condition: h.condicion != null ? COND_MAP_INV[h.condicion] : undefined,
    last_maintenance: h.ultimoMantenimiento || null,
    notes: h.notas || '',
    purchase_cost: h.purchase_cost ?? null,
    maintenance_cost: h.maintenance_cost ?? null,
    ...(h.motivoSalida !== undefined && {
      exit_reason: h.motivoSalida,
      exited_at: h.fechaSalida ?? null,
      sale_value: h.valorVenta ?? null,
      exit_note: h.notaSalida ?? '',
    }),
  }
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

/**
 * Deletes several tools in one request (`bulk-delete/`, admin only). Online, a refusal
 * from the server is thrown and never queued; a connection that drops, or no
 * connection at all, queues one delete per tool for `/sync/`.
 */
export async function bulkDeleteHerramientas(uuids: string[], isOnline: boolean): Promise<void> {
  if (isOnline) {
    try {
      const res = await fetchWithAuth(`${BASE}/bulk-delete/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: uuids }),
      })
      if (!res.ok) await throwApiError(res)
      await db.tools.bulkDelete(uuids)
      return
    } catch (e) {
      if (!isNetworkError(e)) throw e
    }
  }
  const now = new Date().toISOString()
  for (const uuid of uuids) {
    await addToOutbox('tools', 'delete', uuid, { id: uuid, deleted_at: now })
    await db.tools.delete(uuid)
  }
}

/**
 * `facilityId` stamps every imported row with the facility on screen, unless
 * the row already carries its own (a future CSV "sede" column, resolved to an
 * id before calling this). Without it, imported tools land unassigned and
 * disappear from the very view the import ran from.
 */
export async function importHerramientas(
  records: Herramienta[],
  facilityId: string | null = null,
): Promise<{ created: number; errors: { row: number; detail: string }[]; total: number }> {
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
      await queueImportedRows('tools', payloads)
      return { created: payloads.length, errors: [], total: payloads.length }
    },
  )
}
