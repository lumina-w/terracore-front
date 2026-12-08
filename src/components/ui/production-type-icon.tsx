import { normalizeType } from '@/features/produccion/catalog'
import { PRODUCTION_BRANCH_FALLBACK, PRODUCTION_TYPE_GLYPH } from '@/components/ui/production-icons'
import { TypeIconChip, type TypeIconSize } from '@/components/ui/type-icon-chip'

/** The coloured square next to a production batch's name: the glyph of its production type (or branch). */
export function ProductionTypeIcon({
  tipo,
  rama,
  size = 36,
  className,
}: {
  tipo: string
  rama?: string
  size?: TypeIconSize
  className?: string
}) {
  const normalized = normalizeType(tipo)
  const normBranch = rama?.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
  const branchLook =
    normalized === 'otro' && (normBranch === 'pecuaria' || normBranch === 'agricola')
      ? PRODUCTION_BRANCH_FALLBACK[normBranch]
      : null
  const { icon, tone } =
    branchLook ?? PRODUCTION_TYPE_GLYPH[normalized] ?? PRODUCTION_TYPE_GLYPH.otro
  return <TypeIconChip glyph={icon} tone={tone} label={tipo} size={size} className={className} />
}
