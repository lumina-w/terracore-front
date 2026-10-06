import { assertRowsHaveFacility } from '@/lib/facilityGuard'
import { toQtyString } from '@/lib/quantity'
import { importWithFallback, queueImportedRows } from '@/lib/offlineImport'
import type { BackendBatch, LoteProd } from './types'
import { toDecimalString } from './numbers'
import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import { throwApiError } from '@/lib/apiError'

const BASE = '/api/v1/production/batches'

export const PRODUCT_TYPE_LABELS: Record<BackendBatch['product_type'], string> = {
  leche: 'Leche',
  huevo: 'Huevos',
  cultivo: 'Cultivo',
  carne: 'Carne',
  queso: 'Queso',
  miel: 'Miel',
  lana: 'Lana',
  frutas: 'Frutas',
  hortalizas: 'Hortalizas',
  cafe: 'Café',
  otro: 'Otro',
}

const TYPE_MAP_INV: Record<string, BackendBatch['product_type']> = {
  Leche: 'leche',
  Huevos: 'huevo',
  Cultivo: 'cultivo',
  Carne: 'carne',
  Queso: 'queso',
  Miel: 'miel',
  Lana: 'lana',
  Frutas: 'frutas',
  Hortalizas: 'hortalizas',
  Café: 'cafe',
  Otro: 'otro',
}

/** Lowercase, no accents, no surrounding spaces: `' Café '` and `'cafe'` meet. */
function normalizeWord(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

/**
 * Every spelling that should reach each product type: the backend value, the
 * label, and both with and without a plural ending, so `huevo`, `Huevos`,
 * `FRUTA`, `cafés` and `Leches` all land where a person would expect.
 */
const TYPE_BY_SPELLING: Map<string, BackendBatch['product_type']> = (() => {
  const map = new Map<string, BackendBatch['product_type']>()
  for (const [label, value] of Object.entries(TYPE_MAP_INV)) {
    for (const base of [normalizeWord(value), normalizeWord(label)]) {
      const singular = base.replace(/(es|s)$/, '')
      for (const form of [base, `${base}s`, `${base}es`, singular, base.replace(/s$/, '')]) {
        if (form && !map.has(form)) map.set(form, value)
      }
    }
  }
  return map
})()

/**
 * The product type a free-text label names, or null when it names none. Used
 * where the text comes from a person (the CSV import), so a label that is not
 * the exact one is still recognised instead of silently becoming `otro`.
 */
export function matchProductType(label: string): BackendBatch['product_type'] | null {
  const key = normalizeWord(label)
  if (!key) return null
  return TYPE_BY_SPELLING.get(key) ?? TYPE_BY_SPELLING.get(key.replace(/(es|s)$/, '')) ?? null
}

/**
 * Display label back to the value the backend stores. `LoteProd` carries the
 * label, so any rule expressed in backend terms (the category groups) has to
 * cross this bridge first.
 */
export function productTypeFromLabel(label: string): BackendBatch['product_type'] {
  return matchProductType(label) ?? 'otro'
}

export function fromBackend(b: BackendBatch): LoteProd {
  return {
    _uuid: b.id,
    id: b.batch_code ?? '',
    facility: b.facility ?? null,
    crop: b.crop ?? null,
    fecha: b.date,
    producto:
      PRODUCT_TYPE_LABELS[b.product_type.toLowerCase() as BackendBatch['product_type']] ??
      b.product_type,
    cantidad: Number(b.quantity ?? 0),
    unidad: b.unit,
    // Quantities travel with up to 3 decimals ('1.250' or 1.25): always numbers here.
    suppliesUsed: (b.supplies_used ?? []).map((s) => ({ ...s, quantity: Number(s.quantity) })),
    responsable: b.responsible ?? '',
    horas: b.hours_worked != null ? Number(b.hours_worked) : null,
    costo: b.cost != null ? Number(b.cost) : null,
    notas: b.notes,
    sale_price: b.sale_price != null ? Number(b.sale_price) : null,
    _dirty: (b as Record<string, unknown>)._dirty as boolean | undefined,
  }
}

function money(v: number | null | undefined): string | null | undefined {
  if (v === undefined) return undefined
  return v === null ? null : toDecimalString(v)
}

/**
 * REST body for a batch. `batch_code` is never sent: it is read-only on the
 * REST serializer and the backend generates it (`LCH-2026-05-03-001`), both
 * for REST and for a batch created offline that later arrives through
 * `/sync/`.
 *
 * `cost`, `sale_price`, `crop`, `responsible` and `facility` are only written
 * when the caller set them: `undefined` leaves the stored value alone, `null`
 * clears it. The form used to send `cost: null, sale_price: null` on every
 * edit, which wiped both.
 */
export function toBackend(l: Partial<LoteProd>): Record<string, unknown> {
  const body: Record<string, unknown> = {
    date: l.fecha,
    product_type: l.producto != null ? productTypeFromLabel(l.producto) : undefined,
    quantity: l.cantidad != null ? toQtyString(l.cantidad) : undefined,
    unit: l.unidad,
    supplies_used: (l.suppliesUsed ?? []).map((s) => {
      const item: Record<string, unknown> = { name: s.name, quantity: s.quantity, unit: s.unit }
      if (s.supply_id) item.supply_id = s.supply_id
      return item
    }),
    hours_worked: l.horas != null ? toDecimalString(l.horas) : null,
    notes: l.notas || '',
  }
  if (l.responsable !== undefined) body.responsible = l.responsable || null
  if (l.crop !== undefined) body.crop = l.crop
  if (l.facility !== undefined) body.facility = l.facility
  const cost = money(l.costo)
  if (cost !== undefined) body.cost = cost
  const salePrice = money(l.sale_price)
  if (salePrice !== undefined) body.sale_price = salePrice
  return body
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
  records: LoteProd[],
): Promise<{ created: number; errors: { row: number; detail: string }[]; total: number }> {
  const payloads = records.map((r) => toBackend(r))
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
      await queueImportedRows('production_batches', payloads)
      return { created: payloads.length, errors: [], total: payloads.length }
    },
  )
}
