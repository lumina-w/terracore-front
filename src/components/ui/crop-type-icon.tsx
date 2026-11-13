import {
  Bean,
  Candy,
  Carrot,
  Cherry,
  Clover,
  Coffee,
  Flower,
  Leaf,
  LeafyGreen,
  Spool,
  Sprout,
  TreePalm,
  Wheat,
  type LucideIcon,
} from 'lucide-react'
import { TypeIconChip, type TypeIconSize } from './type-icon-chip'

/** Glyph and colour of each crop category; unknown values fall back to Otro. */
const CROP_TYPE_GLYPH: Record<string, { icon: LucideIcon; tone: string }> = {
  cereales: { icon: Wheat, tone: 'bg-crop-cereales text-crop-cereales-foreground' },
  leguminosas: { icon: Bean, tone: 'bg-crop-leguminosas text-crop-leguminosas-foreground' },
  hortalizas: { icon: LeafyGreen, tone: 'bg-crop-hortalizas text-crop-hortalizas-foreground' },
  frutales: { icon: Cherry, tone: 'bg-crop-frutales text-crop-frutales-foreground' },
  raices: { icon: Carrot, tone: 'bg-crop-raices text-crop-raices-foreground' },
  oleaginosas: { icon: TreePalm, tone: 'bg-crop-oleaginosas text-crop-oleaginosas-foreground' },
  bebidas: { icon: Coffee, tone: 'bg-crop-bebidas text-crop-bebidas-foreground' },
  azucareros: { icon: Candy, tone: 'bg-crop-azucareros text-crop-azucareros-foreground' },
  forrajeros: { icon: Clover, tone: 'bg-crop-forrajeros text-crop-forrajeros-foreground' },
  fibra: { icon: Spool, tone: 'bg-crop-fibra text-crop-fibra-foreground' },
  aromaticas: { icon: Leaf, tone: 'bg-crop-aromaticas text-crop-aromaticas-foreground' },
  ornamentales: { icon: Flower, tone: 'bg-crop-ornamentales text-crop-ornamentales-foreground' },
  otro: { icon: Sprout, tone: 'bg-crop-otro text-crop-otro-foreground' },
}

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
