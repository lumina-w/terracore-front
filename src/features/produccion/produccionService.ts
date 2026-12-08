import { assertRowsHaveFacility } from '@/lib/facilityGuard'
import { toQtyString } from '@/lib/quantity'
import { importWithFallback, queueImportedRows } from '@/lib/offlineImport'
import { BATCH_STATUSES, type BackendBatch, type LoteProd } from '@/features/produccion/types'
import {
  LEGACY_TYPES,
  PRODUCTION_TYPES,
  TYPE_INFO,
  normalizeType,
  type ProductionType,
} from '@/features/produccion/catalog'
import { toDecimalString } from '@/features/produccion/numbers'
import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import { throwApiError } from '@/lib/apiError'

const BASE = '/api/v1/production/batches'

/** Label of every production type, old ones included (a batch not yet migrated). */
export const PRODUCT_TYPE_LABELS: Record<string, string> = {
  ...Object.fromEntries(PRODUCTION_TYPES.map((t) => [t, TYPE_INFO[t].label])),
  ...Object.fromEntries(
    Object.entries(LEGACY_TYPES).map(([old, { type }]) => [old, TYPE_INFO[type].label]),
  ),
}

/** Spellings a person may type for each type, besides its value and label. */
const TYPE_ALIASES: Record<string, ProductionType> = {
  huevo: 'huevos',
  carne: 'carnes',
  miel: 'apicolas',
  apicola: 'apicolas',
  lana: 'fibras',
  fibra: 'fibras',
  cafe: 'cafe_cacao',
  cacao: 'cafe_cacao',
  'cafe y cacao': 'cafe_cacao',
  raices: 'raices',
  tuberculos: 'raices',
  'raices y tuberculos': 'raices',
  forraje: 'forrajes',
  queso: 'leche',
  cultivo: 'otro',
}

const TYPE_MAP_INV: Record<string, ProductionType> = {
  ...Object.fromEntries(PRODUCTION_TYPES.map((t) => [TYPE_INFO[t].label, t])),
  ...TYPE_ALIASES,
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
const TYPE_BY_SPELLING: Map<string, ProductionType> = (() => {
  const map = new Map<string, ProductionType>()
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
export function matchProductType(label: string): ProductionType | null {
  const key = normalizeWord(label)
  if (!key) return null
  return TYPE_BY_SPELLING.get(key) ?? TYPE_BY_SPELLING.get(key.replace(/(es|s)$/, '')) ?? null
}

/**
 * Display label back to the value the backend stores. `LoteProd` carries the
 * label, so any rule expressed in backend terms (the category groups) has to
 * cross this bridge first.
 */
export function productTypeFromLabel(label: string): ProductionType {
  return matchProductType(label) ?? 'otro'
}

export function fromBackend(b: BackendBatch): LoteProd {
  const tipo = normalizeType(b.product_type)
  const legacyProduct = LEGACY_TYPES[b.product_type]?.product ?? ''
  return {
    _uuid: b.id,
    id: b.batch_code ?? '',
    facility: b.facility ?? null,
    crop: b.crop ?? null,
    animales: b.animals ?? [],
    rama: b.branch ?? TYPE_INFO[tipo].branch ?? (b.crop ? 'agricola' : 'pecuaria'),
    tipo,
    fecha: b.date,
    nombre: b.name ?? '',
    productoNombre: b.product || legacyProduct,
    area: b.area_hectares != null && b.area_hectares !== '' ? Number(b.area_hectares) : null,
    ubicacion: b.location ?? '',
    estado: (BATCH_STATUSES as readonly string[]).includes(b.status ?? '')
      ? b.status
      : 'disponible',
    voidedAt: b.voided_at ?? null,
    voidReason: b.void_reason ?? '',
    producto: TYPE_INFO[tipo].label,
    cantidad: Number(b.quantity ?? 0),
    unidad: b.unit,
    // Quantities travel with up to 3 decimals ('1.250' or 1.25): always numbers here.
    suppliesUsed: (b.supplies_used ?? []).map((s) => ({ ...s, quantity: Number(s.quantity) })),
    responsable: b.responsible ?? '',
    horas: b.hours_worked != null ? Number(b.hours_worked) : null,
    costo: b.cost != null ? Number(b.cost) : null,
    notas: b.notes,
    sale_price: b.sale_price != null ? Number(b.sale_price) : null,
    createdAt: b.created_at ?? '',
    _dirty: (b as Record<string, unknown>)._dirty as boolean | undefined,
  }
}

function money(v: number | null | undefined): string | null | undefined {
  if (v === undefined) return undefined
  return v === null ? null : toDecimalString(v)
}

/**
 * REST body for a batch. `batch_code` is never sent: it is read-only on the
 * REST serializer and the backend generates it (`HUE-001`), both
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
    product_type: l.tipo ?? (l.producto != null ? productTypeFromLabel(l.producto) : undefined),
    quantity: l.cantidad != null ? toQtyString(l.cantidad) : undefined,
    unit: l.unidad,
    supplies_used: (l.suppliesUsed ?? []).map((s) => {
      const item: Record<string, unknown> = { name: s.name, quantity: s.quantity, unit: s.unit }
      if (s.supply_id) item.supply_id = s.supply_id
      // The cost frozen when the line was first consumed travels back untouched.
      if (s.unit_cost != null) item.unit_cost = s.unit_cost
      return item
    }),
    hours_worked: l.horas != null ? toDecimalString(l.horas) : null,
    notes: l.notas || '',
  }
  // Left out when the caller did not set them, so an edit never clears them.
  if (l.nombre !== undefined) body.name = l.nombre
  if (l.productoNombre !== undefined) body.product = l.productoNombre
  if (l.area !== undefined) body.area_hectares = l.area === null ? null : toDecimalString(l.area)
  if (l.ubicacion !== undefined) body.location = l.ubicacion
  if (l.rama !== undefined) body.branch = l.rama
  if (l.animales !== undefined) body.animals = l.animales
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

export async function voidLote(uuid: string, reason: string): Promise<LoteProd> {
  const res = await fetchWithAuth(`${BASE}/${uuid}/void/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}
