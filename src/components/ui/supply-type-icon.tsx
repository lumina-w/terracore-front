import { SUPPLY_TYPE_GLYPH } from '@/components/ui/supply-icons'
import { TypeIconChip, type TypeIconSize } from '@/components/ui/type-icon-chip'

/** The chip next to a supply's name: the icon of its type on that type's colour. */
export function SupplyTypeIcon({
  tipo,
  size = 36,
  className,
}: {
  tipo: string
  size?: TypeIconSize
  className?: string
}) {
  const { icon, tone } = SUPPLY_TYPE_GLYPH[tipo] ?? SUPPLY_TYPE_GLYPH.Otro
  return <TypeIconChip glyph={icon} tone={tone} label={tipo} size={size} className={className} />
}
