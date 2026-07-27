export const CROP_TYPES = ['platano', 'cacao', 'maiz', 'cafe', 'otro'] as const
export const CROP_STATUSES = ['activo', 'cosechado', 'perdido', 'otro'] as const

export type CropType = (typeof CROP_TYPES)[number]
export type CropStatus = (typeof CROP_STATUSES)[number]

export const CROP_TYPE_LABEL: Record<CropType, string> = {
  platano: 'Plátano',
  cacao: 'Cacao',
  maiz: 'Maíz',
  cafe: 'Café',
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
  status: CropStatus
  facility: string | null
  note: string
}

export type CropDraft = Omit<Crop, 'id'>

export function isCropType(value: string): value is CropType {
  return (CROP_TYPES as readonly string[]).includes(value)
}

export function isCropStatus(value: string): value is CropStatus {
  return (CROP_STATUSES as readonly string[]).includes(value)
}
