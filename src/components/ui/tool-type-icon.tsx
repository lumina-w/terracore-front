import { Wrench, type LucideIcon } from 'lucide-react'
import { TypeIconChip, type TypeIconSize } from './type-icon-chip'

/** Glyph and chip colour of a tool: tools have no type, so one look for all. */
const TOOL_GLYPH: { icon: LucideIcon; tone: string } = {
  icon: Wrench,
  tone: 'bg-supply-limpieza text-supply-limpieza-foreground',
}

/** The chip next to a tool's name, like `SupplyTypeIcon` for a supply. */
export function ToolTypeIcon({
  size = 36,
  className,
}: {
  size?: TypeIconSize
  className?: string
}) {
  return (
    <TypeIconChip
      glyph={TOOL_GLYPH.icon}
      tone={TOOL_GLYPH.tone}
      label="Herramienta"
      size={size}
      className={className}
    />
  )
}
