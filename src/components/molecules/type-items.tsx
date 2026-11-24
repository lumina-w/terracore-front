import type React from 'react'
import type { KpiDistributionItem } from '@/components/molecules/kpi-card'
import { ANIMAL_TYPE_ICON, ANIMAL_TYPE_TONE } from '@/components/ui/animal-icons'
import { CROP_TYPE_GLYPH } from '@/components/ui/crop-icons'
import { SUPPLY_TYPE_GLYPH } from '@/components/ui/supply-icons'
import { PRODUCTION_TYPE_GLYPH } from '@/components/ui/production-icons'
import { normalizeType } from '@/features/produccion/catalog'
import type { Animal } from '@/features/animales/types'
import { CROP_TYPE_LABEL, type Crop } from '@/features/cultivos/types'

/**
 * One type of animal, crop or supply as a part of a `KpiDistribution`: its icon,
 * chip and bar colours, the same on every summary card and on the Panel.
 */

export const ANIMAL_TYPES = [
  'bovino',
  'porcino',
  'ovino',
  'caprino',
  'equino',
  'avicola',
  'otro',
] as const
export type AnimalTypeKey = (typeof ANIMAL_TYPES)[number]

export const ANIMAL_TYPE_LABEL: Record<AnimalTypeKey, Animal['tipo']> = {
  bovino: 'Bovino',
  porcino: 'Porcino',
  ovino: 'Ovino',
  caprino: 'Caprino',
  equino: 'Equino',
  avicola: 'Avícola',
  otro: 'Otro',
} as Record<AnimalTypeKey, Animal['tipo']>

/** Bar colour of each type: the colour of its icon, spelled out so Tailwind finds it. */
const ANIMAL_TYPE_BAR: Record<AnimalTypeKey, string> = {
  bovino: 'bg-animal-bovino-foreground',
  porcino: 'bg-animal-porcino-foreground',
  ovino: 'bg-animal-ovino-foreground',
  caprino: 'bg-animal-caprino-foreground',
  equino: 'bg-animal-equino-foreground',
  avicola: 'bg-animal-avicola-foreground',
  otro: 'bg-animal-otro-foreground',
}

export function animalTypeItem(
  t: AnimalTypeKey,
  count: React.ReactNode,
  value?: number,
  tooltip?: React.ReactNode,
): KpiDistributionItem {
  const tipo = ANIMAL_TYPE_LABEL[t]
  const Glyph = ANIMAL_TYPE_ICON[tipo]
  return {
    key: t,
    label: tipo,
    count,
    value,
    icon: <Glyph size={15} strokeWidth={1.75} />,
    chipClass: ANIMAL_TYPE_TONE[tipo],
    barClass: ANIMAL_TYPE_BAR[t],
    tooltip,
  }
}

export function cropTypeItem(
  t: string,
  count: React.ReactNode,
  value?: number,
  tooltip?: React.ReactNode,
): KpiDistributionItem {
  const look = CROP_TYPE_GLYPH[t] ?? CROP_TYPE_GLYPH.otro
  const Glyph = look.icon
  return {
    key: t,
    label: CROP_TYPE_LABEL[t as Crop['type']] ?? t,
    count,
    value,
    icon: <Glyph size={15} strokeWidth={1.75} />,
    chipClass: look.tone,
    barClass: look.bar,
    tooltip,
  }
}

/** `tipo` is the label the Insumos module shows (Alimento, Vacuna...). */
export function supplyTypeItem(
  tipo: string,
  count: React.ReactNode,
  value?: number,
  tooltip?: React.ReactNode,
): KpiDistributionItem {
  const look = SUPPLY_TYPE_GLYPH[tipo] ?? SUPPLY_TYPE_GLYPH.Otro
  const Glyph = look.icon
  return {
    key: tipo,
    label: tipo,
    count,
    value,
    icon: <Glyph size={15} strokeWidth={1.75} />,
    chipClass: look.tone,
    barClass: look.bar,
    tooltip,
  }
}

/**
 * One production line (a type in one unit) as a part of a distribution. `type` is the
 * production type of the catalog; `label` is how the line reads (with its unit when
 * the type was produced in more than one).
 */
export function productionTypeItem(
  type: string,
  label: string,
  count: React.ReactNode,
  value?: number,
  tooltip?: React.ReactNode,
): KpiDistributionItem {
  const look = PRODUCTION_TYPE_GLYPH[normalizeType(type)] ?? PRODUCTION_TYPE_GLYPH.otro
  const Glyph = look.icon
  return {
    key: label,
    label,
    count,
    value,
    icon: <Glyph size={15} strokeWidth={1.75} />,
    chipClass: look.tone,
    barClass: look.bar,
    tooltip,
  }
}
