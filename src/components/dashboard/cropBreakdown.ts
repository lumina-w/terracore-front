import {
  CLOSE_REASON_LABEL,
  CROP_TYPE_LABEL,
  activeArea,
  isCropClosed,
  type Crop,
} from '@/features/cultivos/types'
import type { DonutSlice } from '@/components/dashboard/animalBreakdown'

/** How the "Cultivos" donut slices the crops. */
export const CROP_GROUPINGS = [
  { value: 'tipo', label: 'Tipo' },
  { value: 'area', label: 'Área' },
  { value: 'ciclo', label: 'Ciclo' },
] as const

export type CropGrouping = (typeof CROP_GROUPINGS)[number]['value']

export type DonutCrop = Pick<
  Crop,
  'type' | 'name' | 'area_hectares' | 'partial_losses' | 'close_reason'
>

export const cropTypeLabel = (t: string): string =>
  CROP_TYPE_LABEL[t as Crop['type']] ?? (t || 'Otro')

/**
 * The slices of the donut, biggest first. `tipo` counts the cycles in course and
 * `area` adds up their hectares (a partial loss takes its area out), both by
 * type, or by what is planted once one type is picked. `ciclo` counts every crop
 * by how its cycle ended, the open ones as "En curso".
 */
export function groupCrops(
  crops: DonutCrop[],
  by: CropGrouping,
  type: string | null = null,
): DonutSlice[] {
  const sums = new Map<string, number>()
  for (const c of crops) {
    if (type && c.type !== type) continue
    if (by !== 'ciclo' && isCropClosed(c)) continue
    const key =
      by === 'ciclo'
        ? c.close_reason
          ? CLOSE_REASON_LABEL[c.close_reason]
          : 'En curso'
        : type
          ? c.name?.trim() || 'Sin nombre'
          : cropTypeLabel(c.type)
    const add = by === 'area' ? activeArea(c) : 1
    sums.set(key, (sums.get(key) ?? 0) + add)
  }
  return [...sums.entries()]
    .map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))
    .filter((s) => s.value > 0)
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
}

/** The crop types present, for the type picker. */
export function cropTypes(crops: DonutCrop[]): string[] {
  return [...new Set(crops.map((c) => c.type))].sort((a, b) =>
    cropTypeLabel(a).localeCompare(cropTypeLabel(b)),
  )
}
