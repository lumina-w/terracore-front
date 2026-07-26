import { Icon } from '@/components/ui/icon'
import { useActiveFacility, useFacilityChoice } from '@/context/facility-context'
import { FACILITY_TYPE_LABEL } from '@/features/facilities/types'
import { cn } from '@/lib/utils'

/**
 * Says out loud whether the numbers on screen are consolidated or from one
 * facility. Without it the same layout shows two different things and the only
 * clue is the header picker, which is easy to miss.
 *
 * It reads the active facility itself and hides on the same criterion as that
 * picker, `useFacilityChoice`: a badge left on screen without the selector
 * labels a scope the user cannot change, and every page would otherwise have to
 * remember the condition on its own.
 *
 * `scoped` is for the screens whose data ignores the picker. Passing false keeps
 * the badge honest, saying "Todas las sedes" while a facility is selected.
 */
export function ScopeBadge({ scoped = true, className }: { scoped?: boolean; className?: string }) {
  const { activeFacility } = useActiveFacility()
  const hasChoice = useFacilityChoice()

  if (!hasChoice) return null

  const facility = scoped ? activeFacility : null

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
