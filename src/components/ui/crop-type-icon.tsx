import { CROP_TYPE_GLYPH } from '@/components/ui/crop-icons'
import { TypeIconChip, type TypeIconSize } from '@/components/ui/type-icon-chip'

/**
 * The chip next to a crop's name: the icon of its category on that category's
 * own colour, never its initials (same idea as `AnimalTypeIcon`).
 */
export function CropTypeIcon({
  type,
  label,
  size = 36,
  className,
}: {
  type: string
  /** Accessible name, the category label ("Cereales"). */
  label: string
  size?: TypeIconSize
  className?: string
}) {
  const { icon, tone } = CROP_TYPE_GLYPH[type] ?? CROP_TYPE_GLYPH.otro
  return <TypeIconChip glyph={icon} tone={tone} label={label} size={size} className={className} />
}
