import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { useActiveFacility } from '@/context/facility-context'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import type { CropType } from '@/features/cultivos/types'

/**
 * What each animal type yields, in the product labels a batch can carry. The
 * backend has a closed list of product types, so chicken meat is `Carne`.
 */
const PRODUCTS_BY_ANIMAL: Record<string, readonly string[]> = {
  bovino: ['Leche', 'Carne', 'Queso'],
  porcino: ['Carne'],
  ovino: ['Leche', 'Carne', 'Lana', 'Queso'],
  caprino: ['Leche', 'Carne', 'Queso'],
  equino: ['Otro'],
  avicola: ['Huevos', 'Carne'],
  otro: ['Miel', 'Otro'],
}

/** What each crop category yields; coffee is the only crop with its own product. */
const PRODUCTS_BY_CROP: Record<CropType, readonly string[]> = {
  cereales: ['Cultivo'],
  leguminosas: ['Cultivo'],
  hortalizas: ['Hortalizas'],
  frutales: ['Frutas'],
  raices: ['Cultivo'],
  oleaginosas: ['Cultivo'],
  bebidas: ['Café', 'Cultivo'],
  azucareros: ['Cultivo'],
  forrajeros: ['Cultivo'],
  fibra: ['Cultivo'],
  aromaticas: ['Cultivo'],
  ornamentales: ['Cultivo'],
  otro: ['Cultivo'],
}

/** Display order of the product filter, the same as the batch form. */
const PRODUCT_ORDER = [
  'Leche',
  'Huevos',
  'Cultivo',
  'Carne',
  'Queso',
  'Miel',
  'Lana',
  'Frutas',
  'Hortalizas',
  'Café',
  'Otro',
]

/**
 * The products the tenant can actually produce: what its animals and crops
 * yield, plus whatever a recorded batch already carries, so an old batch whose
 * animal or crop is gone stays filterable.
 */
export function productOptionsFor(
  animalTypes: Iterable<string>,
  cropTypes: Iterable<string>,
  recorded: Iterable<string>,
): string[] {
  const set = new Set<string>()
  for (const t of animalTypes) PRODUCTS_BY_ANIMAL[t.toLowerCase()]?.forEach((p) => set.add(p))
  for (const t of cropTypes) PRODUCTS_BY_CROP[t as CropType]?.forEach((p) => set.add(p))
  for (const p of recorded) if (p) set.add(p)
  const rank = (p: string) => {
    const i = PRODUCT_ORDER.indexOf(p)
    return i === -1 ? PRODUCT_ORDER.length : i
  }
  return [...set].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'es'))
}

/** Animal types of the active herd on screen (exited animals produce nothing). */
export function useAnimalTypes(): string[] {
  const { facilityId } = useActiveFacility()
  const rows = useLiveQuery(
    () => db.animals.filter((r) => !r.deleted_at && !r.exit_reason).toArray(),
    [],
  )
  return useMemo(() => {
    if (!rows) return []
    const scoped = scopedToFacility(rows as unknown as Record<string, unknown>[], facilityId)
    return [...new Set(scoped.map((r) => String(r.type ?? '')).filter(Boolean))]
  }, [rows, facilityId])
}
