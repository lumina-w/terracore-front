/** How the "Animales activos" donut slices the herd. */

export const ANIMAL_GROUPINGS = [
  { value: 'tipo', label: 'Tipo' },
  { value: 'sexo', label: 'Sexo' },
  { value: 'salud', label: 'Salud' },
] as const

export type AnimalGrouping = (typeof ANIMAL_GROUPINGS)[number]['value']

/** What the slices are: a chip grouping, or breeds once one type is picked under "Tipo". */
export type DonutGrouping = AnimalGrouping | 'raza'

export interface DonutAnimal {
  type: string
  sex?: string | null
  breed?: string | null
  health_status?: string | null
}

export interface DonutSlice {
  name: string
  value: number
}

const HEALTH_LABELS: Record<string, string> = {
  sano: 'Sano',
  enfermo: 'Enfermo',
  en_tratamiento: 'En tratamiento',
  cuarentena: 'Cuarentena',
  fallecido: 'Fallecido',
}

function groupKey(animal: DonutAnimal, by: DonutGrouping): string {
  if (by === 'raza') return animal.breed?.trim() || 'sin raza'
  if (by === 'sexo') return animal.sex ? animal.sex : 'sin sexo'
  if (by === 'salud') {
    const h = animal.health_status ?? ''
    return HEALTH_LABELS[h] ?? (h || 'sin estado')
  }
  return animal.type || 'otro'
}

/** One slice per group, biggest first; ties keep alphabetical order. */
export function groupAnimals(animals: DonutAnimal[], by: DonutGrouping): DonutSlice[] {
  const counts = new Map<string, number>()
  for (const a of animals) {
    const k = groupKey(a, by)
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
}

/** Animal types in the herd, for the type filter shown when grouping by sex or health. */
export function herdTypes(animals: DonutAnimal[]): DonutSlice[] {
  return groupAnimals(animals, 'tipo')
}

/**
 * The Animales list filtered to one slice (and to the type picked, when the
 * slices are breeds, sexes or health states), in the query the list reads on
 * load. `null` for a slice the list cannot filter by, like "sin sexo".
 */
export function animalsListUrl(
  by: DonutGrouping,
  slice: string,
  type: string | null = null,
): string | null {
  const p = new URLSearchParams()
  if (by === 'tipo') p.set('type', slice)
  else if (by === 'raza') {
    if (slice === 'sin raza') return null
    p.set('breed', slice)
  } else if (by === 'sexo') {
    if (slice !== 'macho' && slice !== 'hembra') return null
    p.set('sex', slice)
  } else {
    const health = Object.keys(HEALTH_LABELS).find((k) => HEALTH_LABELS[k] === slice)
    if (!health) return null
    p.set('health_status', health)
  }
  if (type && by !== 'tipo') p.set('type', type)
  return `/animales?${p.toString()}`
}
