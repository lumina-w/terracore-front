import {
  Axe,
  Cog,
  Droplets,
  Hammer,
  Scale,
  Scissors,
  Shovel,
  Sparkles,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { TypeIconChip, type TypeIconSize } from './type-icon-chip'

const TOOL_RULES: Array<{
  pattern: RegExp
  icon: LucideIcon
  tone: string
}> = [
  {
    pattern: /machete|guadana|tijera|sierra|motosierra|podadora|hacha|cuchill|serrucho/i,
    icon: Scissors,
    tone: 'bg-crop-frutales text-crop-frutales-foreground',
  },
  {
    pattern: /pala|azadon|pico|rastrillo|carretilla|barreno|hoyador|excav/i,
    icon: Shovel,
    tone: 'bg-animal-bovino text-animal-bovino-foreground',
  },
  {
    pattern: /tractor|motor|fumigadora|bomba|generador|taladro|pulidora|compresor|maquin/i,
    icon: Cog,
    tone: 'bg-animal-ovino text-animal-ovino-foreground',
  },
  {
    pattern: /manguera|riego|aspersor|balde|caneca|tanque|bebedero/i,
    icon: Droplets,
    tone: 'bg-crop-otro text-crop-otro-foreground',
  },
  {
    pattern: /balanza|bascula|termometro|medidor|cinta|calibrador|reloj/i,
    icon: Scale,
    tone: 'bg-crop-ornamentales text-crop-ornamentales-foreground',
  },
  {
    pattern: /martillo|cerca|alambre|tenaza|grapadora|clavo/i,
    icon: Hammer,
    tone: 'bg-animal-equino text-animal-equino-foreground',
  },
  {
    pattern: /escoba|cepillo|limpie|desinfec|trapeador/i,
    icon: Sparkles,
    tone: 'bg-crop-hortalizas text-crop-hortalizas-foreground',
  },
  {
    pattern: /hacha|lena|tala/i,
    icon: Axe,
    tone: 'bg-crop-raices text-crop-raices-foreground',
  },
]

const DEFAULT_TOOL_GLYPH: { icon: LucideIcon; tone: string } = {
  icon: Wrench,
  tone: 'bg-supply-limpieza text-supply-limpieza-foreground',
}

function resolveToolGlyph(name?: string): { icon: LucideIcon; tone: string } {
  if (!name) return DEFAULT_TOOL_GLYPH
  const normalized = name.normalize('NFD').replace(/\p{M}/gu, '')
  return TOOL_RULES.find((r) => r.pattern.test(normalized)) ?? DEFAULT_TOOL_GLYPH
}

/** The chip next to a tool's name, adapted to its name/type. */
export function ToolTypeIcon({
  name,
  size = 36,
  className,
}: {
  name?: string
  size?: TypeIconSize
  className?: string
}) {
  const { icon, tone } = resolveToolGlyph(name)
  return (
    <TypeIconChip
      glyph={icon}
      tone={tone}
      label={name || 'Herramienta'}
      size={size}
      className={className}
    />
  )
}
