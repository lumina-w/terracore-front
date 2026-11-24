import { ANIMAL_TYPE_TONE } from '@/components/ui/animal-icons'
import { CROP_TYPE_GLYPH } from '@/components/ui/crop-icons'
import { PRODUCTION_TYPE_GLYPH } from '@/components/ui/production-icons'
import { SUPPLY_TYPE_GLYPH } from '@/components/ui/supply-icons'
import type { Animal } from '@/features/animales/types'
import { normalizeType } from '@/features/produccion/catalog'
import { cn } from '@/lib/utils'

/**
 * Categorical chip tones from `--color-cat-1..8` in `index.css` (no green, red or
 * yellow so a category never reads as a semantic state).
 */
// eslint-disable-next-line react-refresh/only-export-components
export const CAT_CHIP_TONES = [
  'bg-cat-1-100 text-cat-1-foreground',
  'bg-cat-2-100 text-cat-2-foreground',
  'bg-cat-3-100 text-cat-3-foreground',
  'bg-cat-4-100 text-cat-4-foreground',
  'bg-cat-5-100 text-cat-5-foreground',
  'bg-cat-6-100 text-cat-6-foreground',
  'bg-cat-7-100 text-cat-7-foreground',
  'bg-cat-8-100 text-cat-8-foreground',
] as const

export type CatToneIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7

function hashToneIndex(key: string): CatToneIndex {
  let h = 0
  for (let i = 0; i < key.length; i++) {
    h = (h * 31 + key.charCodeAt(i)) >>> 0
  }
  return (h % CAT_CHIP_TONES.length) as CatToneIndex
}

/**
 * Categorical pill for types, categories, branches and causes. Unlike `Badge`
 * (reserved for statuses), it has no border, dot or icon.
 */
export function TypeChip({
  label,
  toneClass,
  toneIndex,
  className,
}: {
  label: string
  toneClass?: string
  toneIndex?: CatToneIndex
  className?: string
}) {
  const resolvedTone =
    toneClass ?? CAT_CHIP_TONES[toneIndex ?? hashToneIndex(label.toLowerCase().trim())]
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-pill px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        resolvedTone,
        className,
      )}
    >
      {label}
    </span>
  )
}

export function AnimalTypeChip({ tipo }: { tipo: Animal['tipo'] | string }) {
  const toneClass = ANIMAL_TYPE_TONE[tipo as Animal['tipo']] ?? ANIMAL_TYPE_TONE.Otro
  return <TypeChip label={tipo} toneClass={toneClass} />
}

export function CropTypeChip({ type, label }: { type: string; label: string }) {
  const look = CROP_TYPE_GLYPH[type] ?? CROP_TYPE_GLYPH.otro
  return <TypeChip label={label} toneClass={look.tone} />
}

export function SupplyTypeChip({ tipo }: { tipo: string }) {
  const look = SUPPLY_TYPE_GLYPH[tipo] ?? SUPPLY_TYPE_GLYPH.Otro
  return <TypeChip label={tipo} toneClass={look.tone} />
}

export function ProductionTypeChip({ tipo }: { tipo: string }) {
  const look = PRODUCTION_TYPE_GLYPH[normalizeType(tipo)] ?? PRODUCTION_TYPE_GLYPH.otro
  return <TypeChip label={tipo} toneClass={look.tone} />
}
