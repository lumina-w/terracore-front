import {
  Bean,
  Beef,
  Candy,
  Carrot,
  Cherry,
  Clover,
  Coffee,
  Egg,
  Hexagon,
  LeafyGreen,
  Milk,
  Package,
  PawPrint,
  Spool,
  Sprout,
  TreePalm,
  Wheat,
  type LucideIcon,
} from 'lucide-react'

/**
 * Glyph, chip colour and bar colour of each production type (`features/produccion/catalog.ts`),
 * on the colour tokens of the animal or crop it comes from; unknown values fall back to Otro.
 */
export const PRODUCTION_TYPE_GLYPH: Record<
  string,
  { icon: LucideIcon; tone: string; bar: string }
> = {
  leche: {
    icon: Milk,
    tone: 'bg-animal-ovino text-animal-ovino-foreground',
    bar: 'bg-animal-ovino-foreground',
  },
  huevos: {
    icon: Egg,
    tone: 'bg-animal-avicola text-animal-avicola-foreground',
    bar: 'bg-animal-avicola-foreground',
  },
  carnes: {
    icon: Beef,
    tone: 'bg-animal-porcino text-animal-porcino-foreground',
    bar: 'bg-animal-porcino-foreground',
  },
  apicolas: {
    icon: Hexagon,
    tone: 'bg-animal-equino text-animal-equino-foreground',
    bar: 'bg-animal-equino-foreground',
  },
  fibras: {
    icon: Spool,
    tone: 'bg-animal-caprino text-animal-caprino-foreground',
    bar: 'bg-animal-caprino-foreground',
  },
  cereales: {
    icon: Wheat,
    tone: 'bg-crop-cereales text-crop-cereales-foreground',
    bar: 'bg-crop-cereales-foreground',
  },
  leguminosas: {
    icon: Bean,
    tone: 'bg-crop-leguminosas text-crop-leguminosas-foreground',
    bar: 'bg-crop-leguminosas-foreground',
  },
  frutas: {
    icon: Cherry,
    tone: 'bg-crop-frutales text-crop-frutales-foreground',
    bar: 'bg-crop-frutales-foreground',
  },
  hortalizas: {
    icon: LeafyGreen,
    tone: 'bg-crop-hortalizas text-crop-hortalizas-foreground',
    bar: 'bg-crop-hortalizas-foreground',
  },
  raices: {
    icon: Carrot,
    tone: 'bg-crop-raices text-crop-raices-foreground',
    bar: 'bg-crop-raices-foreground',
  },
  cafe_cacao: {
    icon: Coffee,
    tone: 'bg-crop-bebidas text-crop-bebidas-foreground',
    bar: 'bg-crop-bebidas-foreground',
  },
  oleaginosas: {
    icon: TreePalm,
    tone: 'bg-crop-oleaginosas text-crop-oleaginosas-foreground',
    bar: 'bg-crop-oleaginosas-foreground',
  },
  azucareros: {
    icon: Candy,
    tone: 'bg-crop-azucareros text-crop-azucareros-foreground',
    bar: 'bg-crop-azucareros-foreground',
  },
  forrajes: {
    icon: Clover,
    tone: 'bg-crop-forrajeros text-crop-forrajeros-foreground',
    bar: 'bg-crop-forrajeros-foreground',
  },
  otro: {
    icon: Package,
    tone: 'bg-crop-otro text-crop-otro-foreground',
    bar: 'bg-crop-otro-foreground',
  },
}

/** Fallback icon & tone when `producto` is `otro` and only the branch is known. */
export const PRODUCTION_BRANCH_FALLBACK: Record<
  'pecuaria' | 'agricola',
  { icon: LucideIcon; tone: string }
> = {
  pecuaria: {
    icon: PawPrint,
    tone: 'bg-animal-bovino text-animal-bovino-foreground',
  },
  agricola: {
    icon: Sprout,
    tone: 'bg-crop-hortalizas text-crop-hortalizas-foreground',
  },
}

/** The chart colour of a production type: its bar colour as a CSS value, for SVG fills. */
export function productionTypeColor(type: string): string {
  const look = PRODUCTION_TYPE_GLYPH[type] ?? PRODUCTION_TYPE_GLYPH.otro
  return `var(--color-${look.bar.replace(/^bg-/, '')})`
}
