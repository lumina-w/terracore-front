export type SupplyItem = {
  name: string
  quantity: number
  unit: string
}

export const CATEGORY_GROUPS = ['ganaderia', 'cultivos'] as const

export type CategoryGroup = (typeof CATEGORY_GROUPS)[number]

export const CATEGORY_GROUP_LABEL: Record<CategoryGroup, string> = {
  ganaderia: 'Ganadería',
  cultivos: 'Cultivos',
}

/**
 * Which half of the business each product type belongs to, mirroring
 * `CATEGORY_GROUPS` in `backend/production/models.py`. Producción renders from
 * Dexie, not from a list request, so there is no url for `?category_group=` to
 * ride on: the cut happens here, the same way `scopedToFacility` reproduces
 * `?facility=` locally.
 *
 * `otro` sits in both on purpose, as it does on the backend: it is the catch-all
 * bucket, and hiding it from either side would drop batches out of every
 * filtered list.
 */
const GROUP_TYPES: Record<CategoryGroup, BackendBatch['product_type'][]> = {
  ganaderia: ['leche', 'huevo', 'carne', 'queso', 'miel', 'lana', 'otro'],
  cultivos: ['cultivo', 'frutas', 'hortalizas', 'cafe', 'otro'],
}

export function isInCategoryGroup(
  productType: BackendBatch['product_type'],
  group: CategoryGroup,
): boolean {
  return GROUP_TYPES[group].includes(productType)
}

export type BackendBatch = {
  id: string
  batch_code: string
  date: string
  product_type: 'leche' | 'huevo' | 'cultivo' | 'carne' | 'queso' |
                'miel' | 'lana' | 'frutas' | 'hortalizas' | 'cafe' | 'otro'
  quantity: string
  unit: string
  supplies_used: SupplyItem[]
  responsible: string
  hours_worked: string | null
  cost: string | null
  notes: string
  sale_price?: string | null
}

export type LoteProd = {
  _uuid: string
  id: string              // batch_code
  _dirty?: boolean
  fecha: string           // date
  producto: string        // display name del product_type
  cantidad: number
  unidad: string
  suppliesUsed: SupplyItem[]
  responsable: string
  horas: number | null
  costo: number | null
  notas: string
  sale_price?: number | null
}
