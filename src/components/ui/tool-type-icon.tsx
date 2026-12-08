import {
  Axe,
  Cog,
  Droplets,
  Egg,
  Fence,
  Hammer,
  Milk,
  Scale,
  Scissors,
  Shovel,
  Sparkles,
  SprayCan,
  Thermometer,
  Tractor,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { TypeIconChip, type TypeIconSize } from '@/components/ui/type-icon-chip'

export type ToolFamily =
  | 'ordeno'
  | 'avicola'
  | 'fumigacion'
  | 'riego'
  | 'corte'
  | 'transporte'
  | 'cercado'
  | 'medicion'
  | 'suelo'
  | 'limpieza'
  | 'maquinaria'
  | 'otro'

const TONE: Record<ToolFamily, string> = {
  ordeno: 'bg-tool-ordeno text-tool-ordeno-foreground',
  avicola: 'bg-tool-avicola text-tool-avicola-foreground',
  fumigacion: 'bg-tool-fumigacion text-tool-fumigacion-foreground',
  riego: 'bg-tool-riego text-tool-riego-foreground',
  corte: 'bg-tool-corte text-tool-corte-foreground',
  transporte: 'bg-tool-transporte text-tool-transporte-foreground',
  cercado: 'bg-tool-cercado text-tool-cercado-foreground',
  medicion: 'bg-tool-medicion text-tool-medicion-foreground',
  suelo: 'bg-tool-suelo text-tool-suelo-foreground',
  limpieza: 'bg-tool-limpieza text-tool-limpieza-foreground',
  maquinaria: 'bg-tool-maquinaria text-tool-maquinaria-foreground',
  otro: 'bg-tool-otro text-tool-otro-foreground',
}

/**
 * A tool has no type field, so its family comes from its name. The first rule
 * that matches wins: the specific uses (milking, spraying, irrigation) come before
 * the generic machinery words, so a "motobomba de riego" is irrigation and a
 * "fumigadora motorizada" is spraying, not machinery.
 */
const TOOL_RULES: Array<{ pattern: RegExp; family: ToolFamily; icon: LucideIcon }> = [
  {
    pattern: /ordena|ordeno|cantina|enfriador|enfriamiento|leche|pezonera/,
    family: 'ordeno',
    icon: Milk,
  },
  { pattern: /huevo|incubadora|ponedero|nidal|criadora/, family: 'avicola', icon: Egg },
  {
    pattern: /fumiga|aspersora|nebuliza|espalda|bomba manual|atomizador/,
    family: 'fumigacion',
    icon: SprayCan,
  },
  {
    pattern: /riego|aspersor|manguera|motobomba|bebedero|gotero|tanque|balde|caneca/,
    family: 'riego',
    icon: Droplets,
  },
  { pattern: /hacha|lena\b|tala\b/, family: 'corte', icon: Axe },
  {
    pattern:
      /guadan|machete|tijera|sierra|podadora|cuchill|serrucho|picapasto|picadora|desbrozadora|cortadora/,
    family: 'corte',
    icon: Scissors,
  },
  {
    pattern: /tractor|remolque|carreta|carretilla|zorra|camion|vehiculo|cuatrimoto/,
    family: 'transporte',
    icon: Tractor,
  },
  {
    pattern: /cerca|alambre|poste|impulsor|pastor electrico|cercador/,
    family: 'cercado',
    icon: Fence,
  },
  {
    pattern: /termo|higrometro|phmetro|medidor de ph|refractometro/,
    family: 'medicion',
    icon: Thermometer,
  },
  {
    pattern: /bascula|balanza|pesa\b|medidor|calibrador|cinta metrica|metro\b/,
    family: 'medicion',
    icon: Scale,
  },
  {
    pattern: /pala\b|palin|azadon|pico\b|rastrillo|barreno|hoyador|excava|arado|rastra|sembradora/,
    family: 'suelo',
    icon: Shovel,
  },
  {
    pattern: /hidrolavadora|lavadora|escoba|cepillo|limpie|trapeador|aspiradora/,
    family: 'limpieza',
    icon: Sparkles,
  },
  {
    pattern:
      /motor|generador|planta electrica|taladro|pulidora|compresor|maquina|bomba|clasificadora|molino|ensiladora|soldador/,
    family: 'maquinaria',
    icon: Cog,
  },
  {
    pattern: /martillo|tenaza|alicate|destornillador|grapadora|llave|mazo/,
    family: 'otro',
    icon: Hammer,
  },
]

const DEFAULT_GLYPH = { family: 'otro' as ToolFamily, icon: Wrench }

// eslint-disable-next-line react-refresh/only-export-components
export function resolveToolGlyph(name?: string): {
  family: ToolFamily
  icon: LucideIcon
  tone: string
} {
  const normalized = (name ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const rule = normalized ? TOOL_RULES.find((r) => r.pattern.test(normalized)) : undefined
  const { family, icon } = rule ?? DEFAULT_GLYPH
  return { family, icon, tone: TONE[family] }
}

/** The chip next to a tool's name: an icon and colour picked from its name. */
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
