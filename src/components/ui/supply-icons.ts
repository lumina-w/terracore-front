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

/** Glyph, chip colour and bar colour (its icon colour) of each supply type; unknown values fall back to Otro. */
export const SUPPLY_TYPE_GLYPH: Record<string, { icon: LucideIcon; tone: string; bar: string }> = {
  Alimento: {
    icon: Wheat,
    tone: 'bg-supply-alimento text-supply-alimento-foreground',
    bar: 'bg-supply-alimento-foreground',
  },
  Medicamento: {
    icon: Pill,
    tone: 'bg-supply-medicamento text-supply-medicamento-foreground',
    bar: 'bg-supply-medicamento-foreground',
  },
  Vacuna: {
    icon: Syringe,
    tone: 'bg-supply-vacuna text-supply-vacuna-foreground',
    bar: 'bg-supply-vacuna-foreground',
  },
  Fertilizante: {
    icon: Sprout,
    tone: 'bg-supply-fertilizante text-supply-fertilizante-foreground',
    bar: 'bg-supply-fertilizante-foreground',
  },
  Pesticida: {
    icon: SprayCan,
    tone: 'bg-supply-pesticida text-supply-pesticida-foreground',
    bar: 'bg-supply-pesticida-foreground',
  },
  Combustible: {
    icon: Fuel,
    tone: 'bg-supply-combustible text-supply-combustible-foreground',
    bar: 'bg-supply-combustible-foreground',
  },
  Forraje: {
    icon: Leaf,
    tone: 'bg-supply-forraje text-supply-forraje-foreground',
    bar: 'bg-supply-forraje-foreground',
  },
  Semillas: {
    icon: Bean,
    tone: 'bg-supply-semillas text-supply-semillas-foreground',
    bar: 'bg-supply-semillas-foreground',
  },
  Limpieza: {
    icon: Sparkles,
    tone: 'bg-supply-limpieza text-supply-limpieza-foreground',
    bar: 'bg-supply-limpieza-foreground',
  },
  Suplementos: {
    icon: FlaskConical,
    tone: 'bg-supply-suplementos text-supply-suplementos-foreground',
    bar: 'bg-supply-suplementos-foreground',
  },
  Otro: {
    icon: Package,
    tone: 'bg-supply-otro text-supply-otro-foreground',
    bar: 'bg-supply-otro-foreground',
  },
}
