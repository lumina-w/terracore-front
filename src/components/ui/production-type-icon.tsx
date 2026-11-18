import { normalizeType } from '@/features/produccion/catalog'
import { PRODUCTION_TYPE_GLYPH } from './production-icons'
import { TypeIconChip, type TypeIconSize } from './type-icon-chip'

/** The coloured square next to a production batch's name: the glyph of its production type. */
export function ProductionTypeIcon({
  tipo,
  size = 36,
  className,
}: {
  tipo: string
  size?: TypeIconSize
  className?: string
}) {
  const { icon, tone } = PRODUCTION_TYPE_GLYPH[normalizeType(tipo)] ?? PRODUCTION_TYPE_GLYPH.otro
  return <TypeIconChip glyph={icon} tone={tone} label={tipo} size={size} className={className} />
}
