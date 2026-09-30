import { Badge, type BadgeProps } from '@/components/ui/badge'
import type { Animal } from '@/features/animales/types'

const HEALTH_TONE: Record<Animal['salud'], NonNullable<BadgeProps['tone']>> = {
  Saludable: 'success',
  'En tratamiento': 'warning',
  Cuarentena: 'info',
  Enfermo: 'error',
  Fallecido: 'neutral',
}

export function HealthBadge({ value, className }: { value: Animal['salud']; className?: string }) {
  return (
    <Badge tone={HEALTH_TONE[value]} className={className}>
      {value}
    </Badge>
  )
}
