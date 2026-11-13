import { cn } from '@/lib/utils'
import type { Animal } from '@/features/animales/types'
import { ANIMAL_TYPE_ICON, ANIMAL_TYPE_TONE } from './animal-icons'
import { PawPrint } from 'lucide-react'

/**
 * The chip next to an animal's name: the icon of its type (a horse for Equino,
 * a cow for Bovino...) on that type's own colour, never its initials.
 */
export function AnimalTypeIcon({
  tipo,
  size = 36,
  className,
}: {
  tipo: Animal['tipo'] | string
  size?: 32 | 36 | 40 | 48
  className?: string
}) {
  const Glyph = ANIMAL_TYPE_ICON[tipo as Animal['tipo']] ?? PawPrint
  return (
    <span
      role="img"
      aria-label={tipo}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-lg',
        ANIMAL_TYPE_TONE[tipo as Animal['tipo']] ?? ANIMAL_TYPE_TONE.Otro,
        { 32: 'size-8', 36: 'size-9', 40: 'size-10', 48: 'size-12' }[size],
        className,
      )}
    >
      <Glyph size={Math.round(size * 0.55)} strokeWidth={1.75} aria-hidden="true" />
    </span>
  )
}
