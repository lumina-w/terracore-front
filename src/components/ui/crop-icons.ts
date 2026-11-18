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

/** Glyph, chip colour and bar colour (its icon colour) of each crop category; unknown values fall back to Otro. */
export const CROP_TYPE_GLYPH: Record<string, { icon: LucideIcon; tone: string; bar: string }> = {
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
  hortalizas: {
    icon: LeafyGreen,
    tone: 'bg-crop-hortalizas text-crop-hortalizas-foreground',
    bar: 'bg-crop-hortalizas-foreground',
  },
  frutales: {
    icon: Cherry,
    tone: 'bg-crop-frutales text-crop-frutales-foreground',
    bar: 'bg-crop-frutales-foreground',
  },
  raices: {
    icon: Carrot,
    tone: 'bg-crop-raices text-crop-raices-foreground',
    bar: 'bg-crop-raices-foreground',
  },
  oleaginosas: {
    icon: TreePalm,
    tone: 'bg-crop-oleaginosas text-crop-oleaginosas-foreground',
    bar: 'bg-crop-oleaginosas-foreground',
  },
  bebidas: {
    icon: Coffee,
    tone: 'bg-crop-bebidas text-crop-bebidas-foreground',
    bar: 'bg-crop-bebidas-foreground',
  },
  azucareros: {
    icon: Candy,
    tone: 'bg-crop-azucareros text-crop-azucareros-foreground',
    bar: 'bg-crop-azucareros-foreground',
  },
  forrajeros: {
    icon: Clover,
    tone: 'bg-crop-forrajeros text-crop-forrajeros-foreground',
    bar: 'bg-crop-forrajeros-foreground',
  },
  fibra: {
    icon: Spool,
    tone: 'bg-crop-fibra text-crop-fibra-foreground',
    bar: 'bg-crop-fibra-foreground',
  },
  aromaticas: {
    icon: Leaf,
    tone: 'bg-crop-aromaticas text-crop-aromaticas-foreground',
    bar: 'bg-crop-aromaticas-foreground',
  },
  ornamentales: {
    icon: Flower,
    tone: 'bg-crop-ornamentales text-crop-ornamentales-foreground',
    bar: 'bg-crop-ornamentales-foreground',
  },
  otro: {
    icon: Sprout,
    tone: 'bg-crop-otro text-crop-otro-foreground',
    bar: 'bg-crop-otro-foreground',
  },
}
