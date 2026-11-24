import { Badge, type BadgeProps } from '@/components/ui/badge'
import { EXIT_REASON_LABEL, type ExitReason } from '@/features/animales/types'

// eslint-disable-next-line react-refresh/only-export-components
export const EXIT_REASON_TONE: Record<ExitReason, NonNullable<BadgeProps['tone']>> = {
  venta: 'success',
  muerte: 'error',
  beneficio: 'warning',
  otro: 'neutral',
}

export function ExitReasonBadge({
  value,
  prefix,
  dot = true,
  className,
}: {
  value: ExitReason
  prefix?: string
  dot?: boolean
  className?: string
}) {
  return (
    <Badge tone={EXIT_REASON_TONE[value]} dot={dot} className={className}>
      {prefix ? `${prefix}${EXIT_REASON_LABEL[value]}` : EXIT_REASON_LABEL[value]}
    </Badge>
  )
}
