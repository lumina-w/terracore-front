import {
  Bean,
  FlaskConical,
  Fuel,
  Leaf,
  Package,
  Pill,
  Sparkles,
  SprayCan,
  Sprout,
  Syringe,
  Wheat,
  type LucideIcon,
} from 'lucide-react'
import { TypeIconChip, type TypeIconSize } from './type-icon-chip'

/** Glyph and colour of each supply type; unknown values fall back to Otro. */
const SUPPLY_TYPE_GLYPH: Record<string, { icon: LucideIcon; tone: string }> = {
  Alimento: { icon: Wheat, tone: 'bg-supply-alimento text-supply-alimento-foreground' },
  Medicamento: { icon: Pill, tone: 'bg-supply-medicamento text-supply-medicamento-foreground' },
  Vacuna: { icon: Syringe, tone: 'bg-supply-vacuna text-supply-vacuna-foreground' },
  Fertilizante: {
    icon: Sprout,
    tone: 'bg-supply-fertilizante text-supply-fertilizante-foreground',
  },
  Pesticida: { icon: SprayCan, tone: 'bg-supply-pesticida text-supply-pesticida-foreground' },
  Combustible: { icon: Fuel, tone: 'bg-supply-combustible text-supply-combustible-foreground' },
  Forraje: { icon: Leaf, tone: 'bg-supply-forraje text-supply-forraje-foreground' },
  Semillas: { icon: Bean, tone: 'bg-supply-semillas text-supply-semillas-foreground' },
  Limpieza: { icon: Sparkles, tone: 'bg-supply-limpieza text-supply-limpieza-foreground' },
  Suplementos: {
    icon: FlaskConical,
    tone: 'bg-supply-suplementos text-supply-suplementos-foreground',
  },
  Otro: { icon: Package, tone: 'bg-supply-otro text-supply-otro-foreground' },
}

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
