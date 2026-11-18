import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export type TypeIconSize = 32 | 36 | 40 | 48

const SIZE_CLASS: Record<TypeIconSize, string> = {
  32: 'size-8',
  36: 'size-9',
  40: 'size-10',
  48: 'size-12',
}

/**
 * The coloured square next to a record's name (animal, crop, supply): the glyph of its
 * type on that type's own soft colour. Each module only supplies its glyph and tone.
 */
export function TypeIconChip({
  glyph: Glyph,
  tone,
  label,
  size = 36,
  className,
}: {
  glyph: LucideIcon
  /** `bg-* text-*` classes of the type. */
  tone: string
  /** Accessible name: the type label ("Vacuna"). */
  label: string
  size?: TypeIconSize
  className?: string
}) {
  return (
    <span
      role="img"
      aria-label={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-lg',
        tone,
        SIZE_CLASS[size],
        className,
      )}
    >
      <Glyph size={Math.round(size * 0.55)} strokeWidth={1.75} aria-hidden="true" />
    </span>
  )
}
