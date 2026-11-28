/**
 * Classification of a production batch, mirroring `backend/production/catalog.py`:
 * a branch (Pecuaria or Agrícola), a production type that sets the ID prefix,
 * and a free-text product inside the type. It also says which animals or which
 * crop cycles can have produced a batch, so the form only offers those.
 */

export type Branch = 'pecuaria' | 'agricola'

export const BRANCH_LABEL: Record<Branch, string> = {
  pecuaria: 'Pecuaria',
  agricola: 'Agrícola',
}

export const PRODUCTION_TYPES = [
  'leche',
  'huevos',
  'carnes',
  'apicolas',
  'fibras',
  'cereales',
  'leguminosas',
  'frutas',
  'hortalizas',
  'raices',
  'cafe_cacao',
  'oleaginosas',
  'azucareros',
  'forrajes',
  'otro',
] as const

export type ProductionType = (typeof PRODUCTION_TYPES)[number]

/** Branch (null = either, for `otro`), label, ID prefix and default unit. */
export const TYPE_INFO: Record<
  ProductionType,
  { branch: Branch | null; label: string; prefix: string; unit: string }
> = {
  leche: { branch: 'pecuaria', label: 'Leche', prefix: 'LEC', unit: 'L' },
  huevos: { branch: 'pecuaria', label: 'Huevos', prefix: 'HUE', unit: 'unidades' },
  carnes: { branch: 'pecuaria', label: 'Carnes', prefix: 'CAR', unit: 'kg' },
  apicolas: { branch: 'pecuaria', label: 'Productos apícolas', prefix: 'API', unit: 'kg' },
  fibras: { branch: 'pecuaria', label: 'Fibras animales', prefix: 'FIB', unit: 'kg' },
  cereales: { branch: 'agricola', label: 'Cereales', prefix: 'CER', unit: 'kg' },
  leguminosas: { branch: 'agricola', label: 'Leguminosas de grano', prefix: 'LEG', unit: 'kg' },
  frutas: { branch: 'agricola', label: 'Frutas', prefix: 'FRU', unit: 'kg' },
  hortalizas: { branch: 'agricola', label: 'Hortalizas', prefix: 'HOR', unit: 'kg' },
  raices: { branch: 'agricola', label: 'Raíces y tubérculos', prefix: 'RAI', unit: 'kg' },
  cafe_cacao: { branch: 'agricola', label: 'Café y cacao', prefix: 'CAF', unit: 'kg' },
  oleaginosas: { branch: 'agricola', label: 'Oleaginosas', prefix: 'OLE', unit: 'kg' },
  azucareros: { branch: 'agricola', label: 'Cultivos azucareros', prefix: 'AZU', unit: 'kg' },
  forrajes: { branch: 'agricola', label: 'Forrajes', prefix: 'FOR', unit: 'kg' },
  otro: { branch: null, label: 'Otro', prefix: 'OTR', unit: 'unidades' },
}

export const typeLabel = (t: string): string => TYPE_INFO[t as ProductionType]?.label ?? t

export const typesOfBranch = (b: Branch): ProductionType[] =>
  PRODUCTION_TYPES.filter((t) => TYPE_INFO[t].branch === b || TYPE_INFO[t].branch === null)

/** Old product types a batch saved before the rename may still carry. */
export const LEGACY_TYPES: Record<string, { type: ProductionType; product: string }> = {
  huevo: { type: 'huevos', product: '' },
  carne: { type: 'carnes', product: '' },
  queso: { type: 'leche', product: 'Queso' },
  miel: { type: 'apicolas', product: 'Miel' },
  lana: { type: 'fibras', product: 'Lana' },
  cafe: { type: 'cafe_cacao', product: '' },
  cultivo: { type: 'otro', product: '' },
}

export function normalizeType(t: string): ProductionType {
  if ((PRODUCTION_TYPES as readonly string[]).includes(t)) return t as ProductionType
  if (LEGACY_TYPES[t]) return LEGACY_TYPES[t].type
  const target = norm(t)
  if (!target) return 'otro'
  const byLabel = PRODUCTION_TYPES.find(
    (k) => norm(TYPE_INFO[k].label) === target || norm(k) === target,
  )
  if (byLabel) return byLabel
  const byLegacy = Object.entries(LEGACY_TYPES).find(([k]) => norm(k) === target)
  return byLegacy?.[1].type ?? 'otro'
}

/** Suggested products of each type; the product stays free text. */
export const PRODUCT_SUGGESTIONS: Record<ProductionType, string[]> = {
  leche: ['Leche cruda de vaca', 'Leche de cabra', 'Leche de oveja', 'Queso'],
  huevos: ['Huevo de gallina', 'Huevos fértiles de gallina', 'Huevo de codorniz', 'Huevo de pato'],
  carnes: ['Carne bovina', 'Carne porcina', 'Carne ovina', 'Carne caprina', 'Carne de pollo'],
  apicolas: ['Miel', 'Polen', 'Cera'],
  fibras: ['Lana', 'Fibra caprina'],
  cereales: ['Maíz', 'Arroz', 'Sorgo'],
  leguminosas: ['Fríjol', 'Arveja', 'Soya'],
  frutas: ['Plátano', 'Aguacate', 'Mango', 'Cítricos'],
  hortalizas: ['Tomate', 'Cebolla', 'Lechuga'],
  raices: ['Papa', 'Yuca', 'Ñame'],
  cafe_cacao: ['Café cereza', 'Café pergamino seco', 'Cacao en grano'],
  oleaginosas: ['Palma de aceite', 'Maní'],
  azucareros: ['Caña de azúcar', 'Panela'],
  forrajes: ['Pasto de corte', 'Ensilaje'],
  otro: [],
}

/** Crop category -> the production type it yields (`otro` takes any cycle). */
const CROP_TO_TYPE: Record<string, ProductionType> = {
  cereales: 'cereales',
  leguminosas: 'leguminosas',
  hortalizas: 'hortalizas',
  frutales: 'frutas',
  raices: 'raices',
  oleaginosas: 'oleaginosas',
  bebidas: 'cafe_cacao',
  azucareros: 'azucareros',
  forrajeros: 'forrajes',
}

export const cropYields = (cropType: string, type: ProductionType): boolean =>
  type === 'otro' || CROP_TO_TYPE[cropType] === type

/** The production type a crop cycle yields: what the form preselects. */
export const typeOfCrop = (cropType: string): ProductionType => CROP_TO_TYPE[cropType] ?? 'otro'

export const ANIMAL_PURPOSES = [
  'leche',
  'huevos_consumo',
  'huevos_fertiles',
  'reproduccion',
  'carne',
  'fibra',
] as const
export type AnimalPurpose = (typeof ANIMAL_PURPOSES)[number]

export const PURPOSE_LABEL: Record<AnimalPurpose, string> = {
  leche: 'Leche',
  huevos_consumo: 'Huevos para consumo',
  huevos_fertiles: 'Huevos fértiles',
  reproduccion: 'Reproducción',
  carne: 'Carne',
  fibra: 'Fibra',
}

/** Purposes that make sense for each animal type, in the form's order. */
export const PURPOSES_BY_TYPE: Record<string, AnimalPurpose[]> = {
  bovino: ['leche', 'carne', 'reproduccion'],
  caprino: ['leche', 'carne', 'fibra', 'reproduccion'],
  ovino: ['leche', 'carne', 'fibra', 'reproduccion'],
  porcino: ['carne', 'reproduccion'],
  avicola: ['huevos_consumo', 'huevos_fertiles', 'carne', 'reproduccion'],
  equino: ['reproduccion'],
  otro: ['leche', 'huevos_consumo', 'carne', 'fibra', 'reproduccion'],
}

export const AVIAN_SPECIES = ['Gallina', 'Codorniz', 'Pato', 'Pavo', 'Ganso'] as const

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

interface AnimalRule {
  animalTypes?: string[]
  species?: string
  sex?: 'hembra'
  purposes?: AnimalPurpose[]
}

const TYPE_RULES: Partial<Record<ProductionType, AnimalRule>> = {
  leche: { sex: 'hembra', purposes: ['leche'] },
  huevos: {
    animalTypes: ['avicola'],
    sex: 'hembra',
    purposes: ['huevos_consumo', 'huevos_fertiles'],
  },
  carnes: { purposes: ['carne'] },
  fibras: { purposes: ['fibra'] },
}

const PRODUCT_RULES: Record<string, AnimalRule> = {
  'leche de vaca': { animalTypes: ['bovino'] },
  'leche cruda de vaca': { animalTypes: ['bovino'] },
  'leche de cabra': { animalTypes: ['caprino'] },
  'leche de oveja': { animalTypes: ['ovino'] },
  'huevo de gallina': { species: 'gallina', purposes: ['huevos_consumo'] },
  'huevos de gallina': { species: 'gallina', purposes: ['huevos_consumo'] },
  'huevos fertiles de gallina': { species: 'gallina', purposes: ['huevos_fertiles'] },
  'huevo de codorniz': { species: 'codorniz' },
  'huevos de codorniz': { species: 'codorniz' },
  'huevo de pato': { species: 'pato' },
  'carne bovina': { animalTypes: ['bovino'] },
  'carne porcina': { animalTypes: ['porcino'] },
  'carne ovina': { animalTypes: ['ovino'] },
  'carne caprina': { animalTypes: ['caprino'] },
  'carne de pollo': { animalTypes: ['avicola'] },
  lana: { animalTypes: ['ovino'] },
  'fibra caprina': { animalTypes: ['caprino'] },
}

export interface OriginAnimal {
  type: string
  species?: string
  sex?: string
  purposes?: string[]
}

/** Whether an animal can have produced this product (same rule as the server). */
export function animalCompatible(a: OriginAnimal, type: ProductionType, product: string): boolean {
  const rule = { ...TYPE_RULES[type], ...PRODUCT_RULES[norm(product)] }
  if (rule.animalTypes && !rule.animalTypes.includes(a.type)) return false
  if (rule.species && a.species && norm(a.species) !== rule.species) return false
  if (rule.sex && a.sex && a.sex !== rule.sex) return false
  if (rule.purposes && a.purposes?.length && !rule.purposes.some((p) => a.purposes!.includes(p)))
    return false
  return true
}

/** Bee products come from hives, not from animals of the herd. */
export const needsAnimals = (type: ProductionType) => type !== 'apicolas'
