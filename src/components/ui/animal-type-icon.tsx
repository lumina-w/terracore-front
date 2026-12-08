import type { Animal } from '@/features/animales/types'
import { ANIMAL_TYPE_ICON, ANIMAL_TYPE_TONE } from '@/components/ui/animal-icons'
import { PawPrint } from 'lucide-react'
import { TypeIconChip, type TypeIconSize } from '@/components/ui/type-icon-chip'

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
  size?: TypeIconSize
  className?: string
}) {
  return (
    <TypeIconChip
      glyph={ANIMAL_TYPE_ICON[tipo as Animal['tipo']] ?? PawPrint}
      tone={ANIMAL_TYPE_TONE[tipo as Animal['tipo']] ?? ANIMAL_TYPE_TONE.Otro}
      label={tipo}
      size={size}
      className={className}
    />
  )
}
