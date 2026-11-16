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

/**
 * How a cycle ends (`close_reason` of `backend/crops/models.py`). A seasonal crop ends
 * with its final harvest; a perennial one (coffee, cacao, fruit trees) harvests many
 * times and only ends when it is renewed or removed.
 */
export const CLOSE_REASONS = ['cosecha_final', 'perdida_total', 'renovacion', 'otro'] as const
export const LOSS_CAUSES = ['clima', 'plaga_enfermedad', 'otra'] as const

export type CloseReason = (typeof CLOSE_REASONS)[number]
export type LossCause = (typeof LOSS_CAUSES)[number]

export const CLOSE_REASON_LABEL: Record<CloseReason, string> = {
  cosecha_final: 'Cosecha final',
  perdida_total: 'Pérdida total',
  renovacion: 'Renovación o erradicación',
  otro: 'Otro',
}

export const CLOSE_REASON_HINT: Record<CloseReason, string> = {
  cosecha_final: 'El ciclo terminó con su última cosecha (maíz, fríjol, hortalizas).',
  perdida_total: 'Se perdió todo el cultivo antes de cosecharlo.',
  renovacion: 'Un cultivo perenne (café, cacao, frutales) se renueva o se arranca.',
  otro: 'Cualquier otro motivo: descríbelo en las notas.',
}

export const LOSS_CAUSE_LABEL: Record<LossCause, string> = {
  clima: 'Clima',
  plaga_enfermedad: 'Plaga o enfermedad',
  otra: 'Otra',
}

/** What the server derives as the status of a closed crop (`STATUS_BY_REASON`). */
export const STATUS_BY_REASON: Record<CloseReason, 'cosechado' | 'perdido' | 'otro'> = {
  cosecha_final: 'cosechado',
  perdida_total: 'perdido',
  renovacion: 'otro',
  otro: 'otro',
}

/** A loss that leaves the cycle open: part of the area, on a day, for a cause. */
export interface PartialLoss {
  date: string
  /** Hectares, decimal text with up to 2 decimals. */
  area_hectares: string
  cause: LossCause
  note: string
}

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
  /** Derived by the server from `close_reason`: activo while the cycle is open. */
  status: CropStatus
  /** Null while the cycle is open; set together with `closed_at`. */
  close_reason: CloseReason | null
  closed_at: string | null
  /** Only for a total loss; empty otherwise. */
  loss_cause: LossCause | ''
  close_note: string
  partial_losses: PartialLoss[]
  /** Where in the facility the crop is (Lote 3, Ladera norte), free text. */
  location: string
  facility: string | null
  note: string
  /** Set by the server; only present on rows read from Dexie. */
  created_at?: string
  /** True while the row waits in the outbox to reach the server. */
  _dirty?: boolean
}

/** What the crop form and the import write. Cycle fields are optional. */
export type CropDraft = Omit<
  Crop,
  | 'id'
  | 'created_at'
  | '_dirty'
  | 'status'
  | 'close_reason'
  | 'closed_at'
  | 'loss_cause'
  | 'close_note'
  | 'partial_losses'
> &
  Partial<
    Pick<
      Crop,
      'status' | 'close_reason' | 'closed_at' | 'loss_cause' | 'close_note' | 'partial_losses'
    >
  >

/** The closing of a cycle, as `useCultivos.closeCycle` sends it. */
export interface CropClosure {
  reason: CloseReason
  closedAt: string
  lossCause: LossCause | ''
  note: string
}

export const isCropClosed = (c: Pick<Crop, 'close_reason'>) => c.close_reason != null

/** Hectares lost in partial losses. */
export const lostArea = (c: Pick<Crop, 'partial_losses'>) =>
  Math.round(c.partial_losses.reduce((sum, l) => sum + Number(l.area_hectares), 0) * 100) / 100

/** Hectares still in production: none once the cycle is closed. */
export const activeArea = (c: Pick<Crop, 'area_hectares' | 'partial_losses' | 'close_reason'>) =>
  isCropClosed(c) ? 0 : Math.max(0, Math.round((Number(c.area_hectares) - lostArea(c)) * 100) / 100)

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

/**
 * The crops a batch dated `batchDate` can point at: open cycles, the ones that closed
 * on or after that day, and the one already linked (an older batch keeps showing it).
 */
export function cropsForBatch<C extends Pick<Crop, 'id' | 'closed_at'>>(
  crops: C[],
  batchDate: string,
  linkedId: string,
): C[] {
  return crops.filter(
    (c) => !c.closed_at || !batchDate || batchDate <= c.closed_at || c.id === linkedId,
  )
}

/** Why a batch cannot be dated after its crop's closing day, or null (server rule too). */
export function batchAfterClosureError(
  crop: Pick<Crop, 'code' | 'closed_at'> | undefined,
  batchDate: string,
): string | null {
  if (!crop?.closed_at || !batchDate || batchDate <= crop.closed_at) return null
  const [y, m, d] = crop.closed_at.split('-')
  return `${crop.code} cerró su ciclo el ${d}/${m}/${y}: el lote no puede ser posterior.`
}

/** `2026-05-01` as `01/05/2026`; `-` when there is no date. */
export function fmtDay(iso: string | null | undefined) {
  if (!iso) return '-'
  const [y, m, d] = iso.split('-')
  return y && m && d ? `${d}/${m}/${y}` : '-'
}
