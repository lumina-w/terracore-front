export const CROP_TYPES = ['platano', 'cacao', 'maiz', 'cafe', 'hortalizas', 'otro'] as const
export const CROP_STATUSES = ['activo', 'cosechado', 'perdido', 'otro'] as const

export type CropType = (typeof CROP_TYPES)[number]
export type CropStatus = (typeof CROP_STATUSES)[number]

export const CROP_TYPE_LABEL: Record<CropType, string> = {
  platano: 'Plátano',
  cacao: 'Cacao',
  maiz: 'Maíz',
  cafe: 'Café',
  hortalizas: 'Hortalizas',
  otro: 'Otro',
}

export const CROP_STATUS_LABEL: Record<CropStatus, string> = {
  activo: 'Activo',
  cosechado: 'Cosechado',
  perdido: 'Perdido',
  otro: 'Otro',
}

/** Code prefix suggested per type, same idea as the animal codes. */
export const CROP_TYPE_PREFIX: Record<CropType, string> = {
  platano: 'PLA',
  cacao: 'CAC',
  maiz: 'MAI',
  cafe: 'CAF',
  hortalizas: 'HOR',
  otro: 'OTR',
}

/**
 * Shape of /api/v1/crops/. Like `facilities/`, the API already speaks the field
 * names the UI needs, so this module has no fromBackend/toBackend mappers.
 *
 * `area_hectares` arrives as a string because Django serialises DecimalField
 * that way. It is kept verbatim and parsed at the point of use, so a value the
 * backend sent is never rounded on its way back.
 */
export interface Crop {
  id: string
  code: string
  type: CropType
  variety: string
  area_hectares: string
  planting_date: string
  /** Cost of sowing, COP, decimal text. Required on create (0 is valid); null on old crops. */
  planting_cost?: string | null
  /** Cost of the cycle (maintenance), COP, decimal text. Same rules as `planting_cost`. */
  maintenance_cost?: string | null
  status: CropStatus
  facility: string | null
  note: string
  /** Set by the server; only present on rows read from Dexie. */
  created_at?: string
  /** True while the row waits in the outbox to reach the server. */
  _dirty?: boolean
}

export type CropDraft = Omit<Crop, 'id' | 'created_at' | '_dirty'>

export function isCropType(value: string): value is CropType {
  return (CROP_TYPES as readonly string[]).includes(value)
}

export function isCropStatus(value: string): value is CropStatus {
  return (CROP_STATUSES as readonly string[]).includes(value)
}

/** Badge tone of each status, shared by the table, the cards and the detail sheet. */
export const CROP_STATUS_TONE: Record<CropStatus, 'success' | 'info' | 'error' | 'neutral'> = {
  activo: 'success',
  cosechado: 'info',
  perdido: 'error',
  otro: 'neutral',
}

/** `2,5` / `12,5`: es-CO decimals, no trailing zeros. */
export const fmtHa = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 })
