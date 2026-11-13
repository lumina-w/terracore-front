/** Categories, not species: the crop itself is the free-text `name`. */
export const CROP_TYPES = [
  'cereales',
  'leguminosas',
  'hortalizas',
  'frutales',
  'raices',
  'oleaginosas',
  'bebidas',
  'azucareros',
  'forrajeros',
  'fibra',
  'aromaticas',
  'ornamentales',
  'otro',
] as const
export const CROP_STATUSES = ['activo', 'cosechado', 'perdido', 'otro'] as const

export type CropType = (typeof CROP_TYPES)[number]
export type CropStatus = (typeof CROP_STATUSES)[number]

export const CROP_TYPE_LABEL: Record<CropType, string> = {
  cereales: 'Cereales',
  leguminosas: 'Leguminosas de grano',
  hortalizas: 'Hortalizas',
  frutales: 'Frutales',
  raices: 'Raíces y tubérculos',
  oleaginosas: 'Oleaginosas',
  bebidas: 'Cultivos para bebidas',
  azucareros: 'Cultivos azucareros',
  forrajeros: 'Forrajeros',
  fibra: 'Cultivos para fibra',
  aromaticas: 'Aromáticas y medicinales',
  ornamentales: 'Ornamentales',
  otro: 'Otro',
}

/** What each category holds, shown under the Tipo field and in the import guide. */
export const CROP_TYPE_EXAMPLES: Record<CropType, string> = {
  cereales: 'maíz, arroz, trigo y sorgo',
  leguminosas: 'fríjol, lenteja, garbanzo y arveja seca',
  hortalizas: 'tomate, lechuga, cebolla y zanahoria',
  frutales: 'plátano, banano, aguacate, mango y cítricos',
  raices: 'yuca, papa, ñame y arracacha',
  oleaginosas: 'palma de aceite, soya, girasol y ajonjolí',
  bebidas: 'café, cacao y té',
  azucareros: 'caña de azúcar y remolacha azucarera',
  forrajeros: 'pasto de corte, alfalfa y maíz para ensilaje',
  fibra: 'algodón, fique y sisal',
  aromaticas: 'menta, romero y manzanilla',
  ornamentales: 'rosas, claveles y orquídeas',
  otro: 'cualquier cultivo que no esté en las demás',
}

/**
 * The species-based types before the categories, with the category and name
 * the server migration gave them. Old files and old cached rows still read.
 */
export const LEGACY_CROP_TYPES: Record<string, { type: CropType; name: string }> = {
  platano: { type: 'frutales', name: 'Plátano' },
  cacao: { type: 'bebidas', name: 'Cacao' },
  maiz: { type: 'cereales', name: 'Maíz' },
  cafe: { type: 'bebidas', name: 'Café' },
}

export const CROP_STATUS_LABEL: Record<CropStatus, string> = {
  activo: 'Activo',
  cosechado: 'Cosechado',
  perdido: 'Perdido',
  otro: 'Otro',
}

/** Code prefix of each category: the ID is `PREFIX-NNN`, like the animal codes. */
export const CROP_TYPE_PREFIX: Record<CropType, string> = {
  cereales: 'CER',
  leguminosas: 'LEG',
  hortalizas: 'HOR',
  frutales: 'FRU',
  raices: 'RAI',
  oleaginosas: 'OLE',
  bebidas: 'BEB',
  azucareros: 'AZU',
  forrajeros: 'FOR',
  fibra: 'FIB',
  aromaticas: 'ARO',
  ornamentales: 'ORN',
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
  /** What is planted, free text (Plátano, Maíz amarillo). Empty only on very old rows. */
  name: string
  variety: string
  area_hectares: string
  planting_date: string
  /** Cost of sowing, COP, decimal text. Required on create (0 is valid); null on old crops. */
  planting_cost?: string | null
  /** Cost of the cycle (maintenance), COP, decimal text. Same rules as `planting_cost`. */
  maintenance_cost?: string | null
  status: CropStatus
  /** Where in the facility the crop is (Lote 3, Ladera norte), free text. */
  location: string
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

/** The crop as people name it: its `name`, or the category on a row that has none. */
export const cropDisplayName = (c: Pick<Crop, 'type' | 'name'>) =>
  c.name || CROP_TYPE_LABEL[c.type] || c.type

/** Badge tone of each status, shared by the table, the cards and the detail sheet. */
export const CROP_STATUS_TONE: Record<CropStatus, 'success' | 'info' | 'error' | 'neutral'> = {
  activo: 'success',
  cosechado: 'info',
  perdido: 'error',
  otro: 'neutral',
}

/** `2,5` / `12,5`: es-CO decimals, no trailing zeros. */
export const fmtHa = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 })
