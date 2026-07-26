import { Icon } from '@/components/ui/icon'
import { FACILITY_TYPE_LABEL } from '@/features/facilities/types'
import type { Facility } from '@/features/facilities/types'
import { cn } from '@/lib/utils'

/**
 * Says out loud whether the numbers on screen are consolidated or from one
 * facility. Without it the same layout shows two different things and the only
 * clue is the header picker, which is easy to miss.
 */
export function ScopeBadge({ facility, className }: { facility: Facility | null; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium whitespace-nowrap',
        facility
          ? 'bg-primary-100 text-primary-800 border-primary-200'
          : 'bg-muted text-muted-foreground border-border',
        className,
      )}
    >
      <Icon name={facility ? 'map-pin' : 'layers'} size={13} />
      {facility ? `${facility.name} · ${FACILITY_TYPE_LABEL[facility.type]}` : 'Todas las sedes'}
    </span>
  )
}
